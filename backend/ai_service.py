"""Ollama-powered snippet analysis service for Code_Archive.

Top-level flow:
1. Receive a ``SnippetAnalysisRequest`` plus recent saved snippets from ``main.py``.
2. Run deterministic duplicate detection before calling the model.
3. Build one compact prompt and ask Ollama for JSON matching ``SnippetAnalysisResponse``.
4. Validate the model response with Pydantic/SQLModel.
5. Fall back to local deterministic metadata if Ollama is unavailable or invalid.

Why this file is intentionally small:
- ``main.py`` owns HTTP routes.
- ``models.py`` owns data contracts.
- This file owns only analysis, Ollama I/O, fallback logic, and normalization.

Environment variables:
    OLLAMA_BASE_URL=http://127.0.0.1:11434
    OLLAMA_MODEL=gemma4:31b-cloud
    OLLAMA_TIMEOUT_SECONDS=45
    MAX_CONTEXT_SNIPPETS=20
    MAX_CODE_CHARS=12000
    OLLAMA_API_KEY=optional_for_remote_ollama_host
"""

from __future__ import annotations

import json
import os
import re
import urllib.error
import urllib.request
from difflib import SequenceMatcher
from typing import Any, Iterable

from dotenv import load_dotenv

from backend.models import Snippet, SnippetAnalysisRequest, SnippetAnalysisResponse


load_dotenv(dotenv_path=os.path.join(os.path.dirname(__file__), ".env"))

# Keep your current default model unchanged.
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "gemma4:31b-cloud")
OLLAMA_TIMEOUT_SECONDS = float(os.getenv("OLLAMA_TIMEOUT_SECONDS", "45"))
MAX_CONTEXT_SNIPPETS = int(os.getenv("MAX_CONTEXT_SNIPPETS", "20"))
MAX_CODE_CHARS = int(os.getenv("MAX_CODE_CHARS", "12000"))
OLLAMA_API_KEY = os.getenv("OLLAMA_API_KEY", "").strip()

_DEFAULT_OLLAMA_BASE_URL = "http://127.0.0.1:11434"
OLLAMA_BASE_URL = (
    os.getenv("OLLAMA_BASE_URL")
    or os.getenv("OLLAMA_HOST")
    or _DEFAULT_OLLAMA_BASE_URL
)


def analyze_snippet_with_ollama(
    request: SnippetAnalysisRequest,
    snippets: Iterable[Snippet],
) -> SnippetAnalysisResponse:
    """Public service entry point used by ``main.py``."""
    snippet_list = list(snippets)
    duplicate_hint = find_duplicate_hint(request, snippet_list)

    try:
        response = request_ollama_analysis(request, snippet_list, duplicate_hint)
    except (OSError, ValueError, urllib.error.URLError, TimeoutError, KeyError, TypeError):
        return fallback_analysis(request, duplicate_hint)

    if duplicate_hint and not response.duplicate_hint:
        response.duplicate_hint = duplicate_hint

    response.source = "ollama"
    return normalize_analysis(response)


def request_ollama_analysis(
    request: SnippetAnalysisRequest,
    snippets: list[Snippet],
    duplicate_hint: str | None,
) -> SnippetAnalysisResponse:
    """Call Ollama once, then validate the structured model response."""
    archive_context = build_archive_context(request, snippets)
    prompt = build_prompt(request, archive_context, duplicate_hint)

    # EDUCATIONAL NOTE 1: Ollama structured outputs work best when the same JSON
    # schema appears in both the API ``format`` field and the natural-language prompt.
    payload = {
        "model": OLLAMA_MODEL,
        "prompt": prompt,
        "stream": False,
        "format": SnippetAnalysisResponse.model_json_schema(),
        "options": {"temperature": 0.2},
    }

    raw = post_ollama_generate(payload)
    response_text = raw.get("response", "")
    parsed = extract_json(response_text)
    return SnippetAnalysisResponse.model_validate(parsed)


def post_ollama_generate(payload: dict[str, Any]) -> dict[str, Any]:
    """POST to Ollama's ``/api/generate`` endpoint using the standard library."""
    body = json.dumps(payload).encode("utf-8")
    headers = {"Content-Type": "application/json"}

    if OLLAMA_API_KEY:
        headers["Authorization"] = f"Bearer {OLLAMA_API_KEY}"

    url = f"{normalize_ollama_base_url(OLLAMA_BASE_URL)}/api/generate"
    request = urllib.request.Request(url, data=body, headers=headers, method="POST")

    with urllib.request.urlopen(request, timeout=OLLAMA_TIMEOUT_SECONDS) as response:
        return json.loads(response.read().decode("utf-8"))


def normalize_ollama_base_url(value: str) -> str:
    """Accept either a base host or an accidental full ``/api/generate`` URL."""
    cleaned = (value or _DEFAULT_OLLAMA_BASE_URL).strip().rstrip("/")
    if cleaned.endswith("/api/generate"):
        return cleaned[: -len("/api/generate")]
    return cleaned


def build_prompt(
    request: SnippetAnalysisRequest,
    archive_context: list[dict[str, str | int | None]],
    duplicate_hint: str | None,
) -> str:
    """Build the instruction prompt sent to Ollama."""
    schema_hint = SnippetAnalysisResponse.model_json_schema()

    return "\n".join(
        [
            "You are Archive Intelligence inside Code_Archive, a premium local-first code archiver.",
            "Review the active snippet for archival quality, reuse value, readability, and obvious defects.",
            "Return only valid JSON. Do not use markdown. Do not add commentary outside JSON.",
            "Keep the response practical for a junior developer reviewing saved code.",
            "If the original code is already clean, set improved_code to null.",
            f"Required JSON schema: {json.dumps(schema_hint)}",
            f"Existing archive context: {json.dumps(archive_context)}",
            f"Deterministic duplicate hint: {json.dumps(duplicate_hint)}",
            f"Current title: {request.title}",
            f"Current language: {request.language}",
            "Current code:",
            request.code[:MAX_CODE_CHARS],
        ]
    )


def build_archive_context(
    request: SnippetAnalysisRequest,
    snippets: list[Snippet],
) -> list[dict[str, str | int | None]]:
    """Return a compact archive preview for duplicate detection and reuse context."""
    context: list[dict[str, str | int | None]] = []

    for snippet in snippets[:MAX_CONTEXT_SNIPPETS]:
        if request.id and snippet.id == request.id:
            continue

        # EDUCATIONAL NOTE 2: Only send previews of existing snippets to reduce
        # token cost and avoid flooding the model with the entire archive.
        context.append(
            {
                "id": snippet.id,
                "title": snippet.title,
                "language": snippet.language,
                "tags": snippet.tags,
                "code_preview": snippet.code[:240],
            }
        )

    return context


def extract_json(text: str) -> dict[str, Any]:
    """Extract a JSON object from Ollama output, even if a model adds fences."""
    cleaned = text.strip()
    cleaned = re.sub(r"^```(?:json)?", "", cleaned).strip()
    cleaned = re.sub(r"```$", "", cleaned).strip()

    first = cleaned.find("{")
    last = cleaned.rfind("}")

    if first == -1 or last == -1 or last < first:
        raise ValueError("No JSON object found in Ollama response")

    return json.loads(cleaned[first : last + 1])


def find_duplicate_hint(
    request: SnippetAnalysisRequest,
    snippets: list[Snippet],
) -> str | None:
    """Detect exact or near-duplicate snippets before asking the model."""
    target_code = normalize_text(request.code)
    target_title = normalize_text(request.title)

    if not target_code and not target_title:
        return None

    for snippet in snippets:
        if request.id and snippet.id == request.id:
            continue

        candidate_code = normalize_text(snippet.code)
        candidate_title = normalize_text(snippet.title)
        snippet_name = snippet.title or "Untitled snippet"

        if target_code and candidate_code == target_code:
            return f"Exact code match with saved snippet '{snippet_name}'."

        # EDUCATIONAL NOTE 3: SequenceMatcher is cheap enough for a small local
        # archive and catches copy-paste variants before the LLM gets involved.
        if len(target_code) > 80 and candidate_code:
            ratio = SequenceMatcher(None, target_code, candidate_code).ratio()
            if ratio >= 0.92:
                return f"Very similar to saved snippet '{snippet_name}'."

        if target_title and target_title == candidate_title:
            return f"Title already exists in the archive: '{snippet_name}'."

    return None


def fallback_analysis(
    request: SnippetAnalysisRequest,
    duplicate_hint: str | None,
) -> SnippetAnalysisResponse:
    """Build a deterministic response when Ollama is unavailable."""
    title = request.title.strip() or infer_title(request)
    line_count = len(request.code.splitlines()) if request.code else 0
    language = detect_language(request.code, request.language)

    return SnippetAnalysisResponse(
        suggested_title=title,
        summary=f"Local fallback review for a {line_count}-line {language} snippet.",
        tags=build_fallback_tags(request),
        language=language,
        use_case="Use this when you need to quickly recover or reuse this saved code pattern.",
        risks=["Ollama was unavailable, so this review used deterministic fallback metadata."],
        duplicate_hint=duplicate_hint,
        improved_code=None,
        source="fallback",
    )


def infer_title(request: SnippetAnalysisRequest) -> str:
    """Infer a readable snippet title from common code patterns."""
    function_match = re.search(
        r"(?:async\s+)?function\s+([A-Za-z_][A-Za-z0-9_]*)|def\s+([A-Za-z_][A-Za-z0-9_]*)",
        request.code,
    )
    if function_match:
        name = function_match.group(1) or function_match.group(2)
        return split_identifier(name)

    assignment_match = re.search(r"(?:const|let|var)\s+([A-Za-z_][A-Za-z0-9_]*)\s*=", request.code)
    if assignment_match:
        return split_identifier(assignment_match.group(1))

    for line in request.code.splitlines():
        clean = line.strip().strip("#/ ")
        if clean:
            words = re.findall(r"[A-Za-z0-9_]+", clean)[:6]
            if words:
                return " ".join(words).replace("_", " ").title()

    return "Untitled Snippet"


def split_identifier(value: str) -> str:
    """Turn camelCase, snake_case, or kebab-case into a title."""
    spaced = re.sub(r"([a-z0-9])([A-Z])", r"\1 \2", value)
    spaced = spaced.replace("_", " ").replace("-", " ")
    words = re.findall(r"[A-Za-z0-9]+", spaced)[:6]
    return " ".join(words).title() or "Untitled Snippet"


def detect_language(code: str, fallback: str) -> str:
    """Detect a likely language from a small set of frontend/backend patterns."""
    lower_code = code.lower()

    if re.search(r"\b(async\s+function|function|const|let|=>|console\.|axios\.)\b", code):
        return "javascript"
    if "<html" in lower_code or "</" in lower_code:
        return "html"
    if re.search(r"\b(def|import|from|print)\b", code):
        return "python"
    if "{" in code and any(token in lower_code for token in ["color:", "display:", "padding:", "margin:"]):
        return "css"

    return fallback or "code"


def build_fallback_tags(request: SnippetAnalysisRequest) -> list[str]:
    """Generate searchable tags without model assistance."""
    tags = [detect_language(request.code, request.language).lower() or "code"]
    code = request.code.lower()

    keyword_tags = {
        "api": ["fetch", "axios", "request", "response", "fastapi"],
        "ui": ["react", "component", "button", "css"],
        "data": ["json", "sql", "database", "model"],
        "async": ["async", "await", "promise"],
        "utility": ["function", "def ", "const "],
    }

    for tag, keywords in keyword_tags.items():
        if any(keyword in code for keyword in keywords):
            tags.append(tag)

    return dedupe_tags(tags)[:6]


def normalize_analysis(response: SnippetAnalysisResponse) -> SnippetAnalysisResponse:
    """Clamp model output into frontend-safe lengths and clean tag values."""
    # EDUCATIONAL NOTE 4: Always normalize LLM output before returning it to the
    # frontend; schemas validate shape, but normalization controls UX quality.
    response.tags = dedupe_tags(response.tags)[:6]
    response.risks = [risk.strip() for risk in response.risks if risk.strip()][:3]
    response.suggested_title = response.suggested_title.strip()[:80] or "Untitled Snippet"
    response.summary = response.summary.strip()[:280]
    response.use_case = response.use_case.strip()[:240]
    response.language = response.language.strip().lower()[:30] or "code"

    if response.duplicate_hint:
        response.duplicate_hint = response.duplicate_hint.strip()[:240]

    return response


def dedupe_tags(tags: list[str]) -> list[str]:
    """Normalize tags to lowercase slug strings while preserving order."""
    seen: set[str] = set()
    clean_tags: list[str] = []

    for tag in tags:
        clean = re.sub(r"[^a-z0-9-]+", "-", tag.lower()).strip("-")
        if clean and clean not in seen:
            seen.add(clean)
            clean_tags.append(clean)

    return clean_tags


def normalize_text(value: str | None) -> str:
    """Collapse whitespace and lowercase text for stable duplicate comparison."""
    return " ".join((value or "").lower().split())

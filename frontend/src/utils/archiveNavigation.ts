// Navigation preferences stay separate from editable drafts and API payloads.
import type { Snippet } from '../App';
import { API_URL } from '../api/config';
import { matchesSnippet } from './snippetSearch';

const key = `code-archive.navigation.v1:${API_URL}`;
const validId = (id: unknown): id is number =>
  typeof id === 'number' && Number.isSafeInteger(id) && id > 0;

export function readNavigation() {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? '{}');
    return {
      last: validId(data?.last) ? data.last : null,
      pins: new Set<number>(Array.isArray(data?.pins) ? data.pins.filter(validId) : []),
    };
  } catch {
    return { last: null, pins: new Set<number>() };
  }
}

export function saveNavigation(last: number | null, pins: Set<number>) {
  try {
    localStorage.setItem(key, JSON.stringify({ last, pins: [...pins] }));
  } catch {
    // Keep navigation usable in memory when browser storage is unavailable.
  }
}

export const languageOf = (snippet: Snippet) => snippet.language.trim().toLowerCase() || 'other';

export function languageLabel(language: string) {
  switch (language) {
    case 'javascript': return 'JavaScript';
    case 'typescript': return 'TypeScript';
    case 'html': case 'css': case 'sql': return language.toUpperCase();
    default: return language.charAt(0).toUpperCase() + language.slice(1);
  }
}

export function filterArchive(
  snippets: Snippet[], query: string, language: string, pinnedOnly: boolean, pins: Set<number>,
) {
  // Preserve the original completeness ranking inside each pin group.
  const score = (item: Snippet) => Number(!!item.title.trim()) + Number(!!item.code.trim()) +
    (item.id && pins.has(item.id) ? 3 : 0);
  return snippets.filter((item) =>
    (!language || languageOf(item) === language) &&
    (!pinnedOnly || (item.id && pins.has(item.id))) &&
    matchesSnippet(item, query),
  ).sort((a, b) => score(b) - score(a));
}

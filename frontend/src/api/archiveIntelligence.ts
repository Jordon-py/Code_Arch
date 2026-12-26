import { archiveClient } from './config';
import type { Snippet } from '../App';

export interface ArchiveIntelligenceResult {
  suggested_title: string;
  summary: string;
  tags: string[];
  language: string;
  use_case: string;
  risks: string[];
  duplicate_hint: string | null;
  improved_code: string | null;
  source: 'ollama' | 'fallback' | string;
}

export async function analyzeSnippet(snippet: Snippet) {
  const response = await archiveClient.post<ArchiveIntelligenceResult>(`/ai/analyze-snippet`, {
    id: snippet.id,
    title: snippet.title,
    code: snippet.code,
    language: snippet.language,
  });

  return response.data;
}

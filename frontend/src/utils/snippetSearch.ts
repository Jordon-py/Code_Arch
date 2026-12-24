import type { Snippet } from '../App';

export function matchesSnippet(snippet: Snippet, query: string): boolean {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  if (!normalizedQuery) return true;

  return [
    snippet.title,
    snippet.code,
    snippet.language,
    snippet.description ?? '',
    snippet.tags ?? '',
  ].some((value) => value.toLocaleLowerCase().includes(normalizedQuery));
}

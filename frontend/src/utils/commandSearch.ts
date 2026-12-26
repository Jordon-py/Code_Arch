// Search the loaded archive only. Retain just the current page of excerpts as escaped text.
import type { Snippet } from '../App';

export interface Jump { line: number; column?: number; length?: number }
export interface Hit {
  snippet: Snippet;
  jump?: Jump;
  excerpt?: { prefix: string; match: string; suffix: string };
}

export function searchCommands(snippets: Snippet[], active: Snippet | null, input: string, limit: number) {
  const query = input.trim();
  const results: Hit[] = [];
  const candidates = active ? [active, ...snippets.filter(item => item.id !== active.id)] : snippets;
  if (/^:\d+$/.test(query)) {
    const line = Number(query.slice(1));
    const lines = active?.code.split(/\r\n?|\n/);
    if (!lines || !active) return { results, hint: 'Open a snippet to jump to a line.', more: false };
    if (line < 1 || line > lines.length) return { results, hint: 'Enter a line from 1 to ' + lines.length + '.', more: false };
    results.push({ snippet: active, jump: { line }, excerpt: {
      prefix: '', match: lines[line - 1].trim().slice(0, 96) || 'Blank line', suffix: '',
    } });
    return { results, more: false };
  }

  const tags: string[] = [];
  let language = '';
  let text = query;
  let filter;
  while ((filter = /^(lang|tag):(\S+)(?:\s+|$)/i.exec(text))) {
    if (filter[1].toLowerCase() === 'lang') language = filter[2].toLowerCase();
    else tags.push(filter[2].toLowerCase());
    text = text.slice(filter[0].length);
  }
  const scope = candidates.filter(item => {
    if (language && item.language.toLowerCase() !== language) return false;
    if (!tags.length) return true;
    const values = (item.tags ?? '').toLowerCase().split(',').map(tag => tag.trim());
    return tags.every(tag => values.includes(tag));
  });
  const target = text.toLowerCase();
  const named = scope.filter(item => item.title.toLowerCase().includes(target));
  const rank = (title: string) => title === target ? 0 : title.startsWith(target) ? 1 : 2;
  if (target) named.sort((a, b) => rank(a.title.toLowerCase()) - rank(b.title.toLowerCase()));
  for (const snippet of named) {
    if (results.length === limit) return { results, more: true };
    results.push({ snippet });
  }
  if (!text) return { results, more: false };

  // One result per matching line. Regex metacharacters from code stay literal.
  const pattern = new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'iu');
  for (const snippet of scope) {
    if (!pattern.test(snippet.code)) continue;
    const lines = snippet.code.split(/\r\n?|\n/);
    for (let i = 0; i < lines.length; i++) {
      const found = pattern.exec(lines[i]);
      if (!found) continue;
      if (results.length === limit) return { results, more: true };
      const start = found.index;
      const end = start + found[0].length;
      results.push({
        snippet,
        jump: { line: i + 1, column: start, length: found[0].length },
        excerpt: {
          prefix: (start > 22 ? '…' : '') + lines[i].slice(Math.max(0, start - 22), start).trimStart(),
          match: found[0], suffix: lines[i].slice(end, end + 72),
        },
      });
    }
  }
  for (const snippet of scope) {
    if (snippet.title.toLowerCase().includes(target) || pattern.test(snippet.code)) continue;
    if ([snippet.language, snippet.description ?? '', snippet.tags ?? ''].some(value => pattern.test(value))) {
      if (results.length === limit) return { results, more: true };
      results.push({ snippet });
    }
  }
  return { results, more: false };
}

// Measure the prefix with the editor's font and tab stops, including wide Unicode characters.
export function revealCode(editor: HTMLTextAreaElement, point: Jump) {
  const lines = editor.value.split('\n');
  const line = Math.min(Math.max(1, point.line), lines.length);
  const column = Math.min(point.column ?? 0, lines[line - 1].length);
  let start = column;
  for (let i = 0; i < line - 1; i++) start += lines[i].length + 1;
  const style = getComputedStyle(editor);
  let width = 0;
  if (column) {
    const ruler = document.createElement('span');
    ruler.style.cssText = 'position:fixed;visibility:hidden;white-space:pre;top:0;left:0;font-variant-ligatures:none';
    ruler.style.font = style.font;
    ruler.style.tabSize = style.tabSize;
    ruler.textContent = lines[line - 1].slice(0, column);
    document.body.append(ruler);
    width = ruler.getBoundingClientRect().width;
    ruler.remove();
  }
  editor.focus({ preventScroll: true });
  editor.setSelectionRange(start, start + Math.min(point.length ?? lines[line - 1].length, lines[line - 1].length - column));
  editor.scrollTop = Math.max(0, (line - 1) * parseFloat(style.lineHeight) - editor.clientHeight / 3);
  editor.scrollLeft = Math.max(0, width - editor.clientWidth / 4);
  editor.scrollIntoView({ block: 'nearest' });
}

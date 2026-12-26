// Compare the current buffer with the candidate using bounded line alignment.
import type { Snippet } from '../App';

export const metadata = ['title', 'language', 'description', 'tags'] as const;
export function sameContent(a: Snippet, b: Snippet) {
  return a.code === b.code && metadata.every(key => (a[key] ?? '') === (b[key] ?? ''));
}

type Row = { kind: 'unchanged' | 'add' | 'remove'; before?: number; after?: number; text: string };
const lines = (value: string) => value ? value.split(/\r\n?|\n/) : [];

export function versionDiff(current: string, candidate: string) {
  const left = lines(current);
  const right = lines(candidate);
  let first = 0;
  let endL = left.length;
  let endR = right.length;
  while (first < Math.min(endL, endR) && left[first] === right[first]) first++;
  while (endL > first && endR > first && left[endL - 1] === right[endR - 1]) {
    endL--;
    endR--;
  }

  // Avoid quadratic memory for large rewrites. Original text is always available in Preview.
  const cols = endR - first + 1;
  const cells = (endL - first + 1) * cols;
  if (cells > 500000) return null;
  const lengths = new Uint32Array(cells);
  const at = (i: number, j: number) => (i - first) * cols + j - first;
  for (let i = endL - 1; i >= first; i--) {
    for (let j = endR - 1; j >= first; j--) {
      lengths[at(i, j)] = left[i] === right[j]
        ? lengths[at(i + 1, j + 1)] + 1
        : Math.max(lengths[at(i + 1, j)], lengths[at(i, j + 1)]);
    }
  }

  // Collapse long spans of context so isolated edits are easy to compare.
  const rows: Row[] = [];
  let added = 0;
  let removed = 0;
  let truncated = false;
  const append = (row: Row) => {
    if (rows.length < 200) rows.push(row);
    else truncated = true;
  };
  let i = Math.max(0, first - 2);
  let j = i;
  let context = 0;
  while (i < endL || j < endR) {
    if (i < endL && j < endR && left[i] === right[j]) {
      if (context < 2 || left[i + 1] !== right[j + 1] || left[i + 2] !== right[j + 2]) {
        append({ kind: 'unchanged', text: left[i], before: i + 1, after: j + 1 });
      }
      i++;
      j++;
      context++;
    } else if (j === endR || (i < endL && lengths[at(i + 1, j)] >= lengths[at(i, j + 1)])) {
      append({ kind: 'remove', text: left[i], before: ++i });
      removed++;
      context = 0;
    } else {
      append({ kind: 'add', text: right[j], after: ++j });
      added++;
      context = 0;
    }
  }
  for (let n = 0; n < 2 && i < left.length; n++) {
    append({ kind: 'unchanged', text: left[i], before: ++i, after: ++j });
  }
  return { rows, added, removed, truncated };
}

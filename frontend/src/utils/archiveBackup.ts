// Import and export a versioned archive independent of server IDs and credentials.
import type { Snippet } from '../App';

const format = 'code-archive/v1';
const maxBytes = 25 * 1024 * 1024;
const invalid = 'Choose a valid Code_Archive JSON backup. No snippets were added.';

// Explicit fields keep credentials, cloud IDs and future server-only data out of backups.
function fields({ title, language, code, description, tags }: Snippet) {
  return { title, language, code, description: description ?? '', tags: tags ?? '' };
}

export function backupParts(items: Snippet[], pins: Set<number>) {
  const parts: Blob[] = [];
  let snippets: string[] = [];
  const encoder = new TextEncoder();
  const header = '{"format":"' + format + '","snippets":[';
  const finish = () => parts.push(new Blob([header, snippets.join(','), ']}'], { type: 'application/json' }));
  let bytes = header.length + 2;
  for (const item of items) {
    const line = JSON.stringify({ ...fields(item), pinned: !!item.id && pins.has(item.id) });
    const size = encoder.encode(line).length;
    if (bytes + size + 1 > maxBytes && snippets.length) {
      finish();
      snippets = [];
      bytes = header.length + 2;
    }
    snippets.push(line);
    bytes += size + 1;
  }
  if (snippets.length) finish();
  return parts;
}

export function downloadArchive(blob: Blob, part: number) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'code-archive-' + new Date().toISOString().slice(0, 10) + (part ? '-part-' + part : '') + '.json';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

export interface BackupItem { snippet: Snippet; pinned: boolean }

export async function readBackup(file: File): Promise<BackupItem[]> {
  if (file.size > maxBytes) throw new Error('Choose a backup smaller than 25 MB.');
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error(invalid);
  }
  if (data?.format !== format || !Array.isArray(data.snippets)) throw new Error(invalid);
  return data.snippets.map((item: Snippet & { pinned?: boolean }) => {
    if (typeof item?.title !== 'string' || typeof item.code !== 'string' ||
        typeof item.language !== 'string' || (item.tags != null && typeof item.tags !== 'string') ||
        (item.description != null && typeof item.description !== 'string') ||
        (item.pinned != null && typeof item.pinned !== 'boolean')) throw new Error(invalid);
    const snippet = fields(item);
    if (Array.from(snippet.code).length > 262144 || new Blob([JSON.stringify(snippet)]).size > 1048576) {
      throw new Error('A snippet exceeds the cloud size limit. No snippets were added.');
    }
    return { snippet, pinned: item.pinned === true };
  });
}

// Match full contents, so two different implementations with the same name both survive.
export function additions(items: BackupItem[], current: Snippet[]) {
  const seen = new Set(current.map((item) => JSON.stringify(fields(item))));
  return items.filter(({ snippet }) => {
    const key = JSON.stringify(snippet);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

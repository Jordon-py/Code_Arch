// Review backup contents locally and require confirmation before creating cloud rows.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArchiveRestore, Download, FileJson, X } from 'lucide-react';
import { archiveClient } from '../api/config';
import type { Snippet } from '../App';
import { additions, backupParts, downloadArchive, readBackup, type BackupItem } from '../utils/archiveBackup';

interface Props {
  snippets: Snippet[];
  earlierDrafts: Snippet[];
  pins: Set<number>;
  onClose: () => void;
  onAdded: (snippet: Snippet, pinned: boolean) => void;
}

export function BackupDialog({ snippets, earlierDrafts, pins, onClose, onAdded }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [items, setItems] = useState<BackupItem[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [count, setCount] = useState(0);
  // Use the same validation and ID-free copy flow as a file restore.
  const [draftParts] = useState(() => backupParts(earlierDrafts.filter(item =>
    item.title.trim() || item.code.trim()), new Set()));
  const stop = useRef(false);
  const parts = useMemo(() => items ? [] : backupParts(snippets, pins), [items, snippets, pins]);
  const pending = useMemo(() => additions(items ?? [], snippets), [items, snippets]);

  const skipped = (items?.length ?? 0) - pending.length - count;

  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);

  async function review(file: File) {
    setBusy(true);
    setError('');
    setItems(null);
    setCount(0);
    try {
      setItems(await readBackup(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read this backup.');
    } finally {
      setBusy(false);
    }
  }

  async function restore() {
    setBusy(true);
    setError('');
    stop.current = false;
    try {
      // Only confirmed additions leave this browser. Commit each success before continuing.
      for (const { snippet, pinned } of pending) {
        if (stop.current) break;
        const { data } = await archiveClient.post<Snippet>('/snippets/', snippet);
        if (!data?.id) throw new Error();
        onAdded(data, pinned);
        setCount((value) => value + 1);
      }
    } catch {
      setError('Restore interrupted. Reload and reselect the backup to check what reached the cloud.');
      setItems(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} className="backup-dialog" aria-labelledby="backup-title"
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
      <header>
        <h2 id="backup-title">Archive backup</h2>
        <button type="button" aria-label="Close backup" disabled={busy} onClick={onClose}><X size={18} /></button>
      </header>
      <p>Keep a private copy of your code, notes, tags and pins. The JSON file is unencrypted and excludes your browser access key.</p>
      {draftParts.length > 0 && <>
        <p>Earlier drafts are on this device. Review them before adding copies to this archive.</p>
        {draftParts.map((draft, index) =>
          <button key={index} disabled={busy} onClick={() => void review(new File([draft], 'drafts.json'))}>
            Review earlier drafts{draftParts.length > 1 ? ' · Part ' + (index + 1) : ''}
          </button>)}
      </>}
      {parts.length > 1 && <p>Download each part and restore the files individually.</p>}
      {parts.map((part, index) => (
        <button key={index} className="backup-download" disabled={busy}
          onClick={() => downloadArchive(part, parts.length > 1 ? index + 1 : 0)}>
          <Download size={17} />
          {parts.length === 1 ? `Download all (${snippets.length})` : `Download part ${index + 1} of ${parts.length}`}
        </button>
      ))}
      <label className="backup-file">
        <FileJson size={17} /> Choose a backup
        <input type="file" aria-label="Choose a backup" accept=".json,application/json" disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void review(file);
            event.target.value = '';
          }} />
      </label>
      <p role="status">
        {count > 0 && `${count} restored. `}
        {items ? `${pending.length} new · ${skipped} ${skipped === 1 ? 'duplicate' : 'duplicates'} skipped.` :
          !error && 'Preview a file up to 25 MB before adding new snippets to this browser’s cloud archive.'}
      </p>
      {error && <p role="alert">{error}</p>}
      {pending.length > 0 && <>
        <ul>{pending.slice(0, 4).map(({ snippet }, index) =>
          <li key={index}>{snippet.title || 'Untitled'} · {snippet.language}</li>)}</ul>
        {pending.length > 4 && <p>And {pending.length - 4} more</p>}
        {busy ? <button onClick={() => { stop.current = true; }}>Stop after current snippet</button> :
          <button className="backup-download" onClick={restore}><ArchiveRestore size={17} /> Add {pending.length} to archive</button>}
      </>}
    </dialog>
  );
}

// Fetch one snapshot at a time. The editor only changes after an explicit restore.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, CopyPlus, History, RotateCcw, X } from 'lucide-react';
import { isAxiosError } from 'axios';
import type { SaveStatus, Snippet } from '../App';
import { archiveClient } from '../api/config';
import { metadata, sameContent, versionDiff } from '../utils/versionDiff';

interface Revision {
  id: number;
  saved_at: string;
  lines: number;
  kind: 'initial' | 'edit' | 'restore';
}
interface VersionList { versions: Revision[]; current: Snippet }
interface Props {
  snippet: Snippet;
  status: SaveStatus;
  close: () => void;
  openCopy: (item: Snippet) => void;
  onRestored: (item: Snippet) => void;
}

const stamp = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric',
  minute: '2-digit', second: '2-digit' });
const labels = { initial: 'First save', edit: 'Edit', restore: 'Restored' };

function Comparison({ current, candidate }: { current: Snippet; candidate: Snippet }) {
  const [preview, setPreview] = useState(false);
  const diff = useMemo(() => versionDiff(current.code, candidate.code), [current.code, candidate.code]);
  const changes = metadata.filter(key => (current[key] ?? '') !== (candidate[key] ?? ''));
  return (
    <div className="version-compare">
      <div className="version-tabs">
        <button aria-pressed={!preview} onClick={() => setPreview(false)}>Changes</button>
        <button aria-pressed={preview} onClick={() => setPreview(true)}>Preview</button>
        {diff && <span className="change-count">
          <b>+{diff.added}</b> <b>−{diff.removed}</b>
        </span>}
      </div>
      <div className="version-body" tabIndex={0} role="region" aria-label="Version comparison">
        {preview ? <pre>{candidate.code || 'Empty code'}</pre> : <>
          {changes.map(key => (
            <p className="meta-change" key={key}>
              <strong>{key}</strong> {current[key] || 'Empty'} <ArrowRight size={12} /> {candidate[key] || 'Empty'}
            </p>
          ))}
          {!diff ? <p>Large rewrite. Open Preview to review the complete saved code.</p> :
            diff.added + diff.removed === 0 ?
              <p>{current.code === candidate.code ? 'Code is unchanged.' : 'Only line endings changed.'}</p> :
              <div className="line-compare">
                {diff.rows.map((row, index) => (
                  <div className={row.kind} key={index}>
                    <span>{row.before}</span><span>{row.after}</span>
                    <b>{row.kind === 'remove' ? '−' : row.kind === 'add' ? '+' : ' '}</b>
                    <code>{row.text || ' '}</code>
                  </div>
                ))}
              </div>}
          {diff?.truncated && <p>Showing the first 200 rows. Preview includes all code.</p>}
        </>}
      </div>
    </div>
  );
}

export function VersionHistory({ snippet, status, close, openCopy, onRestored }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [list, setList] = useState<VersionList>();
  const [selection, setSelection] = useState<number>();
  const [loaded, setLoaded] = useState<{ id: number; snippet: Snippet }>();
  const [issue, setIssue] = useState('');
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<'clear' | 'restore'>();
  const path = '/snippets/' + snippet.id + '/history';
  const pending = status === 'dirty' || status === 'saving' || status === 'error';
  const head = list?.versions[0]?.id;
  const candidate = selection === head ? list?.current : loaded?.id === selection ? loaded?.snippet : undefined;
  const stale = list && !sameContent(list.current, snippet);

  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);

  useEffect(() => {
    if (pending) return;
    const controller = new AbortController();
    archiveClient.get<VersionList>(path, { signal: controller.signal }).then(({ data }) => {
      if (controller.signal.aborted) return;
      setList(data);
      setSelection((data.versions[1] ?? data.versions[0])?.id);
    }).catch(() => {
      if (!controller.signal.aborted) setIssue('Could not load version history.');
    });
    return () => controller.abort();
  }, [path, pending, reload]);

  useEffect(() => {
    if (!selection || selection === head) return;
    const controller = new AbortController();
    archiveClient.get<Snippet>(path + '/' + selection, { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setLoaded({ id: selection, snippet: data });
    }).catch(() => {
      if (!controller.signal.aborted) setIssue('Could not load this version.');
    });
    return () => controller.abort();
  }, [path, selection, head]);

  useEffect(() => {
    const selected = dialog.current?.querySelector<HTMLElement>('nav button[aria-pressed="true"]');
    selected?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [selection]);

  async function commit(action: 'start' | 'clear' | 'restore') {
    if (busy || pending) return;
    setBusy(true);
    setConfirm(undefined);
    try {
      if (action === 'start') {
        const { data } = await archiveClient.post<VersionList>(path);
        setList(data);
        setSelection(data.versions[0].id);
      } else if (action === 'clear') {
        await archiveClient.delete(path, { params: { expected_head: head } });
        close();
      } else if (selection && candidate && !stale) {
        const { data } = await archiveClient.post<Snippet>(path + '/' + selection + '/restore', { expected_head: head });
        onRestored(data);
      }
    } catch (error) {
      setIssue(isAxiosError(error) && error.response?.status === 409
        ? 'A newer save changed this history. Refresh to compare again.'
        : 'Could not confirm this change. Refresh history before trying again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog className="version-dialog" data-compare={Boolean(head && !issue && !pending)}
      ref={dialog} aria-labelledby="history-title"
      onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
      <header>
        <History size={20} />
        <h2 id="history-title">Version history</h2>
        <button aria-label="Close history" disabled={busy} onClick={close}><X size={17} /></button>
      </header>
      {issue ? <div className="history-empty">
        <p role="alert">{issue}</p>
        <button onClick={() => {
          setList(undefined);
          setSelection(undefined);
          setLoaded(undefined);
          setIssue('');
          setReload(value => value + 1);
        }}>Refresh history</button>
      </div> : pending || !list ? <p className="history-empty" role="status">
        {status === 'error' ? 'Retry the failed save before opening history.' :
          pending ? 'Save your changes before comparing versions.' : 'Loading saved versions…'}
      </p> : !head ? (
        <div className="history-empty">
          <History size={36} />
          <h3>Keep earlier versions of this snippet</h3>
          <p>Starting now, keep the last 12 distinct saves in your cloud archive, including notes and tags.
            Clearing history or deleting the snippet removes those versions.</p>
          <button className="history-primary" disabled={busy} onClick={() => void commit('start')}>
            {busy ? 'Starting…' : 'Start history'}
          </button>
        </div>
      ) : <>
        <div className="history-caption">
          <strong>{snippet.title || 'Untitled snippet'}</strong>
          <span>{list.versions.length} of 12 saves</span>
        </div>
        {stale && <div className="history-warning" role="alert">
          Your editor differs from the cloud. Load the latest save to restore in place.
          <button disabled={busy} onClick={() => onRestored(list.current)}>Load latest save</button>
        </div>}
        <div className="history-grid">
          <nav aria-label="Saved versions">
            {list.versions.map(entry => (
              <button key={entry.id} aria-pressed={selection === entry.id} disabled={busy}
                onClick={() => { setSelection(entry.id); setConfirm(undefined); }}>
                <span>{entry.id === head ? 'Latest save' : labels[entry.kind]} · {entry.lines} {entry.lines === 1 ? 'line' : 'lines'}</span>
                <time dateTime={entry.saved_at}>{stamp.format(new Date(entry.saved_at))}</time>
              </button>
            ))}
          </nav>
          {candidate ? <Comparison key={selection} current={snippet} candidate={candidate} /> :
            <p role="status">Loading version…</p>}
        </div>
        <footer>
          {confirm ? <>
            <span role="alert">{confirm === 'clear' ? 'Stop history and delete all versions? Current code stays.' :
              'Restore as a new save? Your current version stays in history.'}</span>
            <button onClick={() => setConfirm(undefined)}>Cancel</button>
            <button className="history-primary" onClick={() => void commit(confirm)}>
              {confirm === 'clear' ? 'Confirm clear' : 'Confirm restore'}
            </button>
          </> : <>
            <button className="history-clear" disabled={busy} onClick={() => setConfirm('clear')}>Stop &amp; clear</button>
            <button disabled={busy || !candidate} onClick={() => candidate && openCopy(candidate)}>
              <CopyPlus size={15} /> Open as copy
            </button>
            <button className="history-primary" disabled={busy || !candidate || stale || sameContent(snippet, candidate)}
              onClick={() => setConfirm('restore')}><RotateCcw size={15} /> Restore</button>
          </>}
        </footer>
      </>}
    </dialog>
  );
}

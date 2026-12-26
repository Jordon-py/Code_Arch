// Mount only while open so searches and code previews disappear with the dialog.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Archive, Code2, CornerDownLeft, Focus, Plus, Search, X } from 'lucide-react';
import type { Snippet } from '../App';
import { searchCommands, type Jump } from '../utils/commandSearch';
import { languageLabel } from '../utils/archiveNavigation';

interface CommandPaletteProps {
  snippets: Snippet[];
  active: Snippet | null;
  focusMode: boolean;
  onClose: () => void;
  onSelect: (snippet: Snippet, jump?: Jump) => void;
  onNewSnippet: () => void;
  onShowMap: () => void;
  onToggleFocus: () => void;
}

const pageSize = 12;

export function CommandPalette({
  snippets, active, focusMode, onClose, onSelect, onNewSnippet, onShowMap, onToggleFocus,
}: CommandPaletteProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(pageSize);
  const [cursor, setCursor] = useState(0);
  const actions = [
    { name: 'Create a new snippet', icon: Plus, run: onNewSnippet },
    { name: 'Explore the archive map', icon: Archive, run: onShowMap },
    { name: focusMode ? 'Exit focus mode' : 'Enter focus mode', icon: Focus, run: onToggleFocus },
  ].filter(action => action.name.toLowerCase().includes(query.trim().toLowerCase()));
  const { results, hint, more } = useMemo(() =>
    searchCommands(snippets, active, query, limit), [snippets, active, query, limit]);
  const total = results.length + actions.length;
  const count = total + Number(more);
  const index = Math.min(cursor, count - 1);

  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    input.current?.focus();
    return () => node.close();
  }, []);

  function move(next: number) {
    const items = dialog.current?.querySelectorAll<HTMLButtonElement>('.command-item');
    if (next < 0) {
      input.current?.focus();
      setCursor(0);
    } else if (items?.[next]) {
      setCursor(next);
      items[next].focus({ preventScroll: true });
      items[next].scrollIntoView({ block: 'nearest' });
    }
  }

  function handleKeys(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
    const target = event.target as HTMLElement;
    const searching = target === input.current;
    if (!searching && !target.closest('.command-item')) return;
    if (event.key === 'Enter' && searching) {
      event.preventDefault();
      if (!event.repeat && index >= 0) dialog.current?.querySelectorAll<HTMLButtonElement>('.command-item')[index]?.click();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      move(event.key === 'ArrowDown' ? (index + 1) % Math.max(count, 1) : searching ? count - 1 : index - 1);
    } else if (!searching && event.key.length === 1 && event.key !== ' ') {
      input.current?.focus();
    }
  }

  return (
    <dialog className="command-dialog" ref={dialog} aria-label="Command palette"
      onKeyDown={handleKeys} onCancel={onClose}
      onClick={event => { if (event.target === dialog.current) onClose(); }}>
      <div className="command-panel">
        <div className="command-search">
          <Search size={19} aria-hidden="true" />
          <input ref={input} type="text" maxLength={200} aria-label="Search commands and snippets"
            aria-describedby="command-guide" placeholder="Search code or jump to :line" value={query}
            onChange={event => {
              setQuery(event.target.value);
              setLimit(pageSize);
              setCursor(0);
              dialog.current?.querySelector('.command-results')?.scrollTo(0, 0);
            }} />
          <button className="command-close" onClick={onClose} aria-label="Close commands"><X size={17} /></button>
        </div>
        <p id="command-guide">Filter with <kbd>lang:python</kbd> or <kbd>tag:api</kbd> · Jump to <kbd>:42</kbd></p>
        <div className="command-results">
          {actions.map(({ name, icon: Icon, run }, position) =>
            <button className="command-item" key={name} aria-current={index === position}
              onFocus={() => setCursor(position)} onClick={run}>
              <Icon size={16} /><span>{name}</span>
            </button>)}
          {results.map(({ snippet, jump, excerpt }, i) => {
            const position = i + actions.length;
            return (
              <button key={`${snippet.id ?? 'draft'}-${jump?.line ?? 'name'}`}
                className="command-item" aria-current={index === position} data-language={snippet.language}
                onFocus={() => setCursor(position)} onClick={() => onSelect(snippet, jump)}>
                <Code2 size={16} />
                <span className="hit-label">
                  <strong>{snippet.title.trim() || (snippet.id ? 'Untitled snippet' : 'Current draft')}</strong>
                  {excerpt && <code>{excerpt.prefix}<mark>{excerpt.match}</mark>{excerpt.suffix}</code>}
                </span>
                <small>{jump ? 'Line ' + jump.line : languageLabel(snippet.language)}</small>
              </button>
            );
          })}
          {more && <button className="command-item" aria-current={index === total}
            onFocus={() => setCursor(total)} onClick={() => {
              setLimit(value => value + pageSize);
              requestAnimationFrame(() => move(total));
            }}>Show more results</button>}
          {!total && <p className="command-no-results">{hint || 'No matching code, snippets or commands.'}</p>}
        </div>
        <footer className="command-footer">
          <span role="status">{total}{more && '+'} {total === 1 ? 'result' : 'results'}</span>
          <span>↑ ↓ navigate <CornerDownLeft size={13} /> open <kbd>Esc</kbd> close</span>
        </footer>
      </div>
    </dialog>
  );
}

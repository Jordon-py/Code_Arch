import { useEffect, useMemo, useRef, useState } from 'react';
import { Archive, Code2, Focus, Plus, Search, X } from 'lucide-react';
import type { Snippet } from '../App';
import { matchesSnippet } from '../utils/snippetSearch';

interface CommandPaletteProps {
  isOpen: boolean;
  snippets: Snippet[];
  focusMode: boolean;
  onClose: () => void;
  onSelect: (snippet: Snippet) => void;
  onNewSnippet: () => void;
  onShowMap: () => void;
  onToggleFocus: () => void;
}

export function CommandPalette({
  isOpen,
  snippets,
  focusMode,
  onClose,
  onSelect,
  onNewSnippet,
  onShowMap,
  onToggleFocus,
}: CommandPaletteProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const matchingSnippets = useMemo(
    () => snippets.filter((snippet) => matchesSnippet(snippet, query)).slice(0, 8),
    [query, snippets],
  );
  const showActions = !query.trim() || 'new snippet'.includes(query.trim().toLocaleLowerCase()) ||
    'archive map'.includes(query.trim().toLocaleLowerCase()) ||
    'focus mode'.includes(query.trim().toLocaleLowerCase());

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) {
      setQuery('');
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  return (
    <dialog
      className="command-dialog"
      ref={dialogRef}
      aria-label="Command palette"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
    >
      <div className="command-panel">
        <div className="command-search">
          <Search size={19} aria-hidden="true" />
          <input
            autoFocus
            type="search"
            aria-label="Search commands and snippets"
            placeholder="Search commands and snippets…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <button type="button" className="command-close" onClick={onClose} aria-label="Close commands">
            <X size={17} />
          </button>
        </div>
        <div className="command-results">
          {showActions && (
            <div className="command-group">
              <span className="command-group-label">Quick actions</span>
              <button type="button" className="command-item" onClick={onNewSnippet}>
                <Plus size={16} /><span>Create a new snippet</span>
              </button>
              <button type="button" className="command-item" onClick={onShowMap}>
                <Archive size={16} /><span>Explore the archive map</span>
              </button>
              <button type="button" className="command-item" onClick={onToggleFocus}>
                <Focus size={16} /><span>{focusMode ? 'Exit focus mode' : 'Enter focus mode'}</span>
              </button>
            </div>
          )}
          {matchingSnippets.length > 0 && (
            <div className="command-group">
              <span className="command-group-label">Snippets</span>
              {matchingSnippets.map((snippet, index) => (
                <button
                  type="button"
                  className="command-item"
                  key={snippet.id ?? `draft-${index}`}
                  onClick={() => onSelect(snippet)}
                >
                  <Code2 size={16} />
                  <span className="command-snippet-label">
                    <strong>{snippet.title.trim() || 'Untitled snippet'}</strong>
                    <small>{snippet.language}</small>
                  </span>
                  <kbd>↵</kbd>
                </button>
              ))}
            </div>
          )}
          {!showActions && matchingSnippets.length === 0 && (
            <p className="command-no-results">No commands or snippets found.</p>
          )}
        </div>
        <footer className="command-footer">
          <span>Choose an action or snippet</span>
          <span><kbd>esc</kbd> close</span>
        </footer>
      </div>
    </dialog>
  );
}

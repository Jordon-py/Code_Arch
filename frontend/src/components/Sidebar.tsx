// Sidebar browsing shares one ordered result set with the map and workspace count.
import { ArchiveX, ChevronDown, Pin, Plus, Search, X } from 'lucide-react';
import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { Snippet } from '../App';
import { languageLabel, languageOf } from '../utils/archiveNavigation';
import { SnippetCard } from './SnippetCard';

interface SidebarProps {
  browse: boolean;
  onBrowse: (value: boolean) => void;
  snippets: Snippet[];
  filteredSnippets: Snippet[];
  pins: Set<number>;
  onTogglePin: (id: number) => void;
  pinnedOnly: boolean;
  onPinnedOnlyChange: (value: boolean) => void;
  language: string;
  onLanguageChange: (value: string) => void;
  onReset?: () => void;
  activeSnippet: Snippet | null;
  onSelect: (snippet: Snippet) => void;
  onNewSnippet: () => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  onDeleteEmptyDrafts: (ids: number[]) => Promise<void>;
}

export function Sidebar({ 
  browse, onBrowse, snippets, filteredSnippets, pins, onTogglePin, pinnedOnly, onPinnedOnlyChange,
  language, onLanguageChange, onReset,
  activeSnippet, 
  onSelect, 
  onNewSnippet, 
  searchQuery, 
  onSearchChange,
  onDeleteEmptyDrafts,
}: SidebarProps) {
  const [isDraftReviewOpen, setIsDraftReviewOpen] = useState(false);
  const [isConfirmingCleanup, setIsConfirmingCleanup] = useState(false);
  const [isCleaningDrafts, setIsCleaningDrafts] = useState(false);
  const emptyDrafts = useMemo(
    () => snippets.filter((snippet) => snippet.id && !snippet.title.trim() && !snippet.code.trim()),
    [snippets],
  );
  const emptyDraftIds = emptyDrafts.map((snippet) => snippet.id as number);
  const search = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const languages = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of snippets) {
      const name = languageOf(item);
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return [...counts].sort(([a], [b]) => a.localeCompare(b));
  }, [snippets]);

  // Native button focus makes Enter, Space, Tab and screen reader feedback work together.
  const navigate = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const target = event.target as HTMLElement;
    if (event.key === 'Escape') {
      event.preventDefault();
      onReset?.();
      search.current?.focus();
      return;
    }
    if (target.closest('.pin-toggle')) return;
    if (!['ArrowUp', 'ArrowDown', 'Enter'].includes(event.key)) return;
    const items = Array.from(results.current?.querySelectorAll<HTMLButtonElement>('.snippet-item') ?? []);
    if (!items.length) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      if (event.repeat) return;
      (target === search.current ? items[0] : target).click();
      requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>('.code-input')?.focus());
    } else {
      event.preventDefault();
      const index = items.findIndex((item) => item === target);
      const next = event.key === 'ArrowDown' ? index + 1 : index < 0 ? items.length - 1 : index - 1;
      if (next < 0 || next >= items.length) search.current?.focus();
      else items[next].focus();
    }
  };

  const meaningfulSnippetCount = snippets.length - emptyDrafts.length;

  const handleDraftReviewToggle = () => {
    setIsDraftReviewOpen((current) => !current);
    setIsConfirmingCleanup(false);
  };

  const handleCleanupDrafts = async () => {
    if (!isConfirmingCleanup) {
      setIsConfirmingCleanup(true);
      return;
    }

    setIsCleaningDrafts(true);
    await onDeleteEmptyDrafts(emptyDraftIds);
    setIsCleaningDrafts(false);
    setIsConfirmingCleanup(false);
    setIsDraftReviewOpen(false);
  };

  return (
    <aside className="sidebar liquid-glass" data-browse={browse} onKeyDown={(event) => {
      if (event.key === 'Escape' && !onReset && browse) {
        onBrowse(false);
        document.querySelector<HTMLButtonElement>('.library-toggle')?.focus();
      }
    }}>
      <div className="sidebar-header">
        <div className="brand"><img src="/favicon.svg" width="29" height="29" alt="" />Code_Archive</div>
        <div className="archive-count" aria-label="Saved snippet count">
          <strong>{meaningfulSnippetCount}</strong>
          <span>saved</span>
        </div>
      </div>

      <button type="button" className="library-toggle" aria-controls="library" aria-expanded={browse}
        onClick={() => onBrowse(!browse)}>
        Library <ChevronDown size={15} />
      </button>
      <button type="button" className="new-btn" aria-label="New Snippet" onClick={onNewSnippet}>
        <Plus size={18} /><span>New Snippet</span>
      </button>

      <div id="library">
        <div className="archive-tools">
          <div className="search-container">
            <Search size={16} aria-hidden="true" />
            <input
              ref={search}
              type="text"
              className="search-bar"
              placeholder="Search snippets…"
              aria-label="Search snippets"
              aria-keyshortcuts="/"
              aria-describedby="search-help"
              value={searchQuery}
              onKeyDown={navigate}
              onChange={(event) => onSearchChange(event.target.value)}
            />
            {onReset ? (
              <button type="button" className="reset-filters" title="Reset filters (Esc)"
                aria-label="Reset filters" onClick={() => { onReset(); search.current?.focus(); }}>
                <X size={16} />
              </button>
            ) : <kbd aria-hidden="true">/</kbd>}
          </div>
          <span id="search-help" className="archive-sr">Use arrows to browse, Enter to open and Escape to reset filters.</span>
          <div className="archive-filters">
            <select aria-label="Filter by language" value={language}
              onChange={(event) => onLanguageChange(event.target.value)}>
              <option value="">All languages</option>
              {language && !languages.some(([name]) => name === language) && (
                <option value={language}>{languageLabel(language)} (0)</option>
              )}
              {languages.map(([name, count]) => (
                <option key={name} value={name}>{languageLabel(name)} ({count})</option>
              ))}
            </select>
            <button type="button" aria-pressed={pinnedOnly} onClick={() => onPinnedOnlyChange(!pinnedOnly)}>
              <Pin size={14} aria-hidden="true" /> Pinned {pins.size}
            </button>
          </div>
        </div>

        {emptyDrafts.length > 0 && (
          <section className={`draft-review ${isDraftReviewOpen ? 'open' : ''}`} aria-label="Empty draft review">
            <button type="button" className="draft-review-toggle" onClick={handleDraftReviewToggle}>
              <span>
                <ArchiveX size={15} />
                Empty drafts
              </span>
              <strong>{emptyDrafts.length}</strong>
            </button>
            {isDraftReviewOpen && (
              <div className="draft-review-panel">
                <p>{emptyDrafts.length} saved drafts have no title and no code.</p>
                <button
                  type="button"
                  className={`draft-cleanup-btn ${isConfirmingCleanup ? 'confirming' : ''}`}
                  onClick={handleCleanupDrafts}
                  disabled={isCleaningDrafts}
                >
                  {isCleaningDrafts
                    ? 'Cleaning...'
                    : isConfirmingCleanup
                      ? `Confirm delete ${emptyDrafts.length}`
                      : 'Review cleanup'}
                </button>
              </div>
            )}
          </section>
        )}

        <div className="snippet-list" ref={results} onKeyDown={navigate}>
          {filteredSnippets.length === 0 && (
            <p className="snippet-list-empty">
              {!snippets.length ? 'Your saved snippets will appear here.' :
                pinnedOnly && !pins.size ? 'No pins yet. Turn off Pinned and use a pin beside a snippet.' :
                  'No matches. Reset filters with × or Esc.'}
            </p>
          )}
          {filteredSnippets.map((snippet, index) => (
            <SnippetCard key={snippet.id ?? index} snippet={snippet}
              active={activeSnippet?.id === snippet.id}
              pinned={snippet.id != null && pins.has(snippet.id)}
              onOpen={() => onSelect(snippet)}
              onPin={() => {
                if (snippet.id == null) return;
                if (pinnedOnly) search.current?.focus();
                onTogglePin(snippet.id);
              }}
            />
          ))}
        </div>
      </div>
    </aside>
  );
}

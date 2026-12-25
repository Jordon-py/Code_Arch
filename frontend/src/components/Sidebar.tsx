import { ArchiveX, Plus, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Snippet } from '../App';
import { matchesSnippet } from '../utils/snippetSearch';

interface SidebarProps {
  snippets: Snippet[];
  activeSnippet: Snippet | null;
  onSelect: (snippet: Snippet) => void;
  onNewSnippet: () => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  onDeleteEmptyDrafts: (ids: number[]) => Promise<void>;
}

export function Sidebar({ 
  snippets, 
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
  const filteredSnippets = snippets.filter((snippet) => matchesSnippet(snippet, searchQuery)).sort((first, second) => {
    const firstScore = Number(Boolean(first.title.trim())) + Number(Boolean(first.code.trim()));
    const secondScore = Number(Boolean(second.title.trim())) + Number(Boolean(second.code.trim()));
    return secondScore - firstScore;
  });

  const getDisplayTitle = (snippet: Snippet) => {
    if (snippet.title.trim()) return snippet.title;
    return snippet.code.trim() ? 'Untitled snippet' : 'Untitled draft';
  };

  const getLineCount = (snippet: Snippet) =>
    snippet.code.trim() ? snippet.code.split(/\r\n|\r|\n/).length : 0;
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
    <aside className="sidebar liquid-glass">
      <div className="sidebar-header">
        <div className="brand">Code_Archive</div>
        <div className="archive-count" aria-label="Saved snippet count">
          <strong>{meaningfulSnippetCount}</strong>
          <span>saved</span>
        </div>
      </div>

      <button type="button" className="new-btn" onClick={onNewSnippet}>
        <Plus size={18} /> New Snippet
      </button>

      <div className="search-container" style={{ position: 'relative' }}>
        <Search
          size={16}
          color="var(--text-muted)"
          style={{ position: 'absolute', left: '10px', top: '12px' }}
        />
        <input
          type="text"
          className="search-bar"
          placeholder="Search snippets..."
          aria-label="Search snippets"
          aria-keyshortcuts="/"
          value={searchQuery}
          onChange={(event) => onSearchChange(event.target.value)}
          style={{ paddingLeft: '36px' }}
        />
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

      <div className="snippet-list">
        {filteredSnippets.length === 0 && (
          <p className="snippet-list-empty">
            {snippets.length ? 'No snippets match this search.' : 'Your saved snippets will appear here.'}
          </p>
        )}
        {filteredSnippets.map((snippet, index) => (
          <button
            key={snippet.id ?? index}
            type="button"
            className={`snippet-item ${activeSnippet?.id === snippet.id ? 'active' : ''}`}
            onClick={() => onSelect(snippet)}
          >
            <span className="snippet-title">{getDisplayTitle(snippet)}</span>
            <span className="snippet-meta">
              <span className="language-tag">{snippet.language}</span>
              <span>{getLineCount(snippet)} lines</span>
            </span>
          </button>
        ))}
      </div>
    </aside>
  );
}

// Keep native text editing, code navigation and syntax highlighting on a shared coordinate system.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  CircleCheck,
  Copy,
  CopyPlus,
  LoaderCircle,
  Minus,
  Plus,
  ScanSearch,
  Save,
  Search,
  Sparkles,
  Tags,
  Trash2,
  X,
} from 'lucide-react';
import { PrismLight as SyntaxHighlighter } from 'react-syntax-highlighter';
import type { ArchiveIntelligenceResult } from '../api/archiveIntelligence';
import type { SaveStatus } from '../App';
import { FindBar } from './FindBar';
import { inspectCode } from '../utils/codeHealth';

interface Snippet {
  id?: number;
  title: string;
  code: string;
  language: string;
  description?: string | null;
  tags?: string | null;
}

interface SnippetEditorProps {
  snippet: Snippet | null;
  onChange: (snippet: Snippet) => void;
  onDuplicate: (snippet: Snippet) => void;
  onSave: (snippet: Snippet) => void;
  onDelete: (id: number) => void;
  saveStatus: SaveStatus;
  onAnalyze: (snippet: Snippet) => Promise<ArchiveIntelligenceResult>;
}

type IntelligenceStatus = 'idle' | 'analyzing' | 'ready' | 'error';
const EDITOR_SCALE_KEY = 'code-archive.editor-scale.v1';

function readEditorScale(): number {
  try {
    const savedScale = Number(localStorage.getItem(EDITOR_SCALE_KEY));
    return Number.isFinite(savedScale) && savedScale >= 0.8 && savedScale <= 1.4 ? savedScale : 1;
  } catch (error) {
    console.error('Unable to read the editor text size preference', error);
    return 1;
  }
}

const saveStatusCopy: Record<SaveStatus, string> = {
  idle: 'Ready',
  dirty: 'Unsaved changes',
  saving: 'Saving...',
  saved: 'Saved',
  error: 'Save failed',
};

const premiumSyntaxTheme: Record<string, CSSProperties> = {
  'code[class*="language-"]': {
    color: '#e8edf6',
    background: 'transparent',
    fontFamily: 'var(--font-mono)',
    fontSize: 'var(--editor-font-size, 0.9rem)',
    lineHeight: 1.6,
    textShadow: 'none',
    whiteSpace: 'pre',
  },
  'pre[class*="language-"]': {
    color: '#e8edf6',
    background: 'transparent',
    fontFamily: 'var(--font-mono)',
    fontSize: 'var(--editor-font-size, 0.9rem)',
    lineHeight: 1.6,
    textShadow: 'none',
  },
  comment: { color: '#6d7788', fontStyle: 'italic' },
  prolog: { color: '#6d7788' },
  doctype: { color: '#6d7788' },
  cdata: { color: '#6d7788' },
  punctuation: { color: '#8ea0b8' },
  property: { color: '#8fd7ff' },
  tag: { color: '#7dd3fc' },
  boolean: { color: '#ffb86b' },
  number: { color: '#ffb86b' },
  constant: { color: '#ffdf8f' },
  symbol: { color: '#ffdf8f' },
  deleted: { color: '#ff7b8a' },
  selector: { color: '#9fe3b1' },
  'attr-name': { color: '#9fe3b1' },
  string: { color: '#f6c96b' },
  char: { color: '#f6c96b' },
  builtin: { color: '#9fe3b1' },
  inserted: { color: '#9fe3b1' },
  operator: { color: '#e7a7c7' },
  entity: { color: '#e7a7c7' },
  url: { color: '#8fd7ff' },
  atrule: { color: '#ffdf8f' },
  'attr-value': { color: '#f6c96b' },
  keyword: { color: '#7dd3fc', fontWeight: 700 },
  function: { color: '#c9d8ff' },
  'class-name': { color: '#ffdf8f' },
  regex: { color: '#e7a7c7' },
  important: { color: '#ff7b8a', fontWeight: 700 },
  variable: { color: '#e8edf6' },
};

function SaveStatusIcon({ status }: { status: SaveStatus }) {
  if (status === 'saving') return <LoaderCircle className="status-icon spinning" size={14} />;
  if (status === 'saved') return <CircleCheck className="status-icon success" size={14} />;
  if (status === 'error') return <AlertTriangle className="status-icon error" size={14} />;
  return <span className={`status-dot ${status}`} aria-hidden="true" />;
}

export function SnippetEditor({
  snippet,
  onChange,
  onDuplicate,
  onSave,
  onDelete,
  saveStatus,
  onAnalyze,
}: SnippetEditorProps) {
  const [copied, setCopied] = useState(false);
  const [intelligenceStatus, setIntelligenceStatus] = useState<IntelligenceStatus>('idle');
  const [intelligenceError, setIntelligenceError] = useState('');
  const [reviewDraft, setReviewDraft] = useState<ArchiveIntelligenceResult | null>(null);
  const [tagInput, setTagInput] = useState('');
  const [editorScale, setEditorScale] = useState(readEditorScale);
  const [copyFeedback, setCopyFeedback] = useState('');
  const [isCodeHealthOpen, setIsCodeHealthOpen] = useState(false);
  const codeTextareaRef = useRef<HTMLTextAreaElement>(null);
  const [searchEditor, setSearchEditor] = useState<HTMLTextAreaElement | null>(null);
  // Textareas normalize CRLF. Keep line navigation, search offsets and the overlay in sync.
  const codeValue = useMemo(() => (snippet?.code ?? '').replace(/\r\n?/g, '\n'), [snippet?.code]);
  const openSearch = () => {
    if (searchEditor) document.querySelector<HTMLInputElement>('.find-query')?.select();
    else setSearchEditor(codeTextareaRef.current);
  };
  const closeSearch = () => {
    setSearchEditor(null);
    codeTextareaRef.current?.focus();
  };
  const editorFontSize = `${(0.9 * editorScale).toFixed(2)}rem`;

  const editorMetrics = useMemo(() => {
    const lineCount = codeValue.length ? codeValue.split(/\r\n|\r|\n/).length : 0;
    return {
      lineCount,
      characterCount: codeValue.length,
    };
  }, [codeValue]);
  const codeHealthFindings = useMemo(
    () => inspectCode(codeValue, snippet?.language ?? ''),
    [codeValue, snippet?.language],
  );
  const lineNumbers = useMemo(
    () => Array.from({ length: Math.max(editorMetrics.lineCount, 1) }, (_, index) => index + 1),
    [editorMetrics.lineCount],
  );
  const lineStarts = useMemo(() => {
    const starts = [0];
    for (let index = 0; index < codeValue.length; index += 1) {
      if (codeValue[index] === '\r' || codeValue[index] === '\n') {
        if (codeValue[index] === '\r' && codeValue[index + 1] === '\n') index += 1;
        starts.push(index + 1);
      }
    }
    return starts;
  }, [codeValue]);
  const minimapSegments = useMemo(() => {
    const lines = codeValue.split(/\r\n|\r|\n/);
    const stride = Math.max(1, Math.ceil(lines.length / 80));
    return Array.from({ length: Math.ceil(lines.length / stride) }, (_, index) => {
      const start = index * stride;
      const segmentLines = lines.slice(start, start + stride);
      const maxLength = Math.max(...segmentLines.map((line) => Math.min(line.length, 100)), 0);
      return {
        startLine: start + 1,
        endLine: Math.min(start + stride, lines.length),
        width: Math.max(5, maxLength),
        hasCode: segmentLines.some((line) => line.trim()),
      };
    });
  }, [codeValue]);

  useEffect(() => {
    try {
      localStorage.setItem(EDITOR_SCALE_KEY, String(editorScale));
    } catch (error) {
      console.error('Unable to save the editor text size preference', error);
    }
  }, [editorScale]);

  if (!snippet) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: 'var(--text-muted)' }}>
        Select or create a snippet to begin.
      </div>
    );
  }

  const handleSave = () => {
    onSave(snippet);
  };

  const handleEditorShortcut = (event: KeyboardEvent<HTMLElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape' && searchEditor) {
      event.preventDefault();
      closeSearch();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
      event.preventDefault();
      openSearch();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'c') {
      event.preventDefault();
      void copyToClipboard();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      handleSave();
    }
  };

  const handleBlurSave = (event: FocusEvent<HTMLElement>) => {
    const nextTarget = event.relatedTarget as HTMLElement | null;
    if (nextTarget?.closest('.ai-review-panel') || nextTarget?.closest('.intelligence-btn')) {
      return;
    }
    if (saveStatus === 'dirty' && (snippet.title.trim() || snippet.code.trim())) {
      handleSave();
    }
  };

  const copyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(snippet.code);
      setCopied(true);
      setCopyFeedback('Copied to clipboard');
      window.setTimeout(() => {
        setCopied(false);
        setCopyFeedback('');
      }, 1800);
    } catch (error) {
      console.error('Unable to copy the snippet to the clipboard', error);
      setCopyFeedback('Clipboard access is unavailable');
    }
  };

  const jumpToLine = (line: number) => {
    const editor = codeTextareaRef.current;
    if (!editor) return;
    const offset = lineStarts[line - 1] ?? codeValue.length;
    const lineHeight = Number.parseFloat(window.getComputedStyle(editor).lineHeight) || 24;
    editor.focus();
    editor.setSelectionRange(offset, offset);
    editor.scrollTop = Math.max(0, (line - 1) * lineHeight - editor.clientHeight * 0.35);
  };

  const handleAnalyze = async () => {
    if (!snippet.code.trim()) {
      setIntelligenceStatus('error');
      setIntelligenceError('Add code before running Archive Intelligence.');
      return;
    }

    setIntelligenceStatus('analyzing');
    setIntelligenceError('');

    try {
      const result = await onAnalyze(snippet);
      setReviewDraft(result);
      setTagInput(result.tags.join(', '));
      setIntelligenceStatus('ready');
    } catch (error) {
      console.error('Archive Intelligence failed', error);
      setIntelligenceStatus('error');
      setIntelligenceError('Archive Intelligence is unavailable. Normal saving still works.');
    }
  };

  const getTagsForSave = () =>
    tagInput
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean)
      .join(', ');

  const applyReviewMetadata = () => {
    if (!reviewDraft) return;
    onChange({
      ...snippet,
      title: reviewDraft.suggested_title || snippet.title,
      description: reviewDraft.summary,
      tags: getTagsForSave(),
      language: reviewDraft.language || snippet.language,
    });
  };

  const applyImprovedCode = () => {
    if (!reviewDraft?.improved_code) return;
    onChange({
      ...snippet,
      code: reviewDraft.improved_code,
    });
  };

  return (
    <section
      className="editor-shell"
      onKeyDown={handleEditorShortcut}
      style={{ '--editor-font-size': editorFontSize } as CSSProperties}
    >
      <div className="editor-header">
        <div className="title-group">
          <input
            type="text"
            className="title-input"
            placeholder="Snippet Title..."
            aria-label="Snippet Title"
            value={snippet.title}
            onChange={(e) => onChange({...snippet, title: e.target.value})}
            onBlur={handleBlurSave}
          />
          <div className={`save-status ${saveStatus}`} aria-live="polite">
            <SaveStatusIcon status={saveStatus} />
            {saveStatusCopy[saveStatus]}
          </div>
        </div>
        <select
          className="language-selector"
          aria-label="Select Language"
          value={snippet.language}
          onChange={(e) => {
            onChange({...snippet, language: e.target.value});
          }}
          onBlur={handleBlurSave}
        >
          <option value="python">Python</option>
          <option value="javascript">JavaScript</option>
          <option value="html">HTML</option>
          <option value="css">CSS</option>
        </select>
        <div className="editor-actions">
          <button
            type="button"
            className="intelligence-btn"
            onClick={handleAnalyze}
            disabled={intelligenceStatus === 'analyzing'}
            title="Review with Archive Intelligence"
            aria-label="Review with Archive Intelligence"
          >
            {intelligenceStatus === 'analyzing' ? (
              <LoaderCircle className="spinning" size={16} />
            ) : (
              <Sparkles size={16} />
            )}
            <span>{intelligenceStatus === 'analyzing' ? 'Reviewing' : 'AI Review'}</span>
          </button>
          <button
            type="button"
            className={`action-btn health-trigger${isCodeHealthOpen ? ' active' : ''}`}
            onClick={() => setIsCodeHealthOpen((open) => !open)}
            aria-label="Inspect code quality"
            aria-expanded={isCodeHealthOpen}
            aria-controls="code-health-panel"
            title="Inspect code quality locally"
          >
            <ScanSearch size={18} />
          </button>
          <button type="button" className="action-btn" onClick={openSearch} aria-label="Find and replace"
            aria-keyshortcuts="Control+f Meta+f" aria-expanded={!!searchEditor} title="Find and replace (Ctrl or Cmd + F)">
            <Search size={17} />
          </button>
          <button type="button" className="action-btn" onClick={copyToClipboard} title="Copy Code" aria-label="Copy Code">
            {copied ? <Check size={18} color="#00ff00" /> : <Copy size={18} />}
          </button>
          <button
            type="button"
            className="action-btn"
            onClick={() => onDuplicate(snippet)}
            title="Duplicate snippet"
            aria-label="Duplicate snippet"
            disabled={!snippet.title.trim() && !snippet.code.trim()}
          >
            <CopyPlus size={18} />
          </button>
          <button type="button" className="action-btn" onClick={handleSave} title="Save" aria-label="Save Snippet">
            <Save size={18} />
          </button>
          {snippet.id && (
            <button type="button" className="action-btn delete" disabled={saveStatus === 'saving'} onClick={() => onDelete(snippet.id as number)} title="Delete" aria-label="Delete Snippet">
              <Trash2 size={18} />
            </button>
          )}
        </div>
      </div>

      <details className="snippet-context">
        <summary>
          <span className="context-summary-title"><Tags size={15} /> Snippet context</span>
          <span className="context-summary-value">
            {snippet.tags?.trim() || snippet.description?.trim() || 'Add notes and tags'}
          </span>
          <ChevronDown size={15} className="context-chevron" />
        </summary>
        <div className="context-fields">
          <label>
            <span>Description</span>
            <textarea
              aria-label="Snippet description"
              rows={2}
              placeholder="What does this snippet solve?"
              value={snippet.description ?? ''}
              onChange={(event) => onChange({ ...snippet, description: event.target.value })}
            />
          </label>
          <label>
            <span>Tags</span>
            <input
              aria-label="Snippet tags"
              placeholder="react, api, utility"
              value={snippet.tags ?? ''}
              onChange={(event) => onChange({ ...snippet, tags: event.target.value })}
            />
          </label>
        </div>
      </details>

      {isCodeHealthOpen && (
        <section
          id="code-health-panel"
          className="code-health-panel"
          aria-label="Local code health inspection"
        >
          <header className="code-health-header">
            <div>
              <span className="code-health-kicker">Local inspection</span>
              <h2>Code health</h2>
            </div>
            <span className="code-health-privacy">Runs in this browser · code stays local</span>
          </header>
          <div className="code-health-summary" aria-live="polite">
            {codeHealthFindings.length
              ? `${codeHealthFindings.length} ${codeHealthFindings.length === 1 ? 'finding' : 'findings'} · ${editorMetrics.lineCount} lines checked`
              : `No known issues detected · ${editorMetrics.lineCount} lines checked`}
          </div>
          {codeHealthFindings.length ? (
            <ul className="code-health-findings">
              {codeHealthFindings.map((finding) => (
                <li key={finding.id}>
                  <button
                    type="button"
                    className={`code-health-finding ${finding.severity}`}
                    onClick={() => jumpToLine(finding.line)}
                    aria-label={`Jump to line ${finding.line}: ${finding.message}`}
                  >
                    <span className="code-health-line">L{finding.line}</span>
                    <span className="code-health-copy">
                      <strong>{finding.message}</strong>
                      <span>{finding.suggestion}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="code-health-empty">
              This lightweight check looks for common cleanup and debugging issues; it is not a full language linter.
            </p>
          )}
        </section>
      )}

      {intelligenceStatus !== 'idle' && (
        <section className={`ai-review-panel ${intelligenceStatus}`} aria-label="Archive Intelligence review">
          <div className="ai-review-header">
            <div>
              <span className="ai-kicker">Archive Intelligence</span>
              <h2>{intelligenceStatus === 'ready' ? 'Save review' : 'Reviewing snippet'}</h2>
            </div>
            <div className="ai-review-header-actions">
              {reviewDraft && <span className={`ai-source ${reviewDraft.source}`}>{reviewDraft.source}</span>}
              <button
                type="button"
                className="ai-close-btn"
                aria-label="Close Archive Intelligence"
                onClick={() => {
                  setIntelligenceStatus('idle');
                  setIntelligenceError('');
                  setReviewDraft(null);
                }}
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {intelligenceStatus === 'analyzing' && (
            <div className="ai-review-loading">
              <LoaderCircle className="spinning" size={18} />
              <span>Gemma is reading the snippet and preparing archive metadata.</span>
            </div>
          )}

          {intelligenceStatus === 'error' && (
            <div className="ai-review-error">
              <AlertTriangle size={17} />
              <span>{intelligenceError}</span>
            </div>
          )}

          {reviewDraft && intelligenceStatus === 'ready' && (
            <div className="ai-review-content">
              {reviewDraft.duplicate_hint && (
                <div className="ai-duplicate-warning">
                  <AlertTriangle size={16} />
                  <span>{reviewDraft.duplicate_hint}</span>
                </div>
              )}

              <label className="ai-field">
                <span>Suggested title</span>
                <input
                  value={reviewDraft.suggested_title}
                  onChange={(event) =>
                    setReviewDraft({ ...reviewDraft, suggested_title: event.target.value })
                  }
                />
              </label>

              <label className="ai-field">
                <span>Summary</span>
                <textarea
                  value={reviewDraft.summary}
                  onChange={(event) => setReviewDraft({ ...reviewDraft, summary: event.target.value })}
                />
              </label>

              <label className="ai-field">
                <span>Tags</span>
                <input
                  value={tagInput}
                  onChange={(event) => setTagInput(event.target.value)}
                  placeholder="react, utility, api"
                />
              </label>

              <div className="ai-review-grid">
                <div>
                  <span className="ai-section-label">Use case</span>
                  <p>{reviewDraft.use_case}</p>
                </div>
                <div>
                  <span className="ai-section-label">Risks</span>
                  {reviewDraft.risks.length ? (
                    <ul>
                      {reviewDraft.risks.map((risk) => (
                        <li key={risk}>{risk}</li>
                      ))}
                    </ul>
                  ) : (
                    <p>No major risks found.</p>
                  )}
                </div>
              </div>

              <div className="ai-review-actions">
                <button type="button" className="ai-apply-btn" onClick={applyReviewMetadata}>
                  Apply metadata
                </button>
                {reviewDraft.improved_code && reviewDraft.improved_code !== snippet.code && (
                  <button type="button" className="ai-secondary-btn" onClick={applyImprovedCode}>
                    Use cleaned code
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {searchEditor && <FindBar editor={searchEditor} code={codeValue}
        onChange={(code) => onChange({ ...snippet, code })} onClose={closeSearch} />}
      <div className="code-container">
        <div className="line-gutter" aria-hidden="true">
          {lineNumbers.map((lineNumber) => (
            <span key={lineNumber}>{lineNumber}</span>
          ))}
        </div>
        <textarea
          ref={codeTextareaRef}
          className="code-input"
          aria-label="Code Editor"
          wrap="off"
          value={codeValue}
          onChange={(e) => onChange({...snippet, code: e.target.value})}
          onBlur={handleBlurSave}
          onScroll={(event) => {
            const container = event.currentTarget.parentElement;
            const layers = container?.querySelectorAll<HTMLElement>('.code-display, .match-layer');
            const gutter = container?.querySelector<HTMLElement>('.line-gutter');
            const { scrollLeft, scrollTop } = event.currentTarget;
            layers?.forEach((layer) => layer.scrollTo(scrollLeft, scrollTop));
            if (gutter) gutter.style.transform = `translateY(-${event.currentTarget.scrollTop}px)`;
          }}
          spellCheck="false"
        />
        <SyntaxHighlighter
          language={snippet.language}
          style={premiumSyntaxTheme}
          customStyle={{
            margin: 0,
            padding: '1.5rem 4.2rem 1.5rem 4.6rem',
            background: 'transparent',
            height: '100%',
            overflow: 'auto',
          }}
          className="code-display"
        >
          {codeValue + '\u200b'}
        </SyntaxHighlighter>
        <nav
          className="code-minimap"
          aria-label="Code map"
          style={{ height: `${Math.max(28, Math.min(editorMetrics.lineCount * 6, 480))}px` }}
        >
          {minimapSegments.map((segment) => {
            const lineLabel = segment.startLine === segment.endLine
              ? `line ${segment.startLine}`
              : `lines ${segment.startLine} to ${segment.endLine}`;
            return (
              <button
                type="button"
                key={segment.startLine}
                className={`minimap-segment${segment.hasCode ? ' populated' : ''}`}
                onClick={() => jumpToLine(segment.startLine)}
                aria-label={`Jump to ${lineLabel}`}
                title={`Jump to ${lineLabel}`}
                style={{ top: `${((segment.startLine - 1) / Math.max(1, editorMetrics.lineCount)) * 100}%` }}
              >
                <span style={{ width: `${segment.width}%` }} />
              </button>
            );
          })}
        </nav>
      </div>

      {copyFeedback && <span className="copy-feedback" role="status">{copyFeedback}</span>}
      <footer className="editor-status-bar" aria-label="Snippet details">
        <span>{snippet.language.toUpperCase()}</span>
        <span>{editorMetrics.lineCount} lines</span>
        <span>{editorMetrics.characterCount} chars</span>
        <div className="editor-scale-controls" aria-label="Editor text size">
          <button
            type="button"
            onClick={() => setEditorScale((scale) => Math.max(0.8, Number((scale - 0.1).toFixed(1))))}
            aria-label="Decrease editor text size"
            title="Decrease editor text size"
          >
            <Minus size={13} />
          </button>
          <span aria-live="polite">{Math.round(editorScale * 100)}%</span>
          <button
            type="button"
            onClick={() => setEditorScale((scale) => Math.min(1.4, Number((scale + 0.1).toFixed(1))))}
            aria-label="Increase editor text size"
            title="Increase editor text size"
          >
            <Plus size={13} />
          </button>
        </div>
      </footer>
    </section>
  );
}

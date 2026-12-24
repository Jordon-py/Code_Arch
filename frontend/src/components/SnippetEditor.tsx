import { useMemo, useState, type CSSProperties, type FocusEvent, type KeyboardEvent } from 'react';
import {
  AlertTriangle,
  Check,
  CircleCheck,
  Copy,
  LoaderCircle,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { PrismLight as SyntaxHighlighter } from 'react-syntax-highlighter';
import type { ArchiveIntelligenceResult } from '../api/archiveIntelligence';
import type { SaveStatus } from '../App';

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
  onSave: (snippet: Snippet) => void;
  onDelete: (id: number) => void;
  saveStatus: SaveStatus;
  onAnalyze: (snippet: Snippet) => Promise<ArchiveIntelligenceResult>;
}

type IntelligenceStatus = 'idle' | 'analyzing' | 'ready' | 'error';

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
    fontSize: '0.9rem',
    lineHeight: 1.6,
    textShadow: 'none',
    whiteSpace: 'pre',
  },
  'pre[class*="language-"]': {
    color: '#e8edf6',
    background: 'transparent',
    fontFamily: 'var(--font-mono)',
    fontSize: '0.9rem',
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
  const codeValue = snippet?.code ?? '';

  const editorMetrics = useMemo(() => {
    const lineCount = codeValue.length ? codeValue.split(/\r\n|\r|\n/).length : 0;
    return {
      lineCount,
      characterCount: codeValue.length,
    };
  }, [codeValue]);
  const lineNumbers = useMemo(
    () => Array.from({ length: Math.max(editorMetrics.lineCount, 1) }, (_, index) => index + 1),
    [editorMetrics.lineCount],
  );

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

  const copyToClipboard = () => {
    navigator.clipboard.writeText(snippet.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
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
    <section className="editor-shell" onKeyDown={handleEditorShortcut}>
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
          <button type="button" className="action-btn" onClick={copyToClipboard} title="Copy Code" aria-label="Copy Code">
            {copied ? <Check size={18} color="#00ff00" /> : <Copy size={18} />}
          </button>
          <button type="button" className="action-btn" onClick={handleSave} title="Save" aria-label="Save Snippet">
            <Save size={18} />
          </button>
          {snippet.id && (
            <button type="button" className="action-btn delete" onClick={() => onDelete(snippet.id as number)} title="Delete" aria-label="Delete Snippet">
              <Trash2 size={18} />
            </button>
          )}
        </div>
      </div>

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

      <div className="code-container">
        <div className="line-gutter" aria-hidden="true">
          {lineNumbers.map((lineNumber) => (
            <span key={lineNumber}>{lineNumber}</span>
          ))}
        </div>
        <textarea 
          className="code-input"
          aria-label="Code Editor"
          value={snippet.code}
          onChange={(e) => onChange({...snippet, code: e.target.value})}
          onBlur={handleBlurSave}
          spellCheck="false"
        />
        <SyntaxHighlighter
          language={snippet.language}
          style={premiumSyntaxTheme}
          customStyle={{
            margin: 0,
            padding: '1.5rem 1.5rem 1.5rem 4.6rem',
            background: 'transparent',
            height: '100%',
            overflow: 'auto',
          }}
          className="code-display"
        >
          {snippet.code || ' '}
        </SyntaxHighlighter>
      </div>

      <footer className="editor-status-bar" aria-label="Snippet details">
        <span>{snippet.language.toUpperCase()}</span>
        <span>{editorMetrics.lineCount} lines</span>
        <span>{editorMetrics.characterCount} chars</span>
        <span>Ctrl / Cmd + S</span>
      </footer>
    </section>
  );
}

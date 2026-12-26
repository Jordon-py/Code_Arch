// One focus target opens the snippet. A sibling button manages the pin independently.
import { memo, useMemo } from 'react';
import { Pin } from 'lucide-react';
import type { Snippet } from '../App';
import { languageLabel, languageOf } from '../utils/archiveNavigation';

interface CardProps {
  snippet: Snippet;
  active: boolean;
  pinned: boolean;
  onOpen: () => void;
  onPin: () => void;
}

// Sample actual line lengths without rendering or executing the source.
const CodeProfile = memo(function CodeProfile({ code }: { code: string }) {
  const lines = useMemo(() => code.trim() ? code.split(/\r\n?|\n/) : [], [code]);
  const stride = Math.max(1, Math.ceil(lines.length / 12));
  return (
    <>
      <span>{lines.length} {lines.length === 1 ? 'line' : 'lines'}</span>
      <svg className="code-profile" viewBox="0 0 48 18" aria-hidden="true">
        {Array.from({ length: 12 }, (_, index) => {
          const length = lines[index * stride]?.trim().length ?? 0;
          const height = Math.min(17, 2 + Math.sqrt(length) * 2);
          return <rect key={index} x={index * 4} y={18 - height} width="2.5" height={height}
            rx="1.25" opacity={length ? 1 : 0.28} />;
        })}
      </svg>
    </>
  );
});

export function SnippetCard({ snippet, active, pinned, onOpen, onPin }: CardProps) {
  const title = snippet.title.trim() || (snippet.code.trim() ? 'Untitled snippet' : 'Untitled draft');
  const language = languageOf(snippet);
  return (
    <div className="snippet-card" data-language={language}>
      <button type="button" className={`snippet-item${active ? ' active' : ''}`}
        aria-current={active ? 'true' : undefined} title={title} onClick={onOpen}>
        <span className="snippet-title">{title}</span>
        <span className="snippet-meta">
          <span className="language-tag">{languageLabel(language)}</span>
          <CodeProfile code={snippet.code} />
        </span>
      </button>
      {snippet.id != null && (
        <button type="button" className="pin-toggle" onClick={onPin}
          aria-label={`Pin ${title}`} aria-pressed={pinned}
          title={pinned ? 'Unpin snippet' : 'Pin snippet'}>
          <Pin size={16} fill={pinned ? 'currentColor' : 'none'} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

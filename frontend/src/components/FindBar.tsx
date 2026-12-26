// Find literal code and show the active match without taking focus from the search input.
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, ArrowUp, CaseSensitive, Undo2, X } from 'lucide-react';

interface Props {
  editor: HTMLTextAreaElement;
  code: string;
  onChange: (code: string) => void;
  onClose: () => void;
}

export function FindBar({ editor, code, onChange, onClose }: Props) {
  const [query, setQuery] = useState(() => editor.value.slice(editor.selectionStart, editor.selectionEnd).split('\n')[0]);
  const [replacement, setReplacement] = useState('');
  const [sensitive, setSensitive] = useState(false);
  const [anchor, setAnchor] = useState(editor.selectionStart);
  const [undo, setUndo] = useState<{ before: string; after: string } | null>(null);
  const highlight = useRef<HTMLElement>(null);
  const matches = useMemo(() => {
    if (!query) return [];
    // Literal search keeps punctuation in code safe. Match indices refer to the original UTF-16 text.
    const pattern = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), sensitive ? 'gu' : 'giu');
    return Array.from(code.matchAll(pattern), (match) => match.index);
  }, [code, query, sensitive]);
  const current = Math.max(0, matches.findIndex((offset) => offset >= anchor));
  const start = matches[current];
  const end = start + query.length;
  const blocked = (count: number) => !matches.length || code.length + (replacement.length - query.length) * count > 262144;

  useLayoutEffect(() => {
    const mark = highlight.current;
    if (!mark || document.activeElement === editor) return;
    // Measure rendered text so tab stops, zoom and wide characters all scroll into view.
    editor.setSelectionRange(start, end);
    editor.scrollTo(Math.max(0, mark.offsetLeft - editor.clientWidth / 3), Math.max(0, mark.offsetTop - editor.clientHeight / 3));
    mark.parentElement!.scrollTo(editor.scrollLeft, editor.scrollTop);
  }, [editor, start, end, code]);

  const move = (delta: number) => {
    if (matches.length) setAnchor(matches[(current + delta + matches.length) % matches.length]);
  };

  function replace(all: boolean) {
    if (blocked(all ? matches.length : 1)) return;
    // Slicing preserves literal dollar signs in replacements, including $& and $1.
    let cursor = 0;
    const parts = [];
    for (const offset of all ? matches : [start]) {
      parts.push(code.slice(cursor, offset), replacement);
      cursor = offset + query.length;
    }
    const after = parts.join('') + code.slice(cursor);
    if (after === code) return move(1);
    setUndo({ before: code, after });
    setAnchor(all ? 0 : start + replacement.length);
    onChange(after);
  }

  return (
    <section className="find-bar" aria-label="Find and replace" onKeyDown={(event) => {
      if (event.key !== 'Enter' || event.nativeEvent.isComposing || !(event.target instanceof HTMLInputElement)) return;
      event.preventDefault();
      if (event.target.name === 'replace') replace(false);
      else move(event.shiftKey ? -1 : 1);
    }}>
      <div>
        <input autoFocus className="find-query" aria-label="Find in code" placeholder="Find in code"
          onFocus={(event) => event.target.select()} value={query}
          onChange={(event) => { setQuery(event.target.value); setAnchor(0); }} />
        <output>{query ? matches.length ? `${current + 1}/${matches.length}` : 'No match' : ''}</output>
        <button aria-pressed={sensitive} aria-label="Match case" title="Match case" onClick={() => setSensitive(!sensitive)}><CaseSensitive size={18} /></button>
        <button aria-label="Previous match" title="Previous (Shift + Enter)" disabled={!matches.length} onClick={() => move(-1)}><ArrowUp size={16} /></button>
        <button aria-label="Next match" title="Next (Enter)" disabled={!matches.length} onClick={() => move(1)}><ArrowDown size={16} /></button>
        <button aria-label="Close find" title="Close (Esc)" onClick={onClose}><X size={16} /></button>
      </div>
      <div>
        <input name="replace" placeholder="Replace with" aria-label="Replace with" value={replacement} onChange={(event) => setReplacement(event.target.value)} />
        <button onClick={() => replace(false)} disabled={blocked(1)}>Replace</button>
        <button onClick={() => replace(true)} disabled={blocked(matches.length)}>Replace all</button>
        {undo && code === undo.after && <button aria-label="Undo replacement" title="Undo replacement" onClick={() => {
          onChange(undo.before);
          setUndo(null);
        }}><Undo2 size={16} /></button>}
      </div>
      {matches.length > 0 && blocked(matches.length) && <small>Replacement exceeds the snippet size limit.</small>}
      {start != null && createPortal(
        <pre aria-hidden="true" className="match-layer">{code.slice(0, start)}<mark ref={highlight}>{code.slice(start, end)}</mark>{code.slice(end)}</pre>,
        editor.parentElement!,
      )}
    </section>
  );
}

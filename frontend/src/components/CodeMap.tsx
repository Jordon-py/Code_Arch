// One coordinate system for the gutter, current line, scroll viewport and clickable map.
import { memo, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { CornerDownLeft, ScanLine, X } from 'lucide-react';
import type { CodeFinding } from '../utils/codeHealth';
import { revealCode } from '../utils/commandSearch';

interface Props {
  editor: RefObject<HTMLTextAreaElement | null>;
  position: HTMLSpanElement | null;
  code: string;
  findings: CodeFinding[];
  fontSize: string;
}

// Sample at most 144 lines and 96 columns. Draw token runs in five SVG paths.
export const Silhouette = memo(function Silhouette({ lines }: { lines: string[] }) {
  const samples = Math.min(144, lines.length);
  const stride = lines.length / samples;
  const rows = Array.from({ length: samples }, (_, i) => {
    const from = Math.floor(i * stride);
    const to = Math.min(lines.length, Math.floor((i + 1) * stride));
    let sample = lines[from];
    for (let j = from + 1; j < to && sample.length < 96; j++) {
      if (lines[j].length > sample.length) sample = lines[j];
    }
    return sample.slice(0, 96).replaceAll('\t', '  ').slice(0, 96);
  });
  // One outlier should not compress the rest of the profile into a tiny sliver.
  const lengths = rows.map(row => row.length).sort((a, b) => a - b);
  const width = Math.max(20, lengths[Math.ceil(samples * .97) - 1]) + 4;
  const strokes = ['', '', '', '', ''];
  rows.forEach((row, i) => {
    const tokens = /\/\/.*|#.*|"[^"]*"?|'[^']*'?|\w+|[^\w\s]+/g;
    for (const token of row.matchAll(tokens)) {
      const word = token[0];
      const kind = /^(#|\/\/)/.test(word) ? 4 : /^["'\d]/.test(word) ? 2 :
        /^(const|let|var|return|if|def|class|function|import|from|async|await|else|export|for|in|while|try|except)$/.test(word)
          ? 1 : /^\W/.test(word) ? 3 : 0;
      strokes[kind] += `M${token.index + 2} ${i + .5}h${Math.max(.5, word.length - .34)}`;
    }
  });
  return (
    <svg viewBox={`0 0 ${width} ${samples}`} preserveAspectRatio="none" aria-hidden="true">
      {/* Keep a slot per token type so its color stays stable as the code changes. */}
      {strokes.map((d, i) => <path key={i} d={d || undefined} strokeWidth={samples < 20 ? .34 : .54} />)}
    </svg>
  );
});

function Preview({ lines, line }: { lines: string[]; line: number }) {
  const start = Math.max(0, line - 3);
  return (
    <div className="map-excerpt">
      {lines.slice(start, line + 2).map((source, i) =>
        <div key={start + i} data-active={line === start + i + 1}>
          <span>{start + i + 1}</span><code>{source.slice(0, 160) || ' '}</code>
        </div>)}
    </div>
  );
}

// Larger touch targets and a numeric field keep every line reachable even on small screens.
function MapDialog({ lines, start, close, jump }: {
  lines: string[]; start: number; close: () => void; jump: (line: number) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [value, setValue] = useState(String(start));
  const line = Number(value);
  const valid = Number.isInteger(line) && line > 0 && line <= lines.length;
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} className="map-dialog" aria-label="Navigate code" onCancel={close}>
      <form onSubmit={event => {
        event.preventDefault();
        if (valid) {
          ref.current?.close();
          close();
          jump(line);
        }
      }}>
        <header><strong>Code map</strong>
          <button type="button" aria-label="Close code map" onClick={close}><X size={18} /></button>
        </header>
        <div className="map-detail">
          <Preview lines={lines} line={valid ? line : start} />
          <div className="detail-profile">
            <Silhouette lines={lines} />
            <i style={{ top: ((valid ? line : start) - .5) / lines.length * 100 + '%' }} />
          </div>
        </div>
        <input aria-label="Scrub lines" type="range" min={1} max={lines.length} value={valid ? line : start}
          onChange={event => setValue(event.target.value)} />
        <footer>
          <label>Line <input type="number" inputMode="numeric" aria-label="Line number" min={1}
            max={lines.length} value={value} onChange={event => setValue(event.target.value)} /> of {lines.length}</label>
          <button disabled={!valid}>Go to line <CornerDownLeft size={13} /></button>
        </footer>
      </form>
    </dialog>
  );
}

export function CodeMap({ editor, position, code, findings, fontSize }: Props) {
  const lines = useMemo(() => code.split('\n'), [code]);
  const offsets = useMemo(() => {
    const starts = [0];
    for (let i = 1; i < lines.length; i++) starts.push(starts[i - 1] + lines[i - 1].length + 1);
    return starts;
  }, [lines]);
  const [location, setLocation] = useState({ line: 1, column: 1, top: 0, height: 0, step: 23, padding: 21 });
  const [hover, setHover] = useState<number>();
  const [inspect, setInspect] = useState(false);

  useLayoutEffect(() => {
    const node = editor.current;
    if (!node) return;
    const measure = () => {
      const style = getComputedStyle(node);
      const caret = node.selectionDirection === 'backward' ? node.selectionStart : node.selectionEnd;
      // Binary search avoids counting from the start of a long file on every movement.
      let low = 0;
      let high = offsets.length;
      while (high - low > 1) {
        const middle = (low + high) >> 1;
        if (offsets[middle] <= caret) low = middle;
        else high = middle;
      }
      setLocation({
        line: low + 1, column: caret - offsets[low] + 1,
        top: node.scrollTop, height: node.clientHeight,
        step: parseFloat(style.lineHeight), padding: parseFloat(style.paddingTop),
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    const events = ['scroll', 'select', 'selectionchange', 'click', 'keyup', 'focus'];
    events.forEach(name => node.addEventListener(name, measure));
    return () => {
      observer.disconnect();
      events.forEach(name => node.removeEventListener(name, measure));
    };
  }, [editor, offsets, fontSize]);

  const { line, column, step, padding, top, height } = location;
  const count = lines.length;
  const first = Math.max(0, Math.floor((top - padding) / step));
  const visible = Math.ceil(height / step) + 2;
  const viewportTop = Math.max(0, top - padding) / step / count;
  const viewportBottom = Math.min(1, (top + height - padding) / step / count);
  const mapHeight = Math.min(Math.max(20, count * 13), Math.max(32, height - 76));
  const fraction = (n: number) => (n - .5) * 100 / count + '%';
  const jump = (n: number) => {
    setHover(undefined);
    if (editor.current) revealCode(editor.current, { line: n, length: 0 });
  };
  const markers = useMemo(() => {
    const bins = new Map<number, CodeFinding>();
    for (const finding of findings) {
      const bin = Math.floor((finding.line - 1) * 100 / count);
      if (finding.severity === 'warning' || !bins.has(bin)) bins.set(bin, finding);
    }
    return Array.from(bins.values());
  }, [count, findings]);

  return <>
    <div className="line-wash" aria-hidden="true" style={{ top: padding + (line - 1) * step - top, height: step }} />
    <div className="line-gutter" aria-hidden="true">
      {lines.slice(first, first + visible).map((_, i) => (
        <span key={first + i} data-current={first + i + 1 === line}
          style={{ top: padding + (first + i) * step - top, height: step }}>{first + i + 1}</span>
      ))}
    </div>
    {position && createPortal(<>Ln {line} · Col {column}</>, position)}
    {code && <nav className="source-map" aria-label="Code map">
      <button className="map-expand" aria-label="Open code map" title="Open line navigator"
        onClick={() => { setHover(undefined); setInspect(true); }}><ScanLine size={14} /><span>Map</span></button>
      <div className="profile-strip" style={{ height: mapHeight }}
        onPointerLeave={() => setHover(undefined)}>
        <Silhouette lines={lines} />
        {viewportBottom - viewportTop < .999 && <i className="map-window" style={{
          top: viewportTop * 100 + '%', height: (viewportBottom - viewportTop) * 100 + '%',
        }} />}
        <i className="map-caret" style={{ top: fraction(line) }} />
        {markers.map(marker => <i className={'map-flag ' + marker.severity} key={marker.id} style={{ top: fraction(marker.line) }} />)}
        {count <= 16 ? lines.map((_, i) => (
          <button className="map-target" key={i} aria-label={'Jump to line ' + (i + 1)}
            tabIndex={i + 1 === line ? 0 : -1}
            style={{ top: i * 100 / count + '%', height: 100 / count + '%' }}
            onFocus={() => setHover(i + 1)} onBlur={() => setHover(undefined)}
            onPointerEnter={() => setHover(i + 1)} onClick={() => jump(i + 1)}
            onKeyDown={event => {
              if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                event.preventDefault();
                const next = event.key === 'ArrowUp' ? event.currentTarget.previousElementSibling : event.currentTarget.nextElementSibling;
                if (next instanceof HTMLButtonElement) next.focus();
              }
            }} />
        )) : (
          <input className="map-slider" type="range" aria-label="Jump to code line" min={1} max={count} value={hover ?? line}
            onChange={event => setHover(Number(event.target.value))}
            onFocus={() => setHover(line)} onBlur={() => setHover(undefined)}
            onKeyDown={event => {
              if (event.key === 'Enter') jump(hover ?? line);
              if (event.key === 'Escape') editor.current?.focus();
            }}
            onPointerMove={event => {
              const rect = event.currentTarget.getBoundingClientRect();
              const index = Math.floor((event.clientY - rect.top) * count / rect.height);
              setHover(Math.max(1, Math.min(count, index + 1)));
            }}
            onPointerUp={event => {
              const rect = event.currentTarget.getBoundingClientRect();
              jump(Math.max(1, Math.min(count, Math.floor((event.clientY - rect.top) * count / rect.height) + 1)));
            }} />
        )}
        {hover && hover <= count && <aside className="map-preview" aria-hidden="true"
          style={{ top: Math.max(0, Math.min(height - 238, (hover - .5) / count * mapHeight - 62)) }}>
          <Preview lines={lines} line={hover} />
          {findings.find(finding => finding.line === hover)?.message}
        </aside>}
      </div>
    </nav>}
    {inspect && <MapDialog lines={lines} start={line} close={() => setInspect(false)} jump={jump} />}
  </>;
}

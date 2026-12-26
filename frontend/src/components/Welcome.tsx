// The same code map powers this read-only example and real editor navigation.
import { useState } from 'react';
import { ArrowUpRight, FileUp, Layers, ScanLine, SquareCode } from 'lucide-react';
import { Silhouette } from './CodeMap';

const example = [
  'def group_by_tag(snippets):',
  '    groups = {}',
  '    for item in snippets:',
  '        for tag in item.tags:',
  '            if tag not in groups:',
  '                groups[tag] = []',
  '            groups[tag].append(item)',
  '    return groups',
];

function MapExample() {
  const [line, setLine] = useState(5);
  return (
    <div className="map-example" data-language="python">
      <figure className="demo-panel" aria-label="Interactive example of a Python code map">
        <header>
          <SquareCode size={17} /> group_by_tag.py
          <span><ScanLine size={15} /> Code map</span>
        </header>
        <div className="demo-source">
          <div className="demo-trace" style={{ top: (line - 1) / example.length * 100 + '%' }} />
          {example.map((source, index) => (
            <button key={source} className="demo-row" aria-pressed={line === index + 1}
              onFocus={() => setLine(index + 1)} onPointerEnter={() => setLine(index + 1)}
              onClick={() => setLine(index + 1)}>
              <span>{index + 1}</span>
              <code>{source.split(/(\b(?:def|for|in|if|not|return|group_by_tag|append)\b)/).map((part, i) =>
                i % 2 ? <b key={i}>{part}</b> : part)}</code>
            </button>
          ))}
          <div className="detail-profile">
            <Silhouette lines={example} />
            <i style={{ top: (line - .5) / example.length * 100 + '%' }} />
          </div>
        </div>
        <figcaption>
          <label htmlFor="sample-line">Try the map</label>
          <input id="sample-line" type="range" min="1" max={example.length} value={line}
            onChange={event => setLine(Number(event.target.value))} />
          <span>Ln {line}</span>
        </figcaption>
      </figure>
    </div>
  );
}

export function Welcome({ create, restore }: { create: () => void; restore: () => void }) {
  return (
    <section className="welcome-state" aria-labelledby="welcome-title">
      <div className="brand"><Layers size={23} aria-hidden="true" />Code_Archive</div>
      <div className="welcome-copy">
        <h1 id="welcome-title">Start your <span>archive.</span></h1>
        <p>Save code you want to reuse. Find it by title, tag or a line you remember.</p>
        <div className="welcome-actions">
          <button className="primary-action" onClick={create}>Create your first snippet <ArrowUpRight size={17} /></button>
          <button onClick={restore}><FileUp size={16} /> Restore backup</button>
        </div>
        <small>Access is tied to this browser. Back up your code before clearing site data.</small>
      </div>
      <MapExample />
    </section>
  );
}

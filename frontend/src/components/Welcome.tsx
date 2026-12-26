// The sample uses the editor map without creating records or running the example.
import { useState, type CSSProperties, type ReactNode } from 'react';
import { ArrowUpRight, CodeXml, FileUp, LockKeyhole, ScanLine } from 'lucide-react';
import { Silhouette } from './CodeMap';
import { glassReflection } from '../utils/glassReflection';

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
  const progress = (line - 1) / (example.length - 1);
  return (
    <div className="map-example" data-language="python">
      <figure className="demo-panel" aria-label="Interactive example of a Python code map"
        style={{ '--progress': progress * 100 + '%' } as CSSProperties}
        {...glassReflection}>
        <header>
          <CodeXml size={19} /> group_by_tag.py
          <span><ScanLine size={16} /> Code map</span>
        </header>
        <div className="demo-source">
          <div className="demo-trace" style={{ top: (line - 1) / example.length * 100 + '%' }} />
          {example.map((source, index) => (
            <button key={source} className="demo-row" aria-pressed={line === index + 1}
              onFocus={() => setLine(index + 1)} onPointerEnter={event => {
                if (event.pointerType === 'mouse') setLine(index + 1);
              }} onClick={() => setLine(index + 1)}>
              <span>{index + 1}</span>
              <code>{source.split(/(\b(?:def|for|in|if|not|return|group_by_tag|append)\b|\.tags)/).map((part, i) =>
                i % 2 ? <b key={i} data-token={part}>{part}</b> : part)}</code>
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
            aria-valuetext={'Line ' + line + ' of ' + example.length}
            onChange={event => setLine(Number(event.target.value))} />
          <span>Ln {line}</span>
        </figcaption>
      </figure>
    </div>
  );
}

interface Props {
  create: () => void;
  restore: () => void;
  appearance: ReactNode;
}

export function Welcome({ appearance, create, restore }: Props) {
  return (
    <section className="welcome-state" aria-labelledby="welcome-title">
      <header className="welcome-header">
        <div className="brand"><img src="/favicon.svg" width="38" height="38" alt="" />Code_Archive</div>
        {appearance}
      </header>
      <div className="welcome-hero">
        <div className="welcome-copy">
          <h1 id="welcome-title">Your code,<br /><span>within reach.</span></h1>
          <p>Save snippets and find them again by name, tag, or a single line of code.</p>
          <div className="welcome-actions">
            <button className="primary-action" onClick={create}>Create your first snippet <ArrowUpRight size={18} /></button>
            <button onClick={restore}><FileUp size={17} /> Restore backup</button>
          </div>
          <small><LockKeyhole size={14} /><span>Back up first. Clearing site data removes access.</span></small>
        </div>
        <MapExample />
      </div>
    </section>
  );
}

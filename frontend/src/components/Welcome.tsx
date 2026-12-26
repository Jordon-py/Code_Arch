// The first visit offers a new draft or a local backup without inactive editor controls.
import { ArrowUpRight, FileUp, Layers } from 'lucide-react';

// The illustration uses theme tokens and scales with the available workspace.
export function Welcome({ create, restore }: { create: () => void; restore: () => void }) {
  return (
    <section className="welcome-state" aria-labelledby="welcome-title">
      <div className="brand"><Layers size={23} aria-hidden="true" />Code_Archive</div>
      <svg className="archive-art" aria-hidden="true" viewBox="0 0 480 260" fill="none">
        <defs>
          <linearGradient id="edge" x2="1" y2="1">
            <stop stopColor="var(--trim-blue)" />
            <stop offset=".52" stopColor="white" />
            <stop offset="1" stopColor="var(--trim-mint)" />
          </linearGradient>
          <linearGradient id="plate" x2="0.3" y2="1">
            <stop stopColor="var(--trim-blue)" stopOpacity=".72" />
            <stop offset="1" stopColor="var(--trim-mint)" stopOpacity=".18" />
          </linearGradient>
          <path id="sheet" d="M-121 0 Q-132 -6 -121 -12 L-12 -66 Q0 -72 12 -66 L121 -12 Q132 -6 121 0 L12 54 Q0 60 -12 54Z" />
        </defs>
        <g transform="translate(240 112)">
          <g stroke="currentColor" strokeOpacity=".17">
            {[0, 1, 2, 3, 4].map(i => <use key={i} href="#sheet" transform={`translate(0 55) scale(${1.1 + i * .16})`} />)}
            <path strokeDasharray="3 5" d="M-210 -48 210 162M210 -48 -210 162M0 -96V140" />
          </g>
          <g stroke="url(#edge)" strokeWidth="1.5" fill="url(#plate)">
            <use href="#sheet" y="69" opacity=".38" />
            <use href="#sheet" y="36" opacity=".7" />
            <use href="#sheet" />
          </g>
          <g stroke="white" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" transform="translate(0 -7) scale(1 .68)">
            <path d="M-30 -18 -55 0 -30 18 M30 -18 55 0 30 18 M11 -27 -11 27" />
          </g>
          <g fill="var(--trim-mint)">
            <circle cx="-165" cy="74" r="3" /><circle cx="166" cy="-26" r="3" />
            <circle cx="126" cy="97" r="2" /><circle cx="-112" cy="-56" r="2" />
          </g>
        </g>
      </svg>
      <h1 id="welcome-title">Start your archive<span>.</span></h1>
      <p>Save a snippet here and find it later by title, tag or a line of code.</p>
      <div className="welcome-actions">
        <button className="primary-action" onClick={create}>Create your first snippet <ArrowUpRight size={17} /></button>
        <button onClick={restore}><FileUp size={16} /> Restore backup</button>
      </div>
      <small>Access is tied to this browser. Back up your code before clearing site data.</small>
    </section>
  );
}

// The chart and lanes share language groups, so the chart always describes the visible results.
import { languageLabel, languageOf } from '../utils/archiveNavigation';
import { ArrowUpRight, Braces, Code2 } from 'lucide-react';
import type { Snippet } from '../App';

interface ArchiveMapProps {
  snippets: Snippet[];
  languageFilter: string;
  onLanguageChange: (language: string) => void;
  onSelect: (snippet: Snippet) => void;
}

function displayTitle(snippet: Snippet): string {
  if (snippet.title.trim()) return snippet.title;
  return snippet.code.trim() ? 'Untitled snippet' : 'Untitled draft';
}

export function ArchiveMap({ snippets, onSelect, languageFilter, onLanguageChange }: ArchiveMapProps) {
  const groups = snippets.reduce<Map<string, Snippet[]>>((result, snippet) => {
    const language = languageOf(snippet);
    const group = result.get(language);
    if (group) group.push(snippet);
    else result.set(language, [snippet]);
    return result;
  }, new Map());
  const languages = [...groups.keys()].sort((first, second) => first.localeCompare(second));
  // Use 100 SVG path units per circle. Each arc starts where the preceding one ends.
  let offset = 0;
  const arcs = [];
  for (const language of languages) {
    const count = groups.get(language)!.length;
    const share = 100 * count / snippets.length;
    const start = offset;
    offset += share;
    arcs.push({ language, count, share, start });
  }
  const totalLines = snippets.reduce(
    (total, snippet) => total + (snippet.code.trim() ? snippet.code.split(/\r\n|\r|\n/).length : 0),
    0,
  );

  return (
    <section className="archive-map" aria-label="Interactive snippet archive map">
      <header className="atlas-overview">
        <div className="atlas-copy">
          <p className="eyebrow">Archive map</p>
          <h1>Snippet atlas</h1>
          <p>{languages.length} {languages.length === 1 ? 'language' : 'languages'} · {totalLines.toLocaleString()} lines</p>
          <div className="atlas-legend" aria-label="Filter map by language">
            {arcs.map(({ language, count }) => (
              <button key={language} type="button" data-language={language}
                aria-pressed={languageFilter === language}
                onClick={() => onLanguageChange(languageFilter === language ? '' : language)}>
                <i aria-hidden="true" /> {languageLabel(language)} <strong>{count}</strong>
              </button>
            ))}
          </div>
        </div>
        <div className="atlas-ring">
          <svg viewBox="0 0 128 128" aria-hidden="true">
            <circle cx="64" cy="64" r="60" pathLength="120" strokeDasharray=".28 1.72" />
            <circle cx="64" cy="64" r="40" />
            {arcs.map(({ language, share, start }) => (
              <circle key={language} data-language={language} cx="64" cy="64" r="50"
                transform="rotate(-90 64 64)" pathLength="100"
                strokeDasharray={`${share - (arcs.length > 1 ? Math.min(1, share * 0.1) : 0)} 100`}
                strokeDashoffset={-start} />
            ))}
          </svg>
          <span><strong>{snippets.length}</strong> {snippets.length === 1 ? 'snippet' : 'snippets'}</span>
        </div>
      </header>

      {snippets.length === 0 ? (
        <div className="map-empty">No matching snippets. Reset filters to see your full archive.</div>
      ) : (
        <div className="map-lanes">
          {languages.map((language) => (
            <section className="map-lane" data-language={language} key={language} aria-label={`${language} snippets`}>
              <div className="map-lane-heading">
                <span className="map-language-icon"><Braces size={16} /></span>
                <div>
                  <h2>{languageLabel(language)}</h2>
                  <span>{groups.get(language)?.length} {groups.get(language)?.length === 1 ? 'node' : 'nodes'}</span>
                </div>
              </div>
              <div className="map-nodes">
                {groups.get(language)?.map((snippet, index) => {
                  const lineCount = snippet.code.trim()
                    ? snippet.code.split(/\r\n|\r|\n/).length
                    : 0;
                  const tags = snippet.tags?.split(',').map((tag) => tag.trim()).filter(Boolean) ?? [];
                  return (
                    <button
                      type="button"
                      className="map-node"
                      key={snippet.id ?? `${language}-${index}`}
                      onClick={() => onSelect(snippet)}
                      aria-label={`Open ${displayTitle(snippet)}, ${language}, ${lineCount} lines`}
                    >
                      <span className="map-node-marker"><Code2 size={15} /></span>
                      <span className="map-node-copy">
                        <strong>{displayTitle(snippet)}</strong>
                        <span>{lineCount} lines{tags.length ? ` · ${tags.slice(0, 2).join(', ')}` : ''}</span>
                      </span>
                      <ArrowUpRight className="map-node-arrow" size={15} aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </section>
  );
}

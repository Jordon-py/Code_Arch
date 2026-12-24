import { ArrowUpRight, Braces, Code2 } from 'lucide-react';
import type { Snippet } from '../App';

interface ArchiveMapProps {
  snippets: Snippet[];
  onSelect: (snippet: Snippet) => void;
}

function displayTitle(snippet: Snippet): string {
  if (snippet.title.trim()) return snippet.title;
  return snippet.code.trim() ? 'Untitled snippet' : 'Untitled draft';
}

export function ArchiveMap({ snippets, onSelect }: ArchiveMapProps) {
  const groups = snippets.reduce<Map<string, Snippet[]>>((result, snippet) => {
    const language = snippet.language.trim() || 'Other';
    result.set(language, [...(result.get(language) ?? []), snippet]);
    return result;
  }, new Map());
  const languages = [...groups.keys()].sort((first, second) => first.localeCompare(second));
  const totalLines = snippets.reduce(
    (total, snippet) => total + (snippet.code.trim() ? snippet.code.split(/\r\n|\r|\n/).length : 0),
    0,
  );

  return (
    <section className="archive-map" aria-label="Interactive snippet archive map">
      <header className="map-header">
        <div>
          <p className="eyebrow">Your archive, at a glance</p>
          <h1>Snippet atlas</h1>
          <p className="map-intro">Browse your code by language. Choose any node to jump straight into its editor.</p>
        </div>
        <div className="map-stats" aria-label="Archive map summary">
          <span><strong>{snippets.length}</strong> snippets</span>
          <span><strong>{languages.length}</strong> languages</span>
          <span><strong>{totalLines.toLocaleString()}</strong> lines</span>
        </div>
      </header>

      {snippets.length === 0 ? (
        <div className="map-empty">No snippets match this search. Clear the search to see your full archive.</div>
      ) : (
        <div className="map-lanes">
          {languages.map((language) => (
            <section className="map-lane" key={language} aria-label={`${language} snippets`}>
              <div className="map-lane-heading">
                <span className="map-language-icon"><Braces size={16} /></span>
                <div>
                  <h2>{language}</h2>
                  <span>{groups.get(language)?.length ?? 0} nodes</span>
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

import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { Eye, Code } from 'lucide-react';
import { Sidebar } from './components/Sidebar';
import { SnippetEditor } from './components/SnippetEditor';
import { LazySnippetRunner3D } from './components/LazySnippetRunner3D';
import { API_URL } from './api/config';
import { analyzeSnippet } from './api/archiveIntelligence';
import type { ArchiveIntelligenceResult } from './api/archiveIntelligence';

export interface Snippet {
  id?: number;
  title: string;
  code: string;
  language: string;
  description?: string | null;
  tags?: string | null;
}

export type SaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

const isEmptySavedDraft = (snippet: Snippet) =>
  Boolean(snippet.id) && !snippet.title.trim() && !snippet.code.trim();

const getPreferredSnippet = (snippetList: Snippet[]) =>
  snippetList.find((snippet) => !isEmptySavedDraft(snippet) && (snippet.title.trim() || snippet.code.trim())) ??
  snippetList[0] ??
  null;

function App() {
  const [snippets, setSnippets] = useState<Snippet[]>([]);
  const [activeSnippet, setActiveSnippet] = useState<Snippet | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [view3D, setView3D] = useState(false);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [draftSessionKey, setDraftSessionKey] = useState(0);

  const fetchSnippets = useCallback(async () => {
    try {
      const res = await axios.get(`${API_URL}/snippets/`);
      setSnippets(res.data);
      setActiveSnippet((current) => current ?? getPreferredSnippet(res.data));
    } catch (err) {
      console.error('Error fetching snippets', err);
    }
  }, []);

  useEffect(() => {
    let shouldIgnore = false;

    const loadSnippets = async () => {
      try {
        const res = await axios.get(`${API_URL}/snippets/`);
        if (shouldIgnore) return;
        setSnippets(res.data);
        setActiveSnippet((current) => current ?? getPreferredSnippet(res.data));
      } catch (err) {
        console.error('Error fetching snippets', err);
      }
    };

    void loadSnippets();

    return () => {
      shouldIgnore = true;
    };
  }, []);

  const handleNewSnippet = () => {
    const newSnippet: Snippet = { title: '', code: '', language: 'python' };
    setActiveSnippet(newSnippet);
    setDraftSessionKey((current) => current + 1);
    setSaveStatus('dirty');
    setView3D(false);
  };

  const saveSnippet = async (snippet?: Snippet) => {
    const toSave = snippet || activeSnippet;
    if (!toSave) return;
    setSaveStatus('saving');
    try {
      const res = toSave.id
        ? await axios.put(`${API_URL}/snippets/${toSave.id}`, toSave)
        : await axios.post(`${API_URL}/snippets/`, toSave);
      setActiveSnippet(res.data);
      setSnippets((currentSnippets) => {
        const exists = currentSnippets.some((current) => current.id === res.data.id);
        return exists
          ? currentSnippets.map((current) => current.id === res.data.id ? res.data : current)
          : [res.data, ...currentSnippets];
      });
      setSaveStatus('saved');
    } catch (err) {
      console.error('Error saving snippet', err);
      setSaveStatus('error');
    }
  };

  const handleAnalyzeSnippet = async (snippet: Snippet): Promise<ArchiveIntelligenceResult> =>
    analyzeSnippet(snippet);

  const handleSnippetChange = (updatedSnippet: Snippet) => {
    setActiveSnippet(updatedSnippet);
    setSaveStatus('dirty');
    if (updatedSnippet.id) {
      setSnippets((currentSnippets) =>
        currentSnippets.map((snippet) =>
          snippet.id === updatedSnippet.id ? updatedSnippet : snippet,
        ),
      );
    }
  };

  const handleSelectSnippet = (snippet: Snippet) => {
    setActiveSnippet(snippet);
    setSaveStatus('idle');
  };

  const deleteSnippet = async (id?: number) => {
    if (!id) return;
    try {
      await axios.delete(`${API_URL}/snippets/${id}`);
      setActiveSnippet(null);
      setSaveStatus('idle');
      setView3D(false);
      fetchSnippets();
    } catch (err) {
      console.error('Error deleting snippet', err);
    }
  };

  const deleteEmptyDrafts = async (draftIds: number[]) => {
    if (!draftIds.length) return;

    try {
      await Promise.all(draftIds.map((id) => axios.delete(`${API_URL}/snippets/${id}`)));
      const nextSnippets = snippets.filter((snippet) => !snippet.id || !draftIds.includes(snippet.id));
      setSnippets(nextSnippets);
      setActiveSnippet((current) => {
        if (!current?.id || !draftIds.includes(current.id)) return current;
        return getPreferredSnippet(nextSnippets);
      });
      setSaveStatus('idle');
    } catch (err) {
      console.error('Error deleting empty drafts', err);
    }
  };

  return (
    <div className="app-container">
      <Sidebar
        snippets={snippets}
        activeSnippet={activeSnippet}
        onSelect={handleSelectSnippet}
        onNewSnippet={handleNewSnippet}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onDeleteEmptyDrafts={deleteEmptyDrafts}
      />

      <main className="main-content liquid-glass">
        {activeSnippet && (
          <div className="workspace-bar" aria-label="Workspace controls">
            <div className="workspace-context">
              <span>Local archive</span>
              <strong>{snippets.length} snippets</strong>
            </div>
            <button 
              type="button" 
              className="view-toggle-btn" 
              onClick={() => setView3D(!view3D)}
              aria-label={view3D ? 'Switch to Code Editor' : 'Switch to 3D Visualizer'}
            >
              {view3D ? <><Code size={16} /> Code Editor</> : <><Eye size={16} /> 3D Visualizer</>}
            </button>
          </div>
        )}

        {view3D ? (
          <LazySnippetRunner3D snippet={activeSnippet} />
        ) : (
          <SnippetEditor 
            key={activeSnippet?.id ? `snippet-${activeSnippet.id}` : `draft-${draftSessionKey}`}
            snippet={activeSnippet} 
            onChange={handleSnippetChange}
            onSave={saveSnippet} 
            onDelete={deleteSnippet} 
            saveStatus={saveStatus}
            onAnalyze={handleAnalyzeSnippet}
          />
        )}
      </main>
    </div>
  );
}

export default App;

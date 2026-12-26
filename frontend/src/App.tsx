// Coordinate archive navigation, editor recovery and server saves.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Archive, Box, Code, Command, Focus, HardDriveDownload, Palette, PanelLeft } from 'lucide-react';
import { Sidebar } from './components/Sidebar';
import { SnippetEditor } from './components/SnippetEditor';
import { LazySnippetRunner3D } from './components/LazySnippetRunner3D';
import { ArchiveMap } from './components/ArchiveMap';
import { revealCode, type Jump } from './utils/commandSearch';
import { CommandPalette } from './components/CommandPalette';
import { API_URL, archiveClient } from './api/config';
import { analyzeSnippet } from './api/archiveIntelligence';
import type { ArchiveIntelligenceResult } from './api/archiveIntelligence';
import { filterArchive, readNavigation, saveNavigation } from './utils/archiveNavigation';
import { flushEdits, type SaveJob } from './utils/saveQueue';
import { VersionHistory } from './components/VersionHistory';
import { Welcome } from './components/Welcome';
import { BackupDialog } from './components/BackupDialog';
import './archive.css';
import './studio.css';
import './components/commands.css';
import './components/history.css';
import './components/codeMap.css';
import './components/welcome.css';

// A numeric ID from an earlier API can refer to unrelated code on a new host.
const EARLIER_RECOVERY_KEY = 'code-archive.unsaved-snippets.v1';
const RECOVERY_KEY = EARLIER_RECOVERY_KEY + ':' + API_URL;
const LEGACY_RECOVERY_KEY = 'code-archive.unsaved-snippet.v1';
const FOCUS_MODE_KEY = 'code-archive.focus-mode.v1';
const THEME_STORAGE_KEY = 'code-archive.theme.v1';
const themes = ['midnight', 'aurora', 'ember'] as const;
type WorkspaceTheme = (typeof themes)[number];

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

interface RecoveredDraft {
  snippet: Snippet;
  savedAt: number;
}

function isSnippet(value: unknown): value is Snippet {
  return typeof value === 'object' &&
    value !== null &&
    'title' in value && typeof value.title === 'string' &&
    'code' in value && typeof value.code === 'string' &&
    'language' in value && typeof value.language === 'string' &&
    (!('id' in value) || typeof value.id === 'number');
}

function readRecoveredDrafts(key = RECOVERY_KEY): RecoveredDraft[] {
  try {
    const saved = localStorage.getItem(key);
    if (saved) {
      const parsed: unknown = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        return parsed.filter((entry): entry is RecoveredDraft =>
          typeof entry === 'object' &&
          entry !== null &&
          'snippet' in entry &&
          isSnippet(entry.snippet) &&
          'savedAt' in entry &&
          typeof entry.savedAt === 'number',
        );
      }
    }

    // Older unscoped drafts are only offered for review. Never autosave them by ID.
    if (key !== EARLIER_RECOVERY_KEY) return [];
    const legacy = localStorage.getItem(LEGACY_RECOVERY_KEY);
    if (!legacy) return [];
    const parsedLegacy: unknown = JSON.parse(legacy);
    if (!isSnippet(parsedLegacy)) return [];
    return [{ snippet: parsedLegacy, savedAt: 0 }];
  } catch (error) {
    console.error('Unable to recover the local snippet draft', error);
    return [];
  }
}

function recoveryKey(snippet: Snippet): string {
  return snippet.id ? `snippet-${snippet.id}` : 'new-snippet';
}

function readRecoveredSnippet(): Snippet | null {
  return readRecoveredDrafts().sort((first, second) => first.savedAt - second.savedAt).at(-1)?.snippet ?? null;
}

function readRecoveredSnippetById(id: number): Snippet | null {
  return readRecoveredDrafts().find((draft) => draft.snippet.id === id)?.snippet ?? null;
}

function writeRecoveredDraft(snippet: Snippet): void {
  try {
    const drafts = readRecoveredDrafts().filter(
      (draft) => recoveryKey(draft.snippet) !== recoveryKey(snippet),
    );
    drafts.push({ snippet, savedAt: Date.now() });
    localStorage.setItem(RECOVERY_KEY, JSON.stringify(drafts));
  } catch (error) {
    console.error('Unable to preserve the local snippet draft', error);
  }
}

function removeRecoveredDraft(snippet: Snippet): void {
  try {
    const drafts = readRecoveredDrafts().filter((draft) =>
      recoveryKey(draft.snippet) !== recoveryKey(snippet) ||
      JSON.stringify(draft.snippet) !== JSON.stringify(snippet),
    );
    if (drafts.length) localStorage.setItem(RECOVERY_KEY, JSON.stringify(drafts));
    else localStorage.removeItem(RECOVERY_KEY);
  } catch (error) {
    console.error('Unable to clear the recovered snippet draft', error);
  }
}

function removeRecoveredDraftsById(ids: number[]): void {
  const deletedIds = new Set(ids);
  try {
    const drafts = readRecoveredDrafts().filter(
      (draft) => !draft.snippet.id || !deletedIds.has(draft.snippet.id),
    );
    if (drafts.length) localStorage.setItem(RECOVERY_KEY, JSON.stringify(drafts));
    else localStorage.removeItem(RECOVERY_KEY);
  } catch (error) {
    console.error('Unable to clear deleted snippet recovery data', error);
  }
}

function readFocusMode(): boolean {
  try {
    return localStorage.getItem(FOCUS_MODE_KEY) === 'true';
  } catch (error) {
    console.error('Unable to read the saved workspace preference', error);
    return false;
  }
}

function readWorkspaceTheme(): WorkspaceTheme {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return themes.find((theme) => theme === saved) ?? 'midnight';
  } catch (error) {
    console.error('Unable to read the saved color theme', error);
    return 'midnight';
  }
}

function App() {
  const [snippets, setSnippets] = useState<Snippet[]>([]);
  const [recoveredSnippet] = useState(readRecoveredSnippet);
  const [activeSnippet, setActiveSnippet] = useState<Snippet | null>(recoveredSnippet);
  const [searchQuery, setSearchQuery] = useState('');
  const [navigation] = useState(readNavigation);
  const [pins, setPins] = useState(navigation.pins);
  const [language, setLanguage] = useState('');
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const lastOpened = useRef(navigation.last);
  const [workspaceView, setWorkspaceView] = useState<'editor' | 'map' | '3d'>('editor');
  const [saveStatus, setSaveStatus] = useState<SaveStatus>(recoveredSnippet ? 'dirty' : 'idle');
  // A server ID can arrive mid-keystroke. Only navigation should remount the editor.
  const [session, setSession] = useState(0);
  const activeSession = useRef(0);
  const currentKey = useRef('');
  const beginSession = () => {
    currentKey.current = '';
    setSession(++activeSession.current);
  };
  const writers = useRef(new Map<string, SaveJob>());
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saveFailure, setSaveFailure] = useState<SaveJob | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [showBackup, setShowBackup] = useState(false);
  const [browse, setBrowse] = useState(false);
  const [isPaletteOpen, setIsPaletteOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(readFocusMode);
  const [theme, setTheme] = useState<WorkspaceTheme>(readWorkspaceTheme);

  const fetchSnippets = useCallback(async () => {
    setIsLoading(true);
    setLoadError('');
    try {
      const archive: Snippet[] = [];
      // Fetch beyond the API's first page without dropping pins on older snippets.
      for (;;) {
        const { data } = await archiveClient.get<Snippet[]>('/snippets/', {
          params: { offset: archive.length, limit: 500 },
        });
        if (!Array.isArray(data)) throw new Error('Invalid archive response');
        archive.push(...data);
        if (data.length < 500) break;
      }
      const ids = new Set(archive.map((item) => item.id));
      const resumed = archive.find((item) => item.id === lastOpened.current);
      setPins((current) => new Set([...current].filter((id) => ids.has(id))));
      setSnippets(archive);
      // An unsaved recovery always takes priority over a browsing preference.
      setActiveSnippet((current) => current ?? resumed ?? getPreferredSnippet(archive));
    } catch (err) {
      setLoadError(err instanceof Error && err.message === 'Browser storage required'
        ? 'Allow site storage to retain your private archive key.'
        : 'The archive could not be reached. Check the connection and try again.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const request = window.setTimeout(() => void fetchSnippets(), 0);
    return () => window.clearTimeout(request);
  }, [fetchSnippets]);

  const openedId = activeSnippet ? activeSnippet.id : null;
  useEffect(() => {
    currentKey.current = openedId ? 'snippet-' + openedId : 'draft-' + session;
  }, [openedId, session]);
  useEffect(() => {
    if (isLoading || loadError) return;
    // New drafts have no ID yet. Keep the previous location until the first save.
    if (openedId !== undefined) lastOpened.current = openedId;
    saveNavigation(lastOpened.current, pins);
  }, [openedId, isLoading, loadError, pins]);

  const saveSnippet = useCallback(async (snippet: Snippet, key = snippet.id ? recoveryKey(snippet) : 'draft-' + session) => {
    if (writers.current.has(key)) return;
    const job: SaveJob = { key, latest: snippet };
    writers.current.set(key, job);
    const isCurrent = () => key === currentKey.current;
    if (isCurrent()) setSaveStatus('saving');
    try {
      const saved = await flushEdits(job, async (value) => {
        const response = value.id
          ? await archiveClient.put<Snippet>('/snippets/' + value.id, value)
          : await archiveClient.post<Snippet>('/snippets/', value);
        return response.data;
      });
      setSnippets((items) => items.some((item) => item.id === saved.id)
        ? items.map((item) => item.id === saved.id ? saved : item)
        : [saved, ...items]);
      if (isCurrent()) {
        setActiveSnippet(saved);
        setSaveStatus('saved');
      }
      setSaveFailure((failed) => failed?.key === key ? null : failed);
      removeRecoveredDraft(job.latest);
    } catch {
      const latest = job.createdId ? { ...job.latest, id: job.createdId } : job.latest;
      if (job.createdId) {
        removeRecoveredDraft(job.latest);
        writeRecoveredDraft(latest);
        setSnippets((items) => [latest, ...items]);
      }
      const retryKey = latest.id ? recoveryKey(latest) : key;
      setSaveFailure({ key: retryKey, latest });
      if (isCurrent()) {
        setActiveSnippet(latest);
        setSaveStatus('error');
        if (!job.createdId) writeRecoveredDraft(latest);
      }
    } finally {
      writers.current.delete(key);
    }
  }, [session]);

  useEffect(() => {
    if (!activeSnippet || saveStatus !== 'dirty') return;
    writeRecoveredDraft(activeSnippet);
  }, [activeSnippet, saveStatus]);

  useEffect(() => {
    if (isLoading || saveStatus !== 'dirty' || !activeSnippet ||
      (!activeSnippet.title.trim() && !activeSnippet.code.trim())) return;

    const timeout = window.setTimeout(() => {
      void saveSnippet(activeSnippet);
    }, 750);
    return () => window.clearTimeout(timeout);
  }, [activeSnippet, isLoading, saveSnippet, saveStatus]);

  useEffect(() => {
    try {
      localStorage.setItem(FOCUS_MODE_KEY, String(focusMode));
    } catch (error) {
      console.error('Unable to save the workspace preference', error);
    }
  }, [focusMode]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch (error) {
      console.error('Unable to save the selected color theme', error);
    }
  }, [theme]);

  useEffect(() => {
    const handleGlobalShortcut = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('dialog') || event.isComposing) return;
      const isTyping = Boolean(
        target?.closest('input, textarea, select, [contenteditable="true"]'),
      );

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (!isLoading && !loadError) setIsPaletteOpen(true);
      } else if (event.key === '/' && !isTyping && !event.ctrlKey && !event.metaKey &&
        !event.altKey) {
        event.preventDefault();
        // Reveal the library before focusing it, even if the next keystroke arrives this frame.
        flushSync(() => {
          setFocusMode(false);
          setBrowse(true);
        });
        document.querySelector<HTMLInputElement>('.search-bar')?.focus();
      }
    };

    window.addEventListener('keydown', handleGlobalShortcut);
    return () => window.removeEventListener('keydown', handleGlobalShortcut);
  }, [isLoading, loadError]);

  const handleAnalyzeSnippet = async (snippet: Snippet): Promise<ArchiveIntelligenceResult> =>
    analyzeSnippet(snippet);

  const handleNewSnippet = () => {
    setBrowse(false);
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.title-input')?.focus());
    if (saveStatus === 'dirty' && activeSnippet) {
      if (activeSnippet.title.trim() || activeSnippet.code.trim()) {
        void saveSnippet(activeSnippet);
      } else {
        removeRecoveredDraft(activeSnippet);
      }
    }
    beginSession();
    setActiveSnippet({ title: '', code: '', language: 'python' });
    setSaveStatus('dirty');
    setWorkspaceView('editor');
  };

  const handleDuplicateSnippet = (snippet: Snippet) => {
    if (
      saveStatus === 'dirty' &&
      activeSnippet &&
      (activeSnippet.title.trim() || activeSnippet.code.trim())
    ) {
      void saveSnippet(activeSnippet);
    }

    const baseTitle = snippet.title.trim() || `${snippet.language} snippet`;
    const existingTitles = new Set(snippets.map((item) => item.title.trim().toLocaleLowerCase()));
    let copyTitle = `${baseTitle} (copy)`;
    let copyNumber = 2;
    while (existingTitles.has(copyTitle.toLocaleLowerCase())) {
      copyTitle = `${baseTitle} (copy ${copyNumber})`;
      copyNumber += 1;
    }

    beginSession();
    setActiveSnippet({
      title: copyTitle,
      code: snippet.code,
      language: snippet.language,
      description: snippet.description ?? '',
      tags: snippet.tags ?? '',
    });
    setSaveStatus('dirty');
    setWorkspaceView('editor');
  };

  const handleSnippetChange = (updatedSnippet: Snippet) => {
    const key = updatedSnippet.id ? recoveryKey(updatedSnippet) : 'draft-' + session;
    const writer = writers.current.get(key);
    if (writer) writer.latest = updatedSnippet;
    setSaveFailure((failure) => failure?.key === key ? null : failure);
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
    setBrowse(false);
    if (
      saveStatus === 'dirty' &&
      activeSnippet &&
      (activeSnippet.title.trim() || activeSnippet.code.trim())
    ) {
      void saveSnippet(activeSnippet);
    }
    beginSession();
    const recovered = snippet.id ? readRecoveredSnippetById(snippet.id) : null;
    setActiveSnippet(recovered ?? snippet);
    setSaveStatus(recovered ? 'dirty' : 'idle');
    setWorkspaceView('editor');
  };

  const openLocation = (snippet: Snippet, jump?: Jump) => {
    // A jump inside this document preserves the native undo stack and other open tools.
    flushSync(() => {
      setIsPaletteOpen(false);
      setBrowse(false);
      setWorkspaceView('editor');
      if (!activeSnippet || activeSnippet.id !== snippet.id) handleSelectSnippet(snippet);
    });
    const editor = document.querySelector<HTMLTextAreaElement>('.code-input');
    if (!editor) return;
    if (jump) revealCode(editor, jump);
    else editor.focus();
  };

  const deleteSnippet = async (id?: number) => {
    if (!id || writers.current.has('snippet-' + id)) return;
    if (!window.confirm('Delete this snippet and its version history from your cloud archive? This cannot be undone.')) return;
    try {
      await archiveClient.delete(`/snippets/${id}`);
      removeRecoveredDraftsById([id]);
      setSaveFailure((failure) => failure?.latest.id === id ? null : failure);
      beginSession();
      setActiveSnippet(null);
      setSaveStatus('idle');
      setWorkspaceView('editor');
      fetchSnippets();
    } catch {
      console.error('Error deleting snippet');
    }
  };

  const deleteEmptyDrafts = async (draftIds: number[]) => {
    if (!draftIds.length) return;

    try {
      await Promise.all(draftIds.map((id) => archiveClient.delete(`/snippets/${id}`)));
      removeRecoveredDraftsById(draftIds);
      const nextSnippets = snippets.filter((snippet) => !snippet.id || !draftIds.includes(snippet.id));
      setSnippets(nextSnippets);
      setPins((current) => new Set([...current].filter((id) => !draftIds.includes(id))));
      if (activeSnippet?.id && draftIds.includes(activeSnippet.id)) {
        beginSession();
        setActiveSnippet(getPreferredSnippet(nextSnippets));
        setSaveStatus('idle');
      }
    } catch {
      console.error('Error deleting empty drafts');
    }
  };

  const filteredSnippets = useMemo(
    () => filterArchive(snippets, searchQuery, language, pinnedOnly, pins),
    [snippets, searchQuery, language, pinnedOnly, pins],
  );
  const hasFilters = Boolean(searchQuery || language || pinnedOnly);
  const resetFilters = () => {
    setSearchQuery('');
    setLanguage('');
    setPinnedOnly(false);
  };
  const togglePin = (id: number) => setPins((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
  const toggleFocusMode = () => setFocusMode((current) => !current);
  const cycleTheme = () => setTheme((current) => {
    const currentIndex = themes.indexOf(current);
    return themes[(currentIndex + 1) % themes.length];
  });

  return (
    <div className={`app-container${focusMode ? ' focus-mode' : ''}`} data-theme={theme}>
      {!focusMode && (
        <Sidebar
          browse={browse}
          onBrowse={setBrowse}
          snippets={snippets}
          filteredSnippets={filteredSnippets}
          pins={pins}
          onTogglePin={togglePin}
          pinnedOnly={pinnedOnly}
          onPinnedOnlyChange={setPinnedOnly}
          language={language}
          onLanguageChange={setLanguage}
          onReset={hasFilters ? resetFilters : undefined}
          activeSnippet={activeSnippet}
          onSelect={handleSelectSnippet}
          onNewSnippet={handleNewSnippet}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onDeleteEmptyDrafts={deleteEmptyDrafts}
        />
      )}

      <main className="main-content liquid-glass">
        {!isLoading && !loadError && (activeSnippet || focusMode) && (
          <div className="workspace-bar" aria-label="Workspace controls">
            <div className="workspace-context">
              <strong role="status">{filteredSnippets.length} of {snippets.length} snippets</strong>
              {focusMode && hasFilters && (
                <button className="reset-filters" onClick={resetFilters}>Reset filters</button>
              )}
            </div>
            <div className="workspace-actions">
              <div className="view-switch" role="group" aria-label="Workspace views">
                <button
                  type="button"
                  className={`workspace-action${workspaceView === 'editor' ? ' selected' : ''}`}
                  onClick={() => setWorkspaceView('editor')}
                  aria-pressed={workspaceView === 'editor'}
                >
                  <Code size={15} /> Editor
                </button>
                <button
                  type="button"
                  className={`workspace-action${workspaceView === 'map' ? ' selected' : ''}`}
                  onClick={() => setWorkspaceView('map')}
                  aria-pressed={workspaceView === 'map'}
                >
                  <Archive size={15} /> Archive map
                </button>
                <button
                  type="button"
                  className={`workspace-action${workspaceView === '3d' ? ' selected' : ''}`}
                  onClick={() => setWorkspaceView('3d')}
                  aria-pressed={workspaceView === '3d'}
                >
                  <Box size={15} /> 3D view
                </button>
              </div>
              <div className="studio-tools">
                <button className="workspace-action" onClick={() => setIsPaletteOpen(true)}
                  aria-label="Commands" title="Commands (Ctrl or Cmd + K)">
                  <Command size={17} /><kbd>K</kbd>
                </button>
                <button className="workspace-action" onClick={() => setShowBackup(true)}
                  aria-label="Archive backup" title="Back up or restore snippets">
                  <HardDriveDownload size={18} /> Backup
                </button>
                <button className="workspace-action theme-action" onClick={cycleTheme}
                  aria-label={`Change color theme. Current theme: ${theme}`} title={`Color theme: ${theme}`}>
                  <Palette size={17} />
                </button>
                <button className="workspace-action" onClick={toggleFocusMode}
                  aria-label={focusMode ? 'Exit focus' : 'Focus'} title={focusMode ? 'Exit focus' : 'Focus'}>
                  {focusMode ? <PanelLeft size={17} /> : <Focus size={17} />}
                </button>
              </div>
            </div>
          </div>
        )}
        {saveFailure && (
          <div className="save-recovery-alert" role="alert">
            <span>Could not save “{saveFailure.latest.title.trim() || 'Untitled snippet'}”. Retry before closing this tab.</span>
            <button type="button" onClick={() => void saveSnippet(saveFailure.latest, saveFailure.key)}>Retry save</button>
          </div>
        )}

        {isLoading ? (
          <div className="workspace-message" role="status">
            <span className="loading-orbit" aria-hidden="true" />
            <h1>Opening your archive</h1>
            <p>Loading saved snippets…</p>
          </div>
        ) : loadError ? (
          <div className="workspace-message error-state" role="alert">
            <span className="message-symbol">!</span>
            <h1>Your archive is out of reach</h1>
            <p>{loadError}</p>
            <button type="button" className="primary-action" onClick={() => void fetchSnippets()}>
              Try again
            </button>
          </div>
        ) : snippets.length === 0 && !activeSnippet ? (
          <Welcome create={handleNewSnippet} restore={() => setShowBackup(true)} />
        ) : !activeSnippet ? (
          <div className="workspace-message">
            <span className="message-symbol">⌕</span>
            <h1>No matching snippets</h1>
            <p>Search checks titles, code, language, description, and tags.</p>
            <button type="button" className="primary-action" onClick={resetFilters}>
              Reset filters
            </button>
          </div>
        ) : workspaceView === 'map' ? (
          <ArchiveMap snippets={filteredSnippets} onSelect={handleSelectSnippet}
            languageFilter={language} onLanguageChange={setLanguage} />
        ) : workspaceView === '3d' ? (
          <LazySnippetRunner3D snippet={activeSnippet} onJump={line => openLocation(activeSnippet, { line })} />
        ) : (
          <SnippetEditor 
            key={session}
            snippet={activeSnippet} 
            onChange={handleSnippetChange}
            onDuplicate={handleDuplicateSnippet}
            onHistory={() => setShowHistory(true)}
            onSave={saveSnippet} 
            onDelete={deleteSnippet} 
            saveStatus={saveStatus}
            onAnalyze={handleAnalyzeSnippet}
          />
        )}
      </main>
      {showHistory && activeSnippet?.id && (
        <VersionHistory snippet={activeSnippet} status={saveStatus} close={() => setShowHistory(false)}
          openCopy={(snapshot) => {
            setShowHistory(false);
            handleDuplicateSnippet(snapshot);
          }}
          onRestored={(saved) => {
            setShowHistory(false);
            beginSession();
            setSnippets(items => items.map(item => item.id === saved.id ? saved : item));
            setActiveSnippet(saved);
            setSaveStatus('saved');
          }}
        />
      )}
      {showBackup && (
        <BackupDialog
          earlierDrafts={readRecoveredDrafts(EARLIER_RECOVERY_KEY).map(entry => entry.snippet)}
          snippets={activeSnippet && !activeSnippet.id && (activeSnippet.code || activeSnippet.title)
            ? [activeSnippet, ...snippets] : snippets}
          pins={pins}
          onClose={() => setShowBackup(false)}
          onAdded={(saved, pinned) => {
            setSnippets((items) => [saved, ...items]);
            if (pinned && saved.id) togglePin(saved.id);
            setActiveSnippet((current) => current ?? saved);
          }}
        />
      )}
      {isPaletteOpen && (
        <CommandPalette
          snippets={snippets}
          active={activeSnippet}
          focusMode={focusMode}
          onClose={() => setIsPaletteOpen(false)}
          onSelect={openLocation}
          onNewSnippet={() => {
            handleNewSnippet();
            setIsPaletteOpen(false);
          }}
          onShowMap={() => {
            setWorkspaceView('map');
            setIsPaletteOpen(false);
          }}
          onToggleFocus={() => {
            toggleFocusMode();
            setIsPaletteOpen(false);
          }}
        />
      )}
    </div>
  );
}

export default App;

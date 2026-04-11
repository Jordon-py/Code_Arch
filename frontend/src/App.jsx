import { useDeferredValue, useEffect, useState } from "react";
import { motion } from "framer-motion";
import SnippetForm from "./components/SnippetForm/SnippetForm";
import FloatingArchive from "./components/FloatingArchive/FloatingArchive";
import { getSnippets, addSnippet } from "./services/snippetApi";
import styles from "./App.module.css";
import SideBar from "./components/SideBar/SideBar";

export default function App() {
  const [snippets, setSnippets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchValue, setSearchValue] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [activeSection, setActiveSection] = useState("overview");

  const deferredSearchValue = useDeferredValue(searchValue.trim().toLowerCase());

  useEffect(() => {
    async function load() {
      try {
        const data = await getSnippets();
        setSnippets(data.map((snippet) => ({ ...snippet, animating: false })));
        setError(null);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }

    load();
  }, []);

  async function handleSaveSnippet(formData, done) {
    try {
      const created = await addSnippet(formData);
      setError(null);
      setSearchValue("");
      setSelectedCategory("all");

      setSnippets((prev) => [
        ...prev,
        { ...created, animating: true },
      ]);

      setTimeout(() => {
        setSnippets((prev) =>
          prev.map((s) =>
            s._id === created._id
              ? { ...s, animating: false }
              : s
          )
        );
        done?.();
      }, 1200);
    } catch (err) {
      setError(err.message);
      done?.();
    }
  }

  function handleNavigate(sectionId) {
    setActiveSection(sectionId);
    document.getElementById(sectionId)?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }

  const categories = Array.from(
    new Set(
      snippets
        .map((snippet) => snippet.category)
        .filter(Boolean)
    )
  ).sort((left, right) => left.localeCompare(right));

  const visibleSnippets = snippets.filter((snippet) => {
    const matchesCategory =
      selectedCategory === "all" || snippet.category === selectedCategory;

    if (!matchesCategory) {
      return false;
    }

    if (!deferredSearchValue) {
      return true;
    }

    const tagLabels = Array.isArray(snippet.tags)
      ? snippet.tags.map((tag) => (typeof tag === "string" ? tag : tag.label))
      : [];

    const searchableText = [
      snippet.title,
      snippet.description,
      snippet.category,
      snippet.subcategory,
      snippet.code,
      ...tagLabels,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    return searchableText.includes(deferredSearchValue);
  });

  const resultsLabel =
    selectedCategory !== "all" || deferredSearchValue
      ? `${visibleSnippets.length} of ${snippets.length} visible`
      : `${snippets.length} snippets indexed`;

  const archiveStatus = error ? "API unavailable" : loading ? "Syncing" : "Ready";

  return (
    <div className={styles.appWrapper}>
      <SideBar
        activeSection={activeSection}
        snippetCount={snippets.length}
        categoryCount={categories.length}
        statusLabel={archiveStatus}
        onNavigate={handleNavigate}
      />

      <div className={styles.content}>
        <main className={styles.main}>
          <motion.section
            id="overview"
            className={styles.hero}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, ease: "easeOut" }}
          >
            <div className={styles.heroCopy}>
              <span className={styles.eyebrow}>Developer snippet library</span>
              <h1>Capture reusable code without burying the details that matter.</h1>
              <p>
                Keep titles, context, taxonomy, and source code in one focused
                workspace so the archive stays usable when you need an answer
                fast.
              </p>
              <div className={styles.heroActions}>
                <button
                  type="button"
                  className={styles.primaryAction}
                  onClick={() => handleNavigate("compose")}
                >
                  Add a snippet
                </button>
                <button
                  type="button"
                  className={styles.secondaryAction}
                  onClick={() => handleNavigate("archive")}
                >
                  Browse archive
                </button>
              </div>
            </div>

            <dl className={styles.statGrid} aria-label="Workspace summary">
              <div className={styles.statCard}>
                <dt>Indexed</dt>
                <dd>{snippets.length}</dd>
                <span>Stored in the current archive.</span>
              </div>
              <div className={styles.statCard}>
                <dt>Categories</dt>
                <dd>{categories.length}</dd>
                <span>Used to keep retrieval clean.</span>
              </div>
              <div className={styles.statCard}>
                <dt>Status</dt>
                <dd>{archiveStatus}</dd>
                <span>{resultsLabel}</span>
              </div>
            </dl>
          </motion.section>

          <motion.section
            id="compose"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.08, duration: 0.55 }}
            className={styles.formShell}
          >
            <SnippetForm onSave={handleSaveSnippet} />
          </motion.section>

          <motion.section
            id="archive"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.16, duration: 0.55 }}
            className={styles.archiveShell}
          >
            <FloatingArchive
              snippets={visibleSnippets}
              totalSnippets={snippets.length}
              loading={loading}
              error={error}
              searchValue={searchValue}
              selectedCategory={selectedCategory}
              categories={categories}
              onSearchChange={setSearchValue}
              onCategoryChange={setSelectedCategory}
              onClearFilters={() => {
                setSearchValue("");
                setSelectedCategory("all");
              }}
              onOpenComposer={() => handleNavigate("compose")}
            />
          </motion.section>
        </main>
      </div>
    </div>
  );
}

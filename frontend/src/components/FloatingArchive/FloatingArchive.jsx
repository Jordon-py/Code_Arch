import SnippetCard from "../SnippetCard/SnippetCard.jsx";
import { motion } from "framer-motion";
import styles from "./FloatingArchive.module.css";

const gridVariants = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.08,
      delayChildren: 0.05,
    },
  },
};

const itemVariants = {
  hidden: {
    opacity: 0,
    y: 20,
    scale: 0.98,
    filter: "blur(6px)",
  },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    filter: "blur(0px)",
    transition: {
      type: "spring",
      stiffness: 190,
      damping: 19,
      mass: 0.4,
    },
  },
};

export default function FloatingArchive({
  snippets = [],
  totalSnippets = 0,
  loading,
  error,
  searchValue,
  selectedCategory,
  categories = [],
  onSearchChange,
  onCategoryChange,
  onClearFilters,
  onOpenComposer,
}) {
  const hasActiveFilters = searchValue.trim() || selectedCategory !== "all";
  const emptyStateLabel = error
    ? "The archive could not load from the API."
    : hasActiveFilters
      ? "No snippets match the current filters."
      : "Your archive is empty.";

  return (
    <section className={styles.archive} aria-labelledby="archive-title">
      <div className={styles.header}>
        <div>
          <span className={styles.eyebrow}>Archive explorer</span>
          <h2 id="archive-title">Scan, filter, and reuse without losing context.</h2>
          <p>
            Search across titles, descriptions, code, and tags, then copy what
            you need in one step.
          </p>
        </div>
        <div className={styles.resultPill}>
          <strong>{snippets.length}</strong>
          <span>
            {hasActiveFilters ? `visible of ${totalSnippets}` : "indexed"}
          </span>
        </div>
      </div>

      <div className={styles.toolbar}>
        <label className={styles.searchField}>
          <span>Search</span>
          <input
            type="search"
            value={searchValue}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Search title, description, code, or tag"
          />
        </label>

        <label className={styles.filterField}>
          <span>Category</span>
          <select
            value={selectedCategory}
            onChange={(event) => onCategoryChange(event.target.value)}
          >
            <option value="all">All categories</option>
            {categories.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error && (
        <div className={styles.notice} role="status">
          Archive sync is unavailable right now. You can still work on the
          composer, but live snippets will not load until the API connection is
          restored.
        </div>
      )}

      {loading ? (
        <div className={styles.stateCard}>Loading snippets from the archive…</div>
      ) : null}

      {!loading && snippets.length === 0 ? (
        <div className={styles.stateCard}>
          <strong>{emptyStateLabel}</strong>
          <p>
            {hasActiveFilters
              ? "Try a broader search or reset the current filters."
              : "Start by saving a snippet with a strong title, clear description, and focused tags."}
          </p>
          <div className={styles.stateActions}>
            {hasActiveFilters ? (
              <button type="button" onClick={onClearFilters}>
                Reset filters
              </button>
            ) : null}
            <button type="button" onClick={onOpenComposer}>
              Open composer
            </button>
          </div>
        </div>
      ) : null}

      <motion.div
        className={styles.grid}
        layout
        variants={gridVariants}
        initial="hidden"
        animate="visible"
      >
        {snippets.map((snippet, i) => (
          <motion.div
            key={snippet._id || i}
            layout
            variants={itemVariants}
            className={styles.item}
          >
            <SnippetCard snippet={snippet} index={i} />
          </motion.div>
        ))}
      </motion.div>
    </section>
  );
}

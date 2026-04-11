import { useState } from "react";
import { motion } from "framer-motion";
import styles from "./SnippetCard.module.css";

export default function SnippetCard({ snippet }) {
  const [copied, setCopied] = useState(false);

  const title = snippet.title || snippet.name || "Untitled Snippet";
  const tags = Array.isArray(snippet.tags) ? snippet.tags : [];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(snippet.code || "");
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <motion.article
      whileHover={{ y: -4 }}
      whileTap={{ scale: 0.995 }}
      transition={{ type: "spring", stiffness: 260, damping: 24 }}
      className={styles.card}
      tabIndex={0}
    >
      <div className={styles.topRow}>
        <div className={styles.metaGroup}>
          {snippet.category && <span className={styles.meta}>{snippet.category}</span>}
          {snippet.subcategory && (
            <span className={styles.metaSubtle}>{snippet.subcategory}</span>
          )}
        </div>
        <button
          type="button"
          className={styles.copyButton}
          onClick={handleCopy}
          aria-label={`Copy ${title}`}
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>

      <header className={styles.header}>
        <h3 className={styles.title}>{title}</h3>
      </header>

      {snippet.description && (
        <p className={styles.description}>{snippet.description}</p>
      )}

      <pre className={styles.code}>
        <code>{snippet.code}</code>
      </pre>

      {tags.length > 0 && (
        <ul className={styles.tags} aria-label="Snippet tags">
          {tags.slice(0, 4).map((tag, index) => {
            const label = typeof tag === "string" ? tag : tag.label;
            return (
              <li key={`${label}-${index}`} className={styles.tag}>
                {label}
              </li>
            );
          })}
        </ul>
      )}
    </motion.article>
  );
}

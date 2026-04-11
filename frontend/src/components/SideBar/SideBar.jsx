import React from "react";
import styles from "./SideBar.module.css";
import { FaArchive, FaCompass, FaPlusSquare } from "react-icons/fa";
import { motion } from "framer-motion";

const menu = [
  { id: "overview", label: "Overview", detail: "Workspace", icon: <FaCompass /> },
  { id: "compose", label: "Compose", detail: "New snippet", icon: <FaPlusSquare /> },
  { id: "archive", label: "Archive", detail: "Search library", icon: <FaArchive /> },
];

export default function SideBar({
  activeSection,
  snippetCount,
  categoryCount,
  statusLabel,
  onNavigate,
}) {
  return (
    <nav className={styles.sidebar} aria-label="Main sidebar navigation">
      <div className={styles.brandBlock}>
        <span className={styles.brandEyebrow}>Code Archive</span>
        <p>Keep your most reusable code easy to reach and easy to trust.</p>
      </div>

      <ul className={styles.menu}>
        {menu.map((item) => (
          <li key={item.id}>
            <motion.button
              type="button"
              className={`${styles.menuButton} ${
                activeSection === item.id ? styles.active : ""
              }`}
              onClick={() => onNavigate(item.id)}
              whileHover={{ x: 3 }}
              whileTap={{ scale: 0.99 }}
              transition={{ type: "spring", stiffness: 320, damping: 24 }}
              aria-current={activeSection === item.id ? "page" : undefined}
            >
              <span className={styles.iconWrap}>{item.icon}</span>
              <span className={styles.linkText}>
                <strong>{item.label}</strong>
                <small>{item.detail}</small>
              </span>
            </motion.button>
          </li>
        ))}
      </ul>

      <div className={styles.metaPanel}>
        <div>
          <span>Snippets</span>
          <strong>{snippetCount}</strong>
        </div>
        <div>
          <span>Categories</span>
          <strong>{categoryCount}</strong>
        </div>
        <div>
          <span>Status</span>
          <strong>{statusLabel}</strong>
        </div>
      </div>
    </nav>
  );
}

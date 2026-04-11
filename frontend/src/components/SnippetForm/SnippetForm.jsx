/**
 * Enhanced SnippetForm.jsx
 * What: Form for adding/editing code snippets.
 * Why: Central to snippet creation in SPA.
 * How: Handles validation, triggers floating archive animation, and supports MongoDB-ready data.
 */

import React, { useState } from "react";
import {
  CATEGORY_OPTIONS,
  SUBCATEGORY_OPTIONS,
  TAG_SUGGESTIONS,
} from "../../constants/snippetOptions.js";
import normalizeTags from "../../utils/normalizeTags.js";
import styles from "./SnippetForm.module.css";

export default function SnippetForm({ onSave }) {
  const [fields, setFields] = useState({
    title: "",
    description: "",
    category: "",
    subcategory: "",
    tags: [],
    code: "",
  });
  const [errors, setErrors] = useState({});
  const [tagInput, setTagInput] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const validate = (fields) => {
    const errors = {};
    if (!fields.title.trim()) errors.title = "Title is required.";
    if (!fields.description.trim())
      errors.description = "Description is required.";
    if (!fields.category) errors.category = "Category is required.";
    if (!fields.subcategory) errors.subcategory = "Subcategory is required.";
    if (!fields.code.trim()) errors.code = "Code is required.";
    return errors;
  };

  function handleChange(e) {
    const { name, value } = e.target;
    setFields((prev) => {
      const updatedFields = { ...prev, [name]: value };
      if (name === "category") updatedFields.subcategory = "";
      return updatedFields;
    });
  }

  function handleAddTag(e) {
    e.preventDefault();
    const tag = tagInput.trim();
    if (
      tag &&
      !fields.tags.some((t) => (typeof t === "string" ? t : t.label) === tag)
    ) {
      setFields((prev) => ({
        ...prev,
        tags: [...prev.tags, { label: tag, color: "#facc15" }],
      }));
    }
    setTagInput("");
  }

  function handleRemoveTag(tag) {
    setFields((prev) => ({
      ...prev,
      tags: prev.tags.filter(
        (t) =>
          (typeof t === "string" ? t : t.label) !==
          (typeof tag === "string" ? tag : tag.label)
      ),
    }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    const validationErrors = validate(fields);
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) {
      setSubmitting(false);
      return;
    }
    const normalizedFields = {
      ...fields,
      tags: normalizeTags(fields.tags),
    };

    onSave &&
      onSave(normalizedFields, () => {
        setFields({
          title: "",
          description: "",
          category: "",
          subcategory: "",
          tags: [],
          code: "",
        });
        setSubmitting(false);
      });
    setSubmitting(false);
  }

  return (
    <form
      className={styles.form}
      onSubmit={handleSubmit}
      autoComplete="off"
      aria-label="Add new code snippet"
      style={{
        opacity: submitting ? 0.7 : 1,
        pointerEvents: submitting ? "none" : "auto",
      }}
    >
      <div className={styles.formHeader}>
        <div>
          <span className={styles.formEyebrow}>Snippet composer</span>
          <h2>Capture the snippet with enough context to find it later.</h2>
        </div>
        <p>
          Titles should be short, descriptions should explain intent, and tags
          should only add retrieval value.
        </p>
      </div>

      <div className={styles.fieldGroup}>
        <div className={styles.fieldHead}>
          <label htmlFor="title">
            Title<span className={styles.required}>*</span>
          </label>
          <span className={styles.helperText}>{fields.title.length}/100</span>
        </div>
        <input
          type="text"
          id="title"
          name="title"
          value={fields.title}
          onChange={handleChange}
          className={errors.title ? styles.error : ""}
          maxLength={100}
          autoFocus
          placeholder="Example: Debounced search input"
          required
        />
        <span className={styles.fieldHint}>
          Use a name you would naturally search for later.
        </span>
        {errors.title && (
          <span className={styles.errorMsg}>{errors.title}</span>
        )}
      </div>

      <div className={styles.fieldGroup}>
        <div className={styles.fieldHead}>
          <label htmlFor="description">
            Description<span className={styles.required}>*</span>
          </label>
          <span className={styles.helperText}>
            {fields.description.length}/300
          </span>
        </div>
        <textarea
          id="description"
          name="description"
          value={fields.description}
          onChange={handleChange}
          rows={3}
          maxLength={300}
          className={errors.description ? styles.error : ""}
          placeholder="What problem does this snippet solve, and when do you reuse it?"
          required
        />
        <span className={styles.fieldHint}>
          Focus on intent, tradeoffs, or the situation where this code helps.
        </span>
        {errors.description && (
          <span className={styles.errorMsg}>{errors.description}</span>
        )}
      </div>

      <div className={styles.metaGrid}>
        <div className={styles.fieldGroup}>
          <div className={styles.fieldHead}>
            <label htmlFor="category">
              Category<span className={styles.required}>*</span>
            </label>
          </div>
          <select
            id="category"
            name="category"
            value={fields.category}
            onChange={handleChange}
            required
          >
            <option value="">Select a category</option>
            {CATEGORY_OPTIONS.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
          <span className={styles.fieldHint}>
            High-level grouping keeps the archive readable.
          </span>
          {errors.category && (
            <span className={styles.errorMsg}>{errors.category}</span>
          )}
        </div>

        <div className={styles.fieldGroup}>
          <div className={styles.fieldHead}>
            <label htmlFor="subcategory">
              Subcategory<span className={styles.required}>*</span>
            </label>
          </div>
          <select
            id="subcategory"
            name="subcategory"
            value={fields.subcategory}
            onChange={handleChange}
            required
            disabled={!fields.category}
          >
            <option value="">Select subcategory</option>
            {fields.category &&
              SUBCATEGORY_OPTIONS[fields.category].map((sub) => (
                <option key={sub} value={sub}>
                  {sub}
                </option>
              ))}
          </select>
          <span className={styles.fieldHint}>
            Add the narrower pattern you would scan for in a long list.
          </span>
          {errors.subcategory && (
            <span className={styles.errorMsg}>{errors.subcategory}</span>
          )}
        </div>

        <div className={styles.fieldGroup}>
          <div className={styles.fieldHead}>
            <label htmlFor="tags">Tags</label>
          </div>
          <div className={styles.tagsInput}>
            {fields.tags.map((tag) => (
              <span
                key={typeof tag === "string" ? tag : tag.label}
                className={styles.tag}
                style={{
                  background:
                    typeof tag === "object" && tag.color
                      ? tag.color
                      : "#facc15",
                }}
              >
                {typeof tag === "string" ? tag : tag.label}
                <button
                  type="button"
                  aria-label={`Remove tag ${
                    typeof tag === "string" ? tag : tag.label
                  }`}
                  className={styles.removeTag}
                  onClick={() => handleRemoveTag(tag)}
                >
                  ×
                </button>
              </span>
            ))}
            <input
              type="text"
              id="tags"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => (e.key === "Enter" ? handleAddTag(e) : null)}
              placeholder="Add tag and press Enter"
              list="tag-suggestions"
            />
            <datalist id="tag-suggestions">
              {TAG_SUGGESTIONS.filter(
                (t) =>
                  !fields.tags.some(
                    (tag) => (typeof tag === "string" ? tag : tag.label) === t
                  )
              ).map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </div>
          <span className={styles.fieldHint}>
            Keep tags sparse and specific. Good tags improve retrieval; too many
            create noise.
          </span>
        </div>
      </div>

      <div className={styles.fieldGroup}>
        <div className={styles.fieldHead}>
          <label htmlFor="code">
            Code<span className={styles.required}>*</span>
          </label>
        </div>
        <textarea
          id="code"
          name="code"
          value={fields.code}
          onChange={handleChange}
          rows={7}
          className={`${styles.codeEditor} ${errors.code ? styles.error : ""}`.trim()}
          required
          spellCheck={false}
          style={{ fontFamily: "'Fira Mono', 'Consolas', monospace" }}
          placeholder="Paste the reusable snippet here."
        />
        <span className={styles.fieldHint}>
          Paste only the part you want to reuse. Smaller snippets stay easier to
          scan and copy.
        </span>
        {errors.code && <span className={styles.errorMsg}>{errors.code}</span>}
      </div>

      <div className={styles.actionRow}>
        <p className={styles.submitHint}>
          Required fields are marked. Saving adds the snippet to the archive and
          preserves its structure for filtering later.
        </p>
        <button
          className={styles.submitBtn}
          type="submit"
          disabled={submitting}
          aria-busy={submitting}
        >
          {submitting ? "Saving..." : "Save snippet"}
        </button>
      </div>
    </form>
  );
}

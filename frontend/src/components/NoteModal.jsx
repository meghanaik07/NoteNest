import React, { useEffect } from "react";
import { renderSafeMarkdown } from "../utils/markdown";
import { CheckIcon, CloseIcon } from "./Icons";

export const NOTE_COLOURS = [
  { hex: "#fff3b0", label: "Warm Butter" },
  { hex: "#d9f0e5", label: "Soft Sage" },
  { hex: "#dce9ff", label: "Sky Mist" },
  { hex: "#f9dce7", label: "Blush Rose" },
  { hex: "#eadfff", label: "Soft Lavender" },
  { hex: "#ffffff", label: "Crisp Paper" }
];

/**
 * Add / Edit Note modal with Markdown Edit/Preview switch, colour picker,
 * tags preview, and validation feedback.
 */
export default function NoteModal({
  open,
  editingNote,
  form,
  setForm,
  preview,
  setPreview,
  formError,
  saving,
  onClose,
  onSubmit
}) {
  useEffect(() => {
    if (!open) return undefined;
    function onKeyDown(e) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const parsedTags = form.tagsText
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="note-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form className="note-modal" onSubmit={onSubmit} noValidate>
        <div className="modal-heading">
          <div>
            <p className="eyebrow">
              {editingNote ? "MAKE IT JUST RIGHT" : "CAPTURE A THOUGHT"}
            </p>
            <h2 id="note-modal-title">
              {editingNote ? "Edit your note" : "Create a new note"}
            </h2>
          </div>
          <button
            type="button"
            className="close-button"
            aria-label="Close modal"
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </div>

        <label className="field-label">
          <span>
            Title <em className="required-mark">*</em>
          </span>
          <input
            autoFocus
            maxLength={200}
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="Give your note a clear title"
          />
        </label>

        <div>
          <div className="editor-label">
            <label htmlFor="note-content" className="field-title-inline">
              Content <small className="markdown-hint">Supports # heading, - list, **bold**</small>
            </label>
            <div className="mode-switch" role="tablist" aria-label="Editor mode">
              <button
                type="button"
                role="tab"
                aria-selected={!preview}
                className={!preview ? "selected" : ""}
                onClick={() => setPreview(false)}
              >
                Edit
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={preview}
                className={preview ? "selected" : ""}
                onClick={() => setPreview(true)}
              >
                Preview
              </button>
            </div>
          </div>

          {preview ? (
            <div className="markdown-preview">
              {form.content.trim() ? (
                <div
                  dangerouslySetInnerHTML={{
                    __html: renderSafeMarkdown(form.content)
                  }}
                />
              ) : (
                <p className="preview-placeholder">
                  Nothing to preview yet. Switch to Edit and type Markdown like{" "}
                  <code># Groceries</code> or <code>- milk</code>.
                </p>
              )}
            </div>
          ) : (
            <textarea
              id="note-content"
              rows="7"
              value={form.content}
              onChange={(e) => setForm({ ...form, content: e.target.value })}
              placeholder={"# Groceries\n\n- milk\n- bread\n\n**Remember:** Buy fresh fruit!"}
            />
          )}
        </div>

        <label className="field-label">
          <span>Tags (comma separated)</span>
          <input
            value={form.tagsText}
            onChange={(e) => setForm({ ...form, tagsText: e.target.value })}
            placeholder="college, ideas, groceries"
          />
          {parsedTags.length > 0 && (
            <div className="modal-tag-preview">
              {parsedTags.map((tag, index) => (
                <span key={`${tag}-${index}`}>#{tag}</span>
              ))}
            </div>
          )}
        </label>

        <div className="form-row">
          <div>
            <span className="field-title">Card colour</span>
            <div className="colour-options">
              {NOTE_COLOURS.map((colour) => {
                const chosen = form.colour.toLowerCase() === colour.hex;
                return (
                  <button
                    type="button"
                    key={colour.hex}
                    title={colour.label}
                    aria-label={`Choose ${colour.label} colour`}
                    className={`colour-dot ${chosen ? "chosen" : ""}`}
                    style={{ backgroundColor: colour.hex }}
                    onClick={() => setForm({ ...form, colour: colour.hex })}
                  >
                    {chosen && <CheckIcon />}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="pin-check">
            <input
              type="checkbox"
              checked={form.pinned}
              onChange={(e) => setForm({ ...form, pinned: e.target.checked })}
            />
            <span>Pin to top</span>
          </label>
        </div>

        {formError && (
          <div className="form-error" role="alert">
            {formError}
          </div>
        )}

        <div className="modal-actions">
          <button
            type="button"
            className="cancel-button"
            disabled={saving}
            onClick={onClose}
          >
            Cancel
          </button>
          <button className="primary-button" type="submit" disabled={saving}>
            {saving
              ? "Saving…"
              : editingNote
              ? "Save changes"
              : "Save note"}
          </button>
        </div>
      </form>
    </div>
  );
}

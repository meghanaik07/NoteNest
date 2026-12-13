import React from "react";
import { renderSafeMarkdown } from "../utils/markdown";
import { DownloadIcon, EditIcon, PinIcon, TrashIcon } from "./Icons";

/**
 * Displays a single note card with safe Markdown rendering, pin toggle,
 * clickable tag chips, and PDF/Edit/Delete actions.
 */
export default function NoteCard({
  note,
  activeTag,
  onSelectTag,
  onTogglePin,
  onEdit,
  onRequestDelete,
  onExportPDF
}) {
  const formattedDate = new Date(note.createdAt).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric"
  });

  return (
    <article
      className={`note-card ${note.pinned ? "is-pinned" : ""}`}
      style={{ backgroundColor: note.colour || "#fff3b0" }}
    >
      <div className="note-top">
        <div className="note-meta">
          <span className="note-date">{formattedDate}</span>
          {note.pinned && <span className="pinned-badge">Pinned</span>}
        </div>
        <button
          type="button"
          className={`pin ${note.pinned ? "pinned" : ""}`}
          title={note.pinned ? "Unpin note" : "Pin note to top"}
          aria-label={note.pinned ? `Unpin ${note.title}` : `Pin ${note.title} to top`}
          onClick={() => onTogglePin(note)}
        >
          <PinIcon filled={note.pinned} />
        </button>
      </div>

      <h3 className="note-title">{note.title}</h3>

      {note.content && note.content.trim() ? (
        <div
          className="note-content"
          dangerouslySetInnerHTML={{ __html: renderSafeMarkdown(note.content) }}
        />
      ) : (
        <p className="note-empty-body">No content yet.</p>
      )}

      <div className="note-bottom">
        <div className="note-tags">
          {(note.tags || []).map((tag) => (
            <button
              type="button"
              key={tag}
              className={`note-tag-chip ${activeTag === tag ? "active" : ""}`}
              title={
                activeTag === tag
                  ? `Clear #${tag} filter`
                  : `Filter notes by #${tag}`
              }
              onClick={() => onSelectTag(activeTag === tag ? "All" : tag)}
            >
              #{tag}
            </button>
          ))}
        </div>

        <div className="note-actions">
          <button
            type="button"
            className="action-btn"
            title="Export this note as PDF"
            aria-label={`Export ${note.title} as PDF`}
            onClick={() => onExportPDF(note)}
          >
            <DownloadIcon />
            <span>PDF</span>
          </button>
          <button
            type="button"
            className="action-btn"
            title="Edit note"
            aria-label={`Edit ${note.title}`}
            onClick={() => onEdit(note)}
          >
            <EditIcon />
            <span>Edit</span>
          </button>
          <button
            type="button"
            className="action-btn danger"
            title="Delete note"
            aria-label={`Delete ${note.title}`}
            onClick={() => onRequestDelete(note)}
          >
            <TrashIcon />
            <span>Delete</span>
          </button>
        </div>
      </div>
    </article>
  );
}

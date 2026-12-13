import React, { useEffect } from "react";
import { CloseIcon } from "./Icons";

/**
 * Accessible confirmation modal for deleting a note safely.
 */
export default function ConfirmModal({
  note,
  deleting,
  onCancel,
  onConfirm
}) {
  useEffect(() => {
    if (!note) return undefined;
    function onKeyDown(e) {
      if (e.key === "Escape" && !deleting) onCancel();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [note, deleting, onCancel]);

  if (!note) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !deleting) onCancel();
      }}
    >
      <div className="confirm-modal">
        <div className="modal-heading">
          <div>
            <p className="eyebrow">CONFIRM DELETE</p>
            <h2 id="confirm-modal-title">Delete this note?</h2>
          </div>
          <button
            type="button"
            className="close-button"
            aria-label="Close confirmation dialog"
            disabled={deleting}
            onClick={onCancel}
          >
            <CloseIcon />
          </button>
        </div>

        <p className="confirm-message">
          Are you sure you want to permanently delete{" "}
          <strong>"{note.title}"</strong>? This action will sync across all open
          tabs and cannot be undone.
        </p>

        <div className="modal-actions">
          <button
            type="button"
            className="cancel-button"
            disabled={deleting}
            onClick={onCancel}
          >
            Keep note
          </button>
          <button
            type="button"
            className="danger-button"
            disabled={deleting}
            onClick={() => onConfirm(note)}
          >
            {deleting ? "Deleting…" : "Delete note"}
          </button>
        </div>
      </div>
    </div>
  );
}

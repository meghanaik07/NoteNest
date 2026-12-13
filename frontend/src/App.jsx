import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ConfirmModal from "./components/ConfirmModal";
import { CloseIcon, DownloadIcon, PlusIcon, SearchIcon } from "./components/Icons";
import NoteCard from "./components/NoteCard";
import NoteModal, { NOTE_COLOURS } from "./components/NoteModal";
import { exportAllNotesAsMarkdown, exportNoteAsPDF } from "./utils/exportNotes";

const API = (import.meta.env.VITE_API_URL || "http://localhost:5000").replace(
  /\/+$/,
  ""
);

const INITIAL_FORM = {
  title: "",
  content: "",
  tagsText: "",
  colour: NOTE_COLOURS[0].hex,
  pinned: false
};

function sortNotesList(list) {
  return [...list].sort(
    (a, b) =>
      Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) ||
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export default function App() {
  const [notes, setNotes] = useState([]);
  const [query, setQuery] = useState("");
  const [activeTag, setActiveTag] = useState("All");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingNote, setEditingNote] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);
  const [preview, setPreview] = useState(false);
  const [formError, setFormError] = useState("");
  const [bannerError, setBannerError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [noteToDelete, setNoteToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [syncStatus, setSyncStatus] = useState("connecting");
  const [toasts, setToasts] = useState([]);

  const toastIdRef = useRef(1);
  const hadSyncDisconnectRef = useRef(false);

  const showToast = useCallback((type, message) => {
    const id = toastIdRef.current++;
    setToasts((prev) => [...prev, { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3500);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const loadNotes = useCallback(async () => {
    try {
      const response = await fetch(`${API}/notes`);
      if (!response.ok) {
        throw new Error("Could not load notes. Please verify the backend server is running.");
      }
      const data = await response.json();
      setNotes(sortNotesList(Array.isArray(data) ? data : []));
      setBannerError("");
    } catch (err) {
      setBannerError(err.message || "Unable to connect to the NoteNest backend.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadNotes();

    const events = new EventSource(`${API}/events`);

    events.addEventListener("connected", () => {
      setSyncStatus("connected");
      if (hadSyncDisconnectRef.current) {
        hadSyncDisconnectRef.current = false;
        loadNotes();
      }
    });

    events.onopen = () => {
      setSyncStatus("connected");
    };

    events.addEventListener("created", (event) => {
      try {
        const created = JSON.parse(event.data);
        setNotes((prev) => {
          const withoutDup = prev.filter((n) => String(n.id) !== String(created.id));
          return sortNotesList([created, ...withoutDup]);
        });
      } catch {
        loadNotes();
      }
    });

    events.addEventListener("updated", (event) => {
      try {
        const updated = JSON.parse(event.data);
        setNotes((prev) => {
          const exists = prev.some((n) => String(n.id) === String(updated.id));
          const next = exists
            ? prev.map((n) => (String(n.id) === String(updated.id) ? updated : n))
            : [updated, ...prev];
          return sortNotesList(next);
        });
      } catch {
        loadNotes();
      }
    });

    events.addEventListener("deleted", (event) => {
      try {
        const payload = JSON.parse(event.data);
        setNotes((prev) => prev.filter((n) => String(n.id) !== String(payload.id)));
      } catch {
        loadNotes();
      }
    });

    events.onerror = () => {
      hadSyncDisconnectRef.current = true;
      setSyncStatus("reconnecting");
    };

    return () => {
      events.close();
    };
  }, [loadNotes]);

  const tags = useMemo(() => {
    const unique = new Set();
    notes.forEach((note) => {
      (note.tags || []).forEach((tag) => unique.add(tag));
    });
    return ["All", ...Array.from(unique)];
  }, [notes]);

  // Reset active tag if that tag was deleted or removed from all notes.
  useEffect(() => {
    if (activeTag !== "All" && !tags.includes(activeTag)) {
      setActiveTag("All");
    }
  }, [tags, activeTag]);

  const visibleNotes = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = notes.filter((note) => {
      const matchesTag =
        activeTag === "All" || (note.tags || []).includes(activeTag);
      if (!matchesTag) return false;
      if (!needle) return true;
      const haystack = `${note.title} ${note.content} ${(note.tags || []).join(" ")}`.toLowerCase();
      return haystack.includes(needle);
    });
    return sortNotesList(filtered);
  }, [notes, query, activeTag]);

  function openNewModal() {
    setEditingNote(null);
    setForm(INITIAL_FORM);
    setPreview(false);
    setFormError("");
    setModalOpen(true);
  }

  function openEditModal(note) {
    setEditingNote(note);
    setForm({
      title: note.title || "",
      content: note.content || "",
      tagsText: (note.tags || []).join(", "),
      colour: note.colour || NOTE_COLOURS[0].hex,
      pinned: Boolean(note.pinned)
    });
    setPreview(false);
    setFormError("");
    setModalOpen(true);
  }

  async function handleSaveNote(e) {
    e.preventDefault();
    if (!form.title.trim()) {
      setFormError("Please enter a title for your note.");
      return;
    }

    const payload = {
      title: form.title.trim(),
      content: form.content,
      tags: form.tagsText
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
      colour: form.colour,
      pinned: form.pinned
    };

    setSaving(true);
    setFormError("");

    try {
      const isEditing = Boolean(editingNote);
      const response = await fetch(
        isEditing ? `${API}/notes/${editingNote.id}` : `${API}/notes`,
        {
          method: isEditing ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        }
      );
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || "Could not save note.");
      }

      setNotes((prev) => {
        const next = isEditing
          ? prev.map((n) => (String(n.id) === String(data.id) ? data : n))
          : [data, ...prev.filter((n) => String(n.id) !== String(data.id))];
        return sortNotesList(next);
      });

      setModalOpen(false);
      showToast(
        "success",
        isEditing ? "Note updated successfully." : "Note created successfully."
      );
    } catch (err) {
      setFormError(err.message || "Something went wrong while saving.");
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmDelete(note) {
    setDeleting(true);
    try {
      const response = await fetch(`${API}/notes/${note.id}`, {
        method: "DELETE"
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || "Could not delete note.");
      }

      setNotes((prev) => prev.filter((n) => String(n.id) !== String(note.id)));
      setNoteToDelete(null);
      showToast("success", `Deleted "${note.title}".`);
    } catch (err) {
      showToast("error", err.message || "Could not delete note.");
      setNoteToDelete(null);
    } finally {
      setDeleting(false);
    }
  }

  async function handleTogglePin(note) {
    const nextPinned = !note.pinned;
    try {
      const response = await fetch(`${API}/notes/${note.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pinned: nextPinned })
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || "Could not update pin status.");
      }

      setNotes((prev) =>
        sortNotesList(
          prev.map((n) => (String(n.id) === String(data.id) ? data : n))
        )
      );
      showToast(
        "success",
        nextPinned ? `Pinned "${note.title}" to top.` : `Unpinned "${note.title}".`
      );
    } catch (err) {
      showToast("error", err.message || "Failed to update pin status.");
    }
  }

  function handleExportPDF(note) {
    try {
      exportNoteAsPDF(note);
      showToast("success", `Downloaded "${note.title}" as PDF.`);
    } catch {
      showToast("error", "Could not generate PDF file.");
    }
  }

  function handleExportAllMarkdown() {
    try {
      exportAllNotesAsMarkdown(notes);
      showToast("success", "Downloaded all notes as notenest-notes.md.");
    } catch {
      showToast("error", "Could not export Markdown file.");
    }
  }

  const hasActiveFilters = query.trim().length > 0 || activeTag !== "All";

  const syncLabel =
    syncStatus === "connected"
      ? "Live sync active"
      : syncStatus === "reconnecting"
      ? "Reconnecting live sync…"
      : "Connecting live sync…";

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#top" onClick={(e) => e.preventDefault()}>
          <span className="brand-mark">N</span>
          <span>
            NoteNest
            <small>YOUR THOUGHTS, GATHERED</small>
          </span>
        </a>

        <div className="top-actions">
          <span className={`saved-indicator status-${syncStatus}`} title={syncLabel}>
            <i />
            {syncLabel}
          </span>
          <button
            type="button"
            className="primary-button"
            onClick={openNewModal}
          >
            <PlusIcon />
            <span>New note</span>
          </button>
        </div>
      </header>

      <main className="main-content">
        <section className="welcome">
          <div>
            <p className="eyebrow">A LITTLE SPACE FOR BIG IDEAS</p>
            <h1>
              Your mind,
              <br />
              <em>beautifully</em> organised.
            </h1>
            <p className="intro">
              Capture ideas in Markdown, colour-code by mood, pin what matters
              most, and watch every open tab stay in sync automatically.
            </p>
          </div>

          <div className="welcome-art" aria-hidden="true">
            <span className="art-sun">✳</span>
            <div className="art-card card-one">
              little ideas
              <br />
              grow here <b>✿</b>
            </div>
            <div className="art-card card-two">
              make space
              <br />
              to think <b>↗</b>
            </div>
          </div>
        </section>

        <section className="toolbar" aria-label="Search and tag filters">
          <div className="search-wrap">
            <SearchIcon />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search titles, content, or tags..."
              aria-label="Search notes"
            />
            {query && (
              <button
                type="button"
                className="clear-search-btn"
                aria-label="Clear search"
                onClick={() => setQuery("")}
              >
                <CloseIcon />
              </button>
            )}
          </div>

          <div className="tag-filters" role="group" aria-label="Filter by tag">
            {tags.map((tag) => (
              <button
                type="button"
                key={tag}
                className={activeTag === tag ? "tag active" : "tag"}
                onClick={() => setActiveTag(tag)}
              >
                {tag === "All" ? "All" : `#${tag}`}
              </button>
            ))}
          </div>
        </section>

        {bannerError && (
          <div className="error-banner" role="alert">
            <span>{bannerError}</span>
            <button
              type="button"
              className="retry-button"
              onClick={loadNotes}
            >
              Retry
            </button>
          </div>
        )}

        <div className="section-heading">
          <div>
            <p className="eyebrow">YOUR COLLECTION</p>
            <h2>
              All your notes <span>{visibleNotes.length}</span>
            </h2>
          </div>

          <div className="heading-actions">
            {hasActiveFilters && (
              <button
                type="button"
                className="clear-filters-button"
                onClick={() => {
                  setQuery("");
                  setActiveTag("All");
                }}
              >
                Clear filters
              </button>
            )}
            <button
              type="button"
              className="export-button"
              onClick={handleExportAllMarkdown}
              disabled={!notes.length}
            >
              <DownloadIcon />
              <span>Export all .md</span>
            </button>
          </div>
        </div>

        {loading ? (
          <div className="empty-state">
            <div className="empty-icon">✳</div>
            <h3>Gathering your notes…</h3>
            <p>Connecting to your NoteNest workspace.</p>
          </div>
        ) : visibleNotes.length ? (
          <section className="notes-grid" aria-label="Notes grid">
            {visibleNotes.map((note) => (
              <NoteCard
                key={note.id}
                note={note}
                activeTag={activeTag}
                onSelectTag={setActiveTag}
                onTogglePin={handleTogglePin}
                onEdit={openEditModal}
                onRequestDelete={setNoteToDelete}
                onExportPDF={handleExportPDF}
              />
            ))}
          </section>
        ) : (
          <div className="empty-state">
            <div className="empty-icon">✳</div>
            <h3>
              {notes.length ? "No matching notes" : "A fresh page awaits."}
            </h3>
            <p>
              {notes.length
                ? "Try clearing your search or choosing another tag."
                : "Your first idea deserves a home. Create a note to get started."}
            </p>
            {notes.length ? (
              <button
                type="button"
                className="primary-button"
                onClick={() => {
                  setQuery("");
                  setActiveTag("All");
                }}
              >
                Show all notes
              </button>
            ) : (
              <button
                type="button"
                className="primary-button"
                onClick={openNewModal}
              >
                <PlusIcon />
                <span>Create your first note</span>
              </button>
            )}
          </div>
        )}
      </main>

      <footer>
        Made for your thoughts <span>✳</span> NoteNest
      </footer>

      <NoteModal
        open={modalOpen}
        editingNote={editingNote}
        form={form}
        setForm={setForm}
        preview={preview}
        setPreview={setPreview}
        formError={formError}
        saving={saving}
        onClose={() => setModalOpen(false)}
        onSubmit={handleSaveNote}
      />

      <ConfirmModal
        note={noteToDelete}
        deleting={deleting}
        onCancel={() => setNoteToDelete(null)}
        onConfirm={handleConfirmDelete}
      />

      {toasts.length > 0 && (
        <div className="toast-stack" aria-live="polite">
          {toasts.map((toast) => (
            <div key={toast.id} className={`toast toast-${toast.type}`}>
              <span>{toast.message}</span>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismissToast(toast.id)}
              >
                <CloseIcon />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

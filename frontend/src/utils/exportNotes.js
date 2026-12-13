import { jsPDF } from "jspdf";

/**
 * Convert any note title into a safe lowercase filename.
 * @param {string} name
 * @returns {string}
 */
export function safeFileName(name) {
  return (
    String(name || "note")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "note"
  );
}

/**
 * Trigger a browser file download from text content.
 */
function downloadTextFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Strip inline Markdown syntax markers for clean readable PDF text.
 */
function cleanInlineMarkdown(line) {
  return line
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/__(.*?)__/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/_(.*?)_/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)");
}

/**
 * Download all notes combined into a single Markdown (.md) file.
 * @param {Array<object>} notes
 */
export function exportAllNotesAsMarkdown(notes) {
  const exportedAt = new Date().toLocaleString();
  const header = `# NoteNest Export\n\n_Exported on ${exportedAt} · ${notes.length} note${notes.length === 1 ? "" : "s"}_\n\n---\n\n`;

  const body = notes
    .map((note) => {
      const tagsLine =
        note.tags && note.tags.length
          ? `**Tags:** ${note.tags.map((t) => `#${t}`).join(", ")}`
          : "**Tags:** None";
      const dateLine = `**Created:** ${new Date(note.createdAt).toLocaleString()}`;
      const pinLine = note.pinned ? "**Pinned:** Yes" : "**Pinned:** No";
      const content = note.content && note.content.trim() ? note.content : "_(Empty note)_";

      return `# ${note.title}\n\n${dateLine} · ${pinLine} · ${tagsLine}\n\n${content}`;
    })
    .join("\n\n---\n\n");

  downloadTextFile("notenest-notes.md", `${header}${body}\n`, "text/markdown;charset=utf-8");
}

/**
 * Export a single note as a formatted, multi-page PDF document.
 * @param {object} note
 */
export function exportNoteAsPDF(note) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 18;
  const maxWidth = pageWidth - marginX * 2;
  const bottomLimit = pageHeight - 20;
  let y = 20;

  function ensureSpace(heightNeeded) {
    if (y + heightNeeded > bottomLimit) {
      doc.addPage();
      y = 20;
    }
  }

  // Brand eyebrow
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(120, 125, 115);
  doc.text("NOTENEST EXPORT", marginX, y);
  y += 8;

  // Wrapped note title
  doc.setFont("helvetica", "bold");
  doc.setFontSize(20);
  doc.setTextColor(36, 75, 61);
  const titleLines = doc.splitTextToSize(note.title || "Untitled Note", maxWidth);
  for (const line of titleLines) {
    ensureSpace(9);
    doc.text(line, marginX, y);
    y += 8.5;
  }

  // Metadata row
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(110, 115, 105);
  const metaParts = [
    `Created: ${new Date(note.createdAt).toLocaleString()}`,
    note.pinned ? "Pinned" : null,
    note.tags && note.tags.length ? `Tags: ${note.tags.map((t) => `#${t}`).join(", ")}` : null
  ].filter(Boolean);

  const metaLines = doc.splitTextToSize(metaParts.join("  |  "), maxWidth);
  for (const line of metaLines) {
    ensureSpace(6);
    doc.text(line, marginX, y);
    y += 5;
  }

  y += 2;
  doc.setDrawColor(220, 218, 208);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 8;

  // Render content line by line with heading, bullet, and pagination support
  const rawLines = (note.content || "(Empty note)").split(/\r?\n/);
  doc.setTextColor(45, 55, 48);

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();

    if (!trimmed) {
      y += 4;
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,3})\s+(.*)$/);
    const bulletMatch = trimmed.match(/^[-*+]\s+(.*)$/);

    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingText = cleanInlineMarkdown(headingMatch[2]);
      const fontSize = level === 1 ? 15 : level === 2 ? 13 : 12;
      y += 2;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(fontSize);
      const wrapped = doc.splitTextToSize(headingText, maxWidth);
      for (const wLine of wrapped) {
        ensureSpace(7);
        doc.text(wLine, marginX, y);
        y += 6.5;
      }
      y += 1.5;
    } else if (bulletMatch) {
      const bulletText = cleanInlineMarkdown(bulletMatch[1]);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(11);
      const wrapped = doc.splitTextToSize(bulletText, maxWidth - 6);
      wrapped.forEach((wLine, idx) => {
        ensureSpace(6);
        if (idx === 0) {
          doc.text("•", marginX + 1.5, y);
        }
        doc.text(wLine, marginX + 6, y);
        y += 5.5;
      });
    } else {
      const isBoldParagraph = /^\*\*.*\*\*$/.test(trimmed);
      doc.setFont("helvetica", isBoldParagraph ? "bold" : "normal");
      doc.setFontSize(11);
      const paragraphText = cleanInlineMarkdown(trimmed);
      const wrapped = doc.splitTextToSize(paragraphText, maxWidth);
      for (const wLine of wrapped) {
        ensureSpace(6);
        doc.text(wLine, marginX, y);
        y += 5.5;
      }
    }
  }

  // Page numbers in footer
  const totalPages = doc.getNumberOfPages();
  for (let page = 1; page <= totalPages; page++) {
    doc.setPage(page);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(150, 152, 145);
    doc.text(
      `NoteNest  ·  Page ${page} of ${totalPages}`,
      pageWidth / 2,
      pageHeight - 10,
      { align: "center" }
    );
  }

  doc.save(`${safeFileName(note.title)}.pdf`);
}

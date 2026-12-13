const fs = require("fs");
const fsp = require("fs/promises");
const path = require("path");
const crypto = require("crypto");

/**
 * Sort notes consistently: pinned notes first, then newest createdAt first.
 * @param {Array<object>} notes
 * @returns {Array<object>}
 */
function sortNotes(notes) {
  return [...notes].sort(
    (a, b) =>
      Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) ||
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

/**
 * Normalize a note object so every consumer receives the exact expected shape.
 * @param {object} raw
 * @returns {object}
 */
function normalizeNote(raw) {
  return {
    id: String(raw.id),
    title: String(raw.title || ""),
    content: typeof raw.content === "string" ? raw.content : "",
    tags: Array.isArray(raw.tags) ? raw.tags.map(String) : [],
    colour: typeof raw.colour === "string" ? raw.colour : "#fff3b0",
    pinned: Boolean(raw.pinned),
    createdAt: raw.createdAt
      ? new Date(raw.createdAt).toISOString()
      : raw.created_at
      ? new Date(raw.created_at).toISOString()
      : new Date().toISOString()
  };
}

/**
 * Persistent JSON file store with queued, atomic writes.
 */
function createFileStore(filePath) {
  const resolvedPath = filePath || path.join(__dirname, "data", "notes.json");
  let writeQueue = Promise.resolve();

  async function ensureFile() {
    await fsp.mkdir(path.dirname(resolvedPath), { recursive: true });
    if (!fs.existsSync(resolvedPath)) {
      await fsp.writeFile(resolvedPath, "[]\n", "utf8");
    }
  }

  async function readAllRaw() {
    await ensureFile();
    const text = await fsp.readFile(resolvedPath, "utf8");
    if (!text.trim()) return [];
    const parsed = JSON.parse(text);
    return Array.isArray(parsed) ? parsed.map(normalizeNote) : [];
  }

  async function writeAllRaw(notes) {
    await ensureFile();
    const tempPath = `${resolvedPath}.${process.pid}.${Date.now()}.tmp`;
    await fsp.writeFile(tempPath, JSON.stringify(notes, null, 2) + "\n", "utf8");
    await fsp.rename(tempPath, resolvedPath);
  }

  function enqueue(operation) {
    const next = writeQueue.then(operation, operation);
    writeQueue = next.catch(() => {});
    return next;
  }

  return {
    mode: "file",
    location: resolvedPath,
    async init() {
      await ensureFile();
    },
    async getAll() {
      const notes = await readAllRaw();
      return sortNotes(notes);
    },
    async getById(id) {
      const notes = await readAllRaw();
      return notes.find((note) => String(note.id) === String(id)) || null;
    },
    async create(input) {
      return enqueue(async () => {
        const notes = await readAllRaw();
        const note = normalizeNote({
          id: crypto.randomUUID(),
          title: input.title,
          content: input.content,
          tags: input.tags,
          colour: input.colour,
          pinned: input.pinned,
          createdAt: new Date().toISOString()
        });
        notes.push(note);
        await writeAllRaw(notes);
        return note;
      });
    },
    async update(id, updates) {
      return enqueue(async () => {
        const notes = await readAllRaw();
        const index = notes.findIndex((note) => String(note.id) === String(id));
        if (index === -1) return null;
        const updated = normalizeNote({ ...notes[index], ...updates, id: notes[index].id });
        notes[index] = updated;
        await writeAllRaw(notes);
        return updated;
      });
    },
    async remove(id) {
      return enqueue(async () => {
        const notes = await readAllRaw();
        const index = notes.findIndex((note) => String(note.id) === String(id));
        if (index === -1) return null;
        const [deleted] = notes.splice(index, 1);
        await writeAllRaw(notes);
        return deleted;
      });
    },
    async close() {}
  };
}

/**
 * PostgreSQL store for production cloud deployments (e.g. Render, Neon, Supabase).
 */
function createPostgresStore(connectionString) {
  const { Pool } = require("pg");
  const isLocalDb =
    connectionString.includes("localhost") || connectionString.includes("127.0.0.1");

  const pool = new Pool({
    connectionString,
    ssl:
      process.env.PGSSL === "false" || isLocalDb
        ? false
        : { rejectUnauthorized: false }
  });

  return {
    mode: "postgres",
    location: "PostgreSQL",
    async init() {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS notes (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          content TEXT NOT NULL DEFAULT '',
          tags JSONB NOT NULL DEFAULT '[]'::jsonb,
          colour TEXT NOT NULL DEFAULT '#fff3b0',
          pinned BOOLEAN NOT NULL DEFAULT false,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
    },
    async getAll() {
      const { rows } = await pool.query(
        `SELECT id, title, content, tags, colour, pinned, created_at
         FROM notes
         ORDER BY pinned DESC, created_at DESC`
      );
      return rows.map(normalizeNote);
    },
    async getById(id) {
      const { rows } = await pool.query(
        `SELECT id, title, content, tags, colour, pinned, created_at
         FROM notes
         WHERE id = $1`,
        [String(id)]
      );
      return rows[0] ? normalizeNote(rows[0]) : null;
    },
    async create(input) {
      const id = crypto.randomUUID();
      const createdAt = new Date().toISOString();
      const { rows } = await pool.query(
        `INSERT INTO notes (id, title, content, tags, colour, pinned, created_at)
         VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7)
         RETURNING id, title, content, tags, colour, pinned, created_at`,
        [
          id,
          input.title,
          input.content,
          JSON.stringify(input.tags),
          input.colour,
          Boolean(input.pinned),
          createdAt
        ]
      );
      return normalizeNote(rows[0]);
    },
    async update(id, updates) {
      const existing = await this.getById(id);
      if (!existing) return null;
      const merged = {
        ...existing,
        ...updates
      };
      const { rows } = await pool.query(
        `UPDATE notes
         SET title = $2,
             content = $3,
             tags = $4::jsonb,
             colour = $5,
             pinned = $6
         WHERE id = $1
         RETURNING id, title, content, tags, colour, pinned, created_at`,
        [
          String(id),
          merged.title,
          merged.content,
          JSON.stringify(merged.tags),
          merged.colour,
          Boolean(merged.pinned)
        ]
      );
      return rows[0] ? normalizeNote(rows[0]) : null;
    },
    async remove(id) {
      const { rows } = await pool.query(
        `DELETE FROM notes
         WHERE id = $1
         RETURNING id, title, content, tags, colour, pinned, created_at`,
        [String(id)]
      );
      return rows[0] ? normalizeNote(rows[0]) : null;
    },
    async close() {
      await pool.end();
    }
  };
}

/**
 * Create the appropriate persistent store based on environment configuration.
 */
function createNoteStore(options = {}) {
  const databaseUrl = options.databaseUrl ?? process.env.DATABASE_URL;
  if (databaseUrl && databaseUrl.trim()) {
    return createPostgresStore(databaseUrl.trim());
  }
  const dataFile = options.dataFile ?? process.env.DATA_FILE;
  return createFileStore(dataFile && dataFile.trim() ? dataFile.trim() : undefined);
}

module.exports = {
  createNoteStore,
  sortNotes,
  normalizeNote
};

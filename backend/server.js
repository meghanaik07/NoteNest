require("dotenv/config");

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const { createNoteStore } = require("./storage");

const DEFAULT_COLOUR = "#fff3b0";
const HEX_COLOUR_REGEX = /^#[0-9a-fA-F]{6}$/;

/**
 * Parse comma-separated allowed origins from FRONTEND_ORIGIN.
 * @returns {string[] | null}
 */
function getAllowedOrigins() {
  const raw = process.env.FRONTEND_ORIGIN;
  if (!raw || !raw.trim()) return null;
  return raw
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}

/**
 * Sanitize and validate tag arrays.
 * @param {unknown} tags
 * @returns {{ value?: string[], error?: string }}
 */
function validateTags(tags) {
  if (!Array.isArray(tags)) {
    return { error: "Tags must be an array of text labels." };
  }
  const cleaned = [];
  const seen = new Set();
  for (const item of tags) {
    if (typeof item !== "string") {
      return { error: "Each tag must be a text string." };
    }
    const trimmed = item.trim();
    if (!trimmed) continue;
    if (trimmed.length > 40) {
      return { error: "Each tag must be 40 characters or fewer." };
    }
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      cleaned.push(trimmed);
    }
  }
  if (cleaned.length > 20) {
    return { error: "A note can have at most 20 tags." };
  }
  return { value: cleaned };
}

/**
 * Validate payload for POST /notes.
 * @param {unknown} body
 * @returns {{ data?: object, error?: string }}
 */
function validateCreateBody(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Request body must be a JSON object." };
  }

  const {
    title,
    content = "",
    tags = [],
    colour = DEFAULT_COLOUR,
    pinned = false
  } = body;

  if (typeof title !== "string" || !title.trim()) {
    return { error: "A note title is required." };
  }
  if (title.trim().length > 200) {
    return { error: "Note title must be 200 characters or fewer." };
  }
  if (typeof content !== "string") {
    return { error: "Note content must be text." };
  }
  if (typeof colour !== "string" || !HEX_COLOUR_REGEX.test(colour.trim())) {
    return { error: "Note colour must be a valid 6-digit hex colour (e.g. #fff3b0)." };
  }
  if (typeof pinned !== "boolean") {
    return { error: "Pinned must be true or false." };
  }

  const tagsResult = validateTags(tags);
  if (tagsResult.error) return { error: tagsResult.error };

  return {
    data: {
      title: title.trim(),
      content,
      tags: tagsResult.value,
      colour: colour.trim().toLowerCase(),
      pinned
    }
  };
}

/**
 * Validate payload for PUT /notes/:id.
 * Supports updating any subset of note fields while enforcing strict types.
 * @param {unknown} body
 * @returns {{ data?: object, error?: string }}
 */
function validateUpdateBody(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Request body must be a JSON object." };
  }

  const updates = {};
  const hasProp = (key) => Object.prototype.hasOwnProperty.call(body, key);

  if (hasProp("title")) {
    if (typeof body.title !== "string" || !body.title.trim()) {
      return { error: "A note title cannot be empty." };
    }
    if (body.title.trim().length > 200) {
      return { error: "Note title must be 200 characters or fewer." };
    }
    updates.title = body.title.trim();
  }

  if (hasProp("content")) {
    if (typeof body.content !== "string") {
      return { error: "Note content must be text." };
    }
    updates.content = body.content;
  }

  if (hasProp("tags")) {
    const tagsResult = validateTags(body.tags);
    if (tagsResult.error) return { error: tagsResult.error };
    updates.tags = tagsResult.value;
  }

  if (hasProp("colour")) {
    if (typeof body.colour !== "string" || !HEX_COLOUR_REGEX.test(body.colour.trim())) {
      return { error: "Note colour must be a valid 6-digit hex colour (e.g. #fff3b0)." };
    }
    updates.colour = body.colour.trim().toLowerCase();
  }

  if (hasProp("pinned")) {
    if (typeof body.pinned !== "boolean") {
      return { error: "Pinned must be true or false." };
    }
    updates.pinned = body.pinned;
  }

  if (Object.keys(updates).length === 0) {
    return { error: "Provide at least one valid field to update." };
  }

  return { data: updates };
}

/**
 * Create the configured Express app and SSE broadcaster.
 * @param {object} [options]
 */
function createApp(options = {}) {
  const store = options.store || createNoteStore();
  const app = express();
  const clients = new Set();

  function broadcast(event, data) {
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of clients) {
      try {
        res.write(payload);
      } catch (_err) {
        clients.delete(res);
      }
    }
  }

  const allowedOrigins = getAllowedOrigins();
  app.use(
    helmet({
      crossOriginResourcePolicy: false
    })
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || !allowedOrigins) {
          return callback(null, true);
        }
        const normalized = origin.replace(/\/+$/, "");
        if (allowedOrigins.includes(normalized)) {
          return callback(null, true);
        }
        return callback(new Error("Origin not allowed by CORS."));
      }
    })
  );

  app.use(express.json({ limit: "1mb" }));

  // Return clean JSON when a client sends malformed JSON.
  app.use((err, _req, res, next) => {
    if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
      return res.status(400).json({ message: "Invalid JSON request body." });
    }
    if (err && err.message === "Origin not allowed by CORS.") {
      return res.status(403).json({ message: err.message });
    }
    return next(err);
  });

  app.get("/", (_req, res) => {
    res.json({
      status: "ok",
      app: "NoteNest API",
      message: "NoteNest API is running!"
    });
  });

  app.get(["/health", "/api/health"], async (_req, res, next) => {
    try {
      const notes = await store.getAll();
      res.json({
        status: "ok",
        app: "NoteNest API",
        storage: store.mode,
        notesCount: notes.length
      });
    } catch (err) {
      next(err);
    }
  });

  // Shared router mounted at both /notes (assignment spec) and /api/notes.
  const notesRouter = express.Router();

  notesRouter.get("/", async (_req, res, next) => {
    try {
      const notes = await store.getAll();
      res.json(notes);
    } catch (err) {
      next(err);
    }
  });

  notesRouter.get("/:id", async (req, res, next) => {
    try {
      const note = await store.getById(req.params.id);
      if (!note) {
        return res.status(404).json({ message: "Note not found." });
      }
      res.json(note);
    } catch (err) {
      next(err);
    }
  });

  notesRouter.post("/", async (req, res, next) => {
    try {
      const result = validateCreateBody(req.body);
      if (result.error) {
        return res.status(400).json({ message: result.error });
      }
      const created = await store.create(result.data);
      broadcast("created", created);
      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  notesRouter.put("/:id", async (req, res, next) => {
    try {
      const result = validateUpdateBody(req.body);
      if (result.error) {
        return res.status(400).json({ message: result.error });
      }
      const updated = await store.update(req.params.id, result.data);
      if (!updated) {
        return res.status(404).json({ message: "Note not found." });
      }
      broadcast("updated", updated);
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  notesRouter.delete("/:id", async (req, res, next) => {
    try {
      const deleted = await store.remove(req.params.id);
      if (!deleted) {
        return res.status(404).json({ message: "Note not found." });
      }
      broadcast("deleted", { id: deleted.id });
      res.json({ message: "Note deleted successfully.", id: deleted.id });
    } catch (err) {
      next(err);
    }
  });

  app.use(["/notes", "/api/notes"], notesRouter);

  // Server-Sent Events stream for live multi-tab synchronization.
  app.get(["/events", "/api/events"], (req, res) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    res.write("event: connected\ndata: {}\n\n");
    clients.add(res);

    const keepAlive = setInterval(() => {
      try {
        res.write(": keep-alive\n\n");
      } catch (_err) {
        clearInterval(keepAlive);
        clients.delete(res);
      }
    }, 25000);

    req.on("close", () => {
      clearInterval(keepAlive);
      clients.delete(res);
    });
  });

  app.use((_req, res) => {
    res.status(404).json({ message: "Route not found." });
  });

  app.use((err, _req, res, _next) => {
    console.error("Server error:", err);
    res.status(500).json({ message: "Internal server error." });
  });

  return { app, store, broadcast, clients };
}

async function startServer() {
  const PORT = process.env.PORT || 5000;
  const { app, store } = createApp();
  await store.init();
  const server = app.listen(PORT, () => {
    console.log(
      `NoteNest API running on http://localhost:${PORT} (storage: ${store.mode})`
    );
  });
  return { app, store, server };
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error("Failed to start NoteNest server:", err);
    process.exit(1);
  });
}

module.exports = {
  createApp,
  startServer,
  validateCreateBody,
  validateUpdateBody
};

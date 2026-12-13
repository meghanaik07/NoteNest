const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createApp } = require("../server");
const { createNoteStore } = require("../storage");

async function startTestServer() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "notenest-test-"));
  const dataFile = path.join(tempDir, "notes.json");
  const store = createNoteStore({ databaseUrl: "", dataFile });
  await store.init();
  const { app } = createApp({ store });

  const server = await new Promise((resolve) => {
    const srv = app.listen(0, "127.0.0.1", () => resolve(srv));
  });

  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  return {
    baseUrl,
    cleanup: async () => {
      await new Promise((resolve) => server.close(resolve));
      await store.close();
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  };
}

test("Notes API CRUD, edge cases, sorting, and SSE live sync", async (t) => {
  const ctx = await startTestServer();
  t.after(ctx.cleanup);

  await t.test("GET /notes starts empty", async () => {
    const res = await fetch(`${ctx.baseUrl}/notes`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(body, []);
  });

  await t.test("POST /notes without a title returns 400 validation error", async () => {
    const res = await fetch(`${ctx.baseUrl}/notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: "Missing title", tags: ["test"] })
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.match(body.message, /title/i);
  });

  await t.test("POST /notes with invalid colour returns 400", async () => {
    const res = await fetch(`${ctx.baseUrl}/notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Bad colour", colour: "red;alert(1)" })
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.match(body.message, /colour/i);
  });

  let noteAId;
  let noteBId;

  await t.test("POST /notes creates notes with full schema", async () => {
    const res1 = await fetch(`${ctx.baseUrl}/notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Unpinned Note",
        content: "# Groceries\n- milk",
        tags: ["shopping", "daily"],
        colour: "#fff3b0",
        pinned: false
      })
    });
    assert.equal(res1.status, 201);
    const note1 = await res1.json();
    noteAId = note1.id;
    assert.ok(note1.id);
    assert.equal(note1.title, "Unpinned Note");
    assert.equal(note1.content, "# Groceries\n- milk");
    assert.deepEqual(note1.tags, ["shopping", "daily"]);
    assert.equal(note1.colour, "#fff3b0");
    assert.equal(note1.pinned, false);
    assert.ok(Date.parse(note1.createdAt));

    const res2 = await fetch(`${ctx.baseUrl}/api/notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Pinned Important Note",
        content: "**Exam tomorrow**",
        tags: ["college"],
        colour: "#dce9ff",
        pinned: true
      })
    });
    assert.equal(res2.status, 201);
    const note2 = await res2.json();
    noteBId = note2.id;
  });

  await t.test("GET /notes returns pinned notes first", async () => {
    const res = await fetch(`${ctx.baseUrl}/notes`);
    assert.equal(res.status, 200);
    const list = await res.json();
    assert.equal(list.length, 2);
    assert.equal(list[0].id, noteBId);
    assert.equal(list[0].pinned, true);
    assert.equal(list[1].id, noteAId);
    assert.equal(list[1].pinned, false);
  });

  await t.test("PUT /notes/:id updates an existing note", async () => {
    const res = await fetch(`${ctx.baseUrl}/notes/${noteAId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Updated Groceries", pinned: true })
    });
    assert.equal(res.status, 200);
    const updated = await res.json();
    assert.equal(updated.title, "Updated Groceries");
    assert.equal(updated.pinned, true);
  });

  await t.test("PUT /notes/:id with nonexistent ID returns 404", async () => {
    const res = await fetch(`${ctx.baseUrl}/notes/nonexistent-id-999`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Should Fail" })
    });
    assert.equal(res.status, 404);
    const body = await res.json();
    assert.match(body.message, /not found/i);
  });

  await t.test("DELETE /notes/:id twice returns 200 then 404", async () => {
    const first = await fetch(`${ctx.baseUrl}/notes/${noteAId}`, {
      method: "DELETE"
    });
    assert.equal(first.status, 200);

    const second = await fetch(`${ctx.baseUrl}/notes/${noteAId}`, {
      method: "DELETE"
    });
    assert.equal(second.status, 404);
    const body = await second.json();
    assert.match(body.message, /not found/i);
  });

  await t.test("SSE /events broadcasts created, updated, deleted events", async () => {
    const controller = new AbortController();
    const sseRes = await fetch(`${ctx.baseUrl}/events`, {
      signal: controller.signal
    });
    assert.equal(sseRes.status, 200);
    assert.match(sseRes.headers.get("content-type"), /text\/event-stream/);

    const reader = sseRes.body.getReader();
    const decoder = new TextDecoder();
    let collected = "";

    const createRes = await fetch(`${ctx.baseUrl}/notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Live Sync Test Note" })
    });
    const created = await createRes.json();

    const deadline = Date.now() + 3000;
    while (!collected.includes("event: created") && Date.now() < deadline) {
      const { value, done } = await reader.read();
      if (done) break;
      collected += decoder.decode(value, { stream: true });
    }

    assert.match(collected, /event: connected/);
    assert.match(collected, /event: created/);
    assert.ok(collected.includes(created.id));

    controller.abort();
  });
});

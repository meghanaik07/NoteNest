# NoteNest

A full-stack collaborative note-taking web application built for **Two Minds, One AI – AI-Assisted Software Development Lab, Program 08**.

## Features
- **REST API** (`POST /notes`, `GET /notes`, `PUT /notes/:id`, `DELETE /notes/:id`) with strict input validation and clear JSON error messages (also mirrored on `/api/notes`)
- **Persistent Storage**: JSON file store with atomic writes locally (`backend/data/notes.json`), plus automatic **PostgreSQL** support when `DATABASE_URL` is configured for cloud deployment
- **React UI**: Masonry note-card grid with different heights and colours, pinned notes always first, instant search while typing, clickable tag chips, pop-up Add/Edit and Delete confirmation modals, and toast success/error feedback
- **Live Sync**: Real-time multi-tab synchronization over Server-Sent Events (`GET /events`)
- **Safe Markdown**: Edit / Preview switch with heading, bullet list, and bold formatting sanitized via `DOMPurify`
- **Export**: Download any note as a formatted multi-page PDF (`jsPDF`) or download all notes as a single `notenest-notes.md` file

## Requirements
- Node.js 20 or newer (tested on Node v24)
- npm

## Local Setup

### 1. Backend
```bash
cd backend
cp .env.example .env
npm install
npm run dev
```
Backend runs at `http://localhost:5000`.

### 2. Frontend
Open a second terminal:
```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```
Open `http://localhost:5173`.

## Automated Tests
Run backend API, validation, sorting, and SSE tests:
```bash
cd backend
npm test
```

Build frontend for production:
```bash
cd frontend
npm run build
```

## Deployment
- **Backend**: Deploy `backend/` on Render (Web Service) with a PostgreSQL database (`DATABASE_URL`) and set `FRONTEND_ORIGIN` to your deployed frontend URL.
- **Frontend**: Deploy `frontend/` on Vercel or Render Static Site and set `VITE_API_URL` to your deployed backend URL.

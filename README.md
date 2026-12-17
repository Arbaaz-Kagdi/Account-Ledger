# Account Ledger Full-Stack App

A full-stack account ledger application built with **React** (frontend), **Node.js + Express** (API/backend), and **SQLite** (via `@libsql/client`, supporting both local SQLite files and hosted **Turso** SQLite on Vercel).

## Features

- **Credit** an account
- **Debit** an account (with atomic balance checks and SQLite `CHECK (balance_cents >= 0)` so an account can never go negative)
- **Show balance** for the selected account
- **Show transaction history** (ordered newest first, including running `balanceAfter`)

## Project Structure

- `api/index.js` — Vercel serverless entry point wrapping the Express app
- `backend/` — Express API (`src/app.js`, `src/server.js`), SQLite schema (`src/schema.sql`), DB initializer (`src/db.js`), business logic (`src/accountService.js`), and tests (`test/account.test.js`)
- `frontend/` — React + Vite UI (`src/App.jsx`, `src/api.js`, `src/styles.css`)
- `vercel.json` — Vercel build, output directory (`frontend/dist`), and `/api/*` + SPA rewrites
- `scripts/dev.mjs` — Runs both backend and frontend dev servers together

## Running Locally

1. Install dependencies (from the repo root):
   ```bash
   npm install
   ```
2. Start both backend (`http://localhost:3001`) and frontend (`http://localhost:5173`):
   ```bash
   npm run dev
   ```
3. Run tests:
   ```bash
   npm test
   ```
4. Build the frontend:
   ```bash
   npm run build
   ```

## Deploying Live to Vercel

Because Vercel serverless functions have an ephemeral filesystem, configure a hosted **Turso (libSQL)** SQLite database for persistent production storage:

1. Create a free database at [Turso](https://turso.tech) and get your `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`.
2. Push this repository to GitHub/GitLab/Bitbucket and import it into Vercel (or deploy with `npx vercel --prod`).
3. In **Vercel Project Settings → Environment Variables**, add:
   - `TURSO_DATABASE_URL`
   - `TURSO_AUTH_TOKEN`
4. Deploy. Vercel runs `npm run build`, serves `frontend/dist`, and routes `/api/*` to `api/index.js`.

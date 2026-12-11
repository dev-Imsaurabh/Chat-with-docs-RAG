# ViralLens — Chat With Your Documents

A RAG app: sign up, upload your own documents (PDF/TXT/MD), and ask questions in plain language. Every answer carries citations back to the exact document, version, and page it came from.

## Run it (one command)

```bash
./start.sh
```

This installs dependencies (first run only) and starts both processes:

- Web (Next.js): http://localhost:3000
- API (Express): http://localhost:4000

**One required step before starting:** copy `.env.example` to `server/.env` and set `OPENROUTER_API_KEY` (get one at https://openrouter.ai/keys). LLM calls go through OpenRouter, so any model on OpenRouter works via env vars.

```
server/.env
PORT=4000
JWT_SECRET=any-long-random-string
OPENROUTER_API_KEY=sk-or-v1-...
OPENROUTER_CHAT_MODEL=anthropic/claude-3.5-haiku
OPENROUTER_EMBEDDING_MODEL=openai/text-embedding-3-small
```

## How to use

1. Sign up on the web page (email + password, min 8 chars).
2. Upload a PDF/TXT/MD. It is parsed page-by-page (tables extracted and rendered as rows), chunked (~1200 chars with overlap), embedded, and stored.
3. Ask questions in the chat. Each answer is followed by citation cards: `[n] title vX, p.Y` plus the exact snippet and similarity score.
4. Uploaded a new version? Tick "New version of an existing document" and upload the new file — old versions' chunks and files are **hard-deleted**, so answers can never come from stale content.
5. Delete a document (✕ on hover) — chunks, embeddings, stored file, and chat history referencing it are all removed immediately.

## Architecture

```
web/    Next.js (App Router) + Tailwind. Single-page UI: auth → upload → docs → chat.
server/ Express + TypeScript.
        auth.ts      JWT signup/login, bcrypt hashing
        documents.ts upload (multer), versioning, listing, deletion
        chat.ts      retrieval (cosine similarity over embeddings) + answer with citations
        lib/ingest   pdf-parse extraction incl. tables, page-aware chunking
        lib/llm      OpenRouter client (OpenAI SDK pointed at OpenRouter base URL)
        lib/db       SQLite (better-sqlite3): users, documents, doc_versions, chunks, messages
```

### RAG pipeline

Upload → per-page text + table extraction → page-aware chunking → embeddings via OpenRouter (`openai/text-embedding-3-small`) → stored in SQLite (embedding as Float32 blob).

Question → embed query → cosine similarity over the user's chunks **where the chunk's version is the active version** → top-8 above a 0.3 floor → context built with `[n] (source, version, page)` labels → LLM (via OpenRouter) with a strict system prompt: cite every claim, say "I could not find this in your documents" when retrieval fails, never use outside knowledge.

### How each user concern is addressed

- **"I need to see where each answer came from"** — every answer renders numbered citations with document title, version, page number, the source snippet, and the retrieval score. The system prompt requires citations for every claim.
- **"My documents are private"** — every query in the pipeline (list, retrieve, chat history) is scoped by `user_id`; there is no cross-user path. Auth is per-account JWT.
- **"Answers can't come from an old version"** — versioning: re-upload with "new version" checked bumps the version, deletes all previous chunks/files, and retrieval joins only on `active` versions.
- **"Long PDFs full of tables"** — pdf-parse table detection; tables are serialized as `a | b | c` rows in `[TABLE]` blocks on the same page chunk so the model can read them.
- **"I don't know what's in them"** — the model is instructed to say when the documents don't contain the answer and to ask a clarifying question when ambiguous; retrieval below the similarity floor returns an honest "not found" without calling the LLM.
- **"When I delete, it's gone"** — delete removes DB rows (chunks, versions, document, messages) and the uploaded file from disk in the same request.

## Decisions and trade-offs

See [docs/DECISIONS.md](docs/DECISIONS.md) for the full list, including what I deliberately did not build and the biggest risks.

## AI setup

- `CLAUDE.md` — the working instructions/prompts used while building.
- `docs/AI-MISTAKE.md` — one place the AI was wrong and how I caught it.

## Secrets

All keys live in `server/.env` / `web/.env.local` (gitignored). `.env.example` files document the required variables.

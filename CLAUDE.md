# CLAUDE.md

Working instructions used while building ViralLens.

## Project
RAG app: Express + TS API (`server/`), Next.js + Tailwind web (`web/`). LLM + embeddings via OpenRouter (`OPENROUTER_API_KEY` in `server/.env`). DB is SQLite at `server/data.db` (gitignored).

## Commands
- API: `cd server && npm run dev` (port 4000)
- Web: `cd web && npm run dev` (port 3000)
- Typecheck: `cd server && npx tsc --noEmit`, `cd web && npx tsc --noEmit`

## Rules I enforced
1. Never commit `.env`, `data.db`, or `uploads/`.
2. Every DB query that touches user data must filter by `user_id`. No exceptions.
3. Retrieval must join `doc_versions` on `active = 1` only — stale versions must never answer.
4. The LLM system prompt must require citations and honest refusal ("I could not find this in your documents") — never allow outside knowledge answers.
5. Delete means delete: DB rows AND uploaded files.
6. Citations must carry page numbers — chunking keeps page numbers for this reason.
7. Commit small, one concern per commit.

## Verification checklist used after each feature
- Typecheck passes in both packages.
- signup → login → upload → list → chat → delete round-trips via curl before building UI.
- Ask a question about content that is NOT in the documents; expect "not found", not a guess.

# Decisions and trade-offs

## Chosen
- **SQLite (better-sqlite3), not Postgres + pgvector.** For a 48-hour first version, a zero-config single-file DB removes deployment friction. Embeddings are stored as Float32 blobs and cosine similarity is computed in JS over the user's chunks. Trade-off: brute-force scan is fine at personal-document scale (thousands of chunks), not at millions. Next step would be sqlite-vec (same file, real index).
- **OpenRouter for both chat and embeddings.** One key, one API shape, model choice is a config value. Embeddings via `openai/text-embedding-3-small` through OpenRouter; the chat model is swappable without code changes.
- **OpenAI SDK pointed at OpenRouter's base URL** rather than raw fetch — keeps typed responses and streaming support for free.
- **Page-aware chunking (~1200 chars, 200 overlap)** so citations can point at a real page number instead of a meaningless chunk id.
- **Retrieval honesty floor (score > 0.3).** If nothing clears it, the app answers "not found" without an LLM call. A wrong answer is worse than no answer — this is the strongest lever for that.
- **Hard delete everywhere, including version upgrades.** "New version" physically removes old chunks and files, not a soft-delete flag; retrieval also only joins active versions (belt and braces).
- **JWT + bcrypt, one route per concern.** Deliberately small; no refresh tokens (see not-built).

## Not built, and why
- **OCR / scanned PDFs** — pure text+table extraction only. Scanned PDFs return a clear "no extractable text" error instead of silently indexing garbage. Real OCR (Tesseract/cloud) is a separate work item.
- **Streaming responses** — non-streaming keeps citations simple; streaming is cosmetic, not correctness.
- **DOCX support** — PDF was named explicitly by users; DOCX is easy to add later with a second parser behind the same ingest interface.
- **Refresh tokens / password reset / email verification** — security polish that doesn't change product correctness for a 48-hour demo; noted as pre-production work.
- **Re-ranking, hybrid search (BM25 + vectors), query rewriting** — the single-embedding cosine retrieval is the weakest technical link for hard queries, but adds two moving parts; the score floor plus honest refusal covers the worst failure mode.
- **Background job queue for indexing** — indexing is inline (may take a few seconds for large PDFs). Fine at this scale; a queue is the first thing I'd add if uploads feel slow.

## Biggest risks in this product
1. **Extraction quality is the real product.** If pdf-parse misses a table column or misreads a layout, the answer is wrong *with a confident citation*. Retrieval and generation can't fix a bad ingest. Mitigation to build first: per-page rendered preview of the cited page so users can verify.
2. **Hallucinated or mis-attributed citations.** The prompt requires citations, but the model can still cite `[1]` for a claim not in chunk 1. A verification pass (check each citation string-overlaps its snippet) would make trust real, not decorative.
3. **Privacy boundary depends on code discipline.** One forgotten `user_id` filter is a leak. The schema forces scoping in every query today, but an integration test suite asserting cross-user isolation is needed before real users.
4. **Semantic retrieval misses keyword-exact needs** (e.g., contract clause numbers). Hybrid search would fix this class of failure.
5. **Cost/latency per question** (one embedding call + one LLM call) is fine now, but caching and smaller context windows matter at scale.

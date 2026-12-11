import { Router } from 'express';
import { nanoid } from 'nanoid';
import { db } from '../lib/db';
import { requireAuth, type AuthedRequest } from '../middleware/auth';
import { embed, chat, cosine } from '../lib/llm';

export const chatRouter = Router();

const SYSTEM = `You answer questions strictly using the provided context excerpts from the user's documents.
Rules:
- Cite every claim with the source labels given, e.g. [1], [2].
- If the context does not contain the answer, say "I could not find this in your documents." and stop. Never guess or use outside knowledge.
- If the excerpts are ambiguous, say so and ask a clarifying question.
- Quote numbers, dates and names exactly as they appear in the context.`;

interface Hit {
  documentId: string;
  title: string;
  version: number;
  page: number | null;
  content: string;
  score: number;
}

chatRouter.post('/', requireAuth, async (req, res) => {
  const { userId } = req as AuthedRequest;
  const question = String(req.body?.question || '').trim();
  const documentId = req.body?.documentId ? String(req.body.documentId) : null;
  const history = Array.isArray(req.body?.history)
    ? (req.body.history as { role: 'user' | 'assistant'; content: string }[]).slice(-8)
    : [];

  if (!question) {
    res.status(400).json({ error: 'Question is required' });
    return;
  }

  try {
    const [queryVec] = await embed([question]);

    // Only retrieve chunks belonging to the *active* version of each document
    const rows = db
      .prepare(
        `SELECT c.document_id, c.page, c.content, c.embedding, d.title, v.version
         FROM chunks c
         JOIN documents d ON d.id = c.document_id
         JOIN doc_versions v ON v.id = c.version_id AND v.active = 1
         WHERE c.user_id = ? ${documentId ? 'AND c.document_id = ?' : ''}`
      )
      .all(...(documentId ? [userId, documentId] : [userId])) as {
      document_id: string;
      page: number | null;
      content: string;
      embedding: Buffer;
      title: string;
      version: number;
    }[];

    const hits: Hit[] = rows
      .map((r) => ({
        documentId: r.document_id,
        title: r.title,
        version: r.version,
        page: r.page,
        content: r.content,
        score: cosine(queryVec, Array.from(new Float32Array(r.embedding.buffer))),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 8);

    // Low floor: embedding-3-small cosines for related text often sit at 0.2-0.4.
    // Anything above this is passed to the LLM, which is instructed to say
    // "not found" if the excerpts don't actually answer the question.
    const usable = hits.filter((h) => h.score > 0.18);

    if (usable.length === 0) {
      const answer =
        'I could not find this in your documents. Please try rephrasing, or check that the right document is uploaded.';
      db.prepare('INSERT INTO messages (id, user_id, document_id, role, content) VALUES (?, ?, ?, ?, ?)').run(
        nanoid(), userId, documentId, 'assistant', answer
      );
      db.prepare('INSERT INTO messages (id, user_id, document_id, role, content) VALUES (?, ?, ?, ?, ?)').run(
        nanoid(), userId, documentId, 'user', question
      );
      res.json({ answer, citations: [] });
      return;
    }

    const context = usable
      .map(
        (h, i) =>
          `[${i + 1}] (source: "${h.title}" v${h.version}, page ${h.page ?? '?'})\n${h.content}`
      )
      .join('\n\n---\n\n');

    const answer = await chat(SYSTEM, [
      ...history,
      {
        role: 'user',
        content: `Context excerpts from my documents:\n\n${context}\n\nQuestion: ${question}`,
      },
    ]);

    const citations = usable.map((h, i) => ({
      label: i + 1,
      title: h.title,
      version: h.version,
      page: h.page,
      snippet: h.content.slice(0, 240),
      score: Number(h.score.toFixed(3)),
    }));

    db.prepare('INSERT INTO messages (id, user_id, document_id, role, content) VALUES (?, ?, ?, ?, ?)').run(
      nanoid(), userId, documentId, 'user', question
    );
    db.prepare(
      'INSERT INTO messages (id, user_id, document_id, role, content, citations) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(nanoid(), userId, documentId, 'assistant', answer, JSON.stringify(citations));

    res.json({ answer, citations });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Chat failed' });
  }
});

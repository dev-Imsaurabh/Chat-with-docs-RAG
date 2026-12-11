import { Router } from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { nanoid } from 'nanoid';
import { db } from '../lib/db';
import { config } from '../lib/config';
import { requireAuth, type AuthedRequest } from '../middleware/auth';
import { extractPdf, extractPlainText, chunkPages } from '../lib/ingest';
import { embed } from '../lib/llm';

export const docsRouter = Router();

const upload = multer({
  dest: config.uploadDir,
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = ['.pdf', '.txt', '.md'].includes(path.extname(file.originalname).toLowerCase());
    cb(null, ok);
  },
});

function pack(vec: number[]): Buffer {
  return Buffer.from(new Float32Array(vec).buffer);
}

docsRouter.get('/', requireAuth, (req, res) => {
  const { userId } = req as AuthedRequest;
  const docs = db
    .prepare(
      `SELECT d.id, d.title, d.latest_version, d.created_at,
        (SELECT COUNT(*) FROM chunks c JOIN doc_versions v ON c.version_id = v.id
          WHERE v.document_id = d.id AND v.active = 1) AS indexed_chunks
      FROM documents d WHERE d.user_id = ? ORDER BY d.created_at DESC`
    )
    .all(userId);
  res.json(docs);
});

docsRouter.post('/upload', requireAuth, upload.single('file'), async (req, res) => {
  const { userId } = req as AuthedRequest;
  const file = req.file;
  if (!file) {
    res.status(400).json({ error: 'No file uploaded' });
    return;
  }
  const title = (req.body?.title as string) || file.originalname;
  const replace = req.body?.replace === 'true' || req.body?.replace === '1';

  try {
    const buffer = fs.readFileSync(file.path);
    const ext = path.extname(file.originalname).toLowerCase();
    const pages = ext === '.pdf' ? await extractPdf(buffer) : extractPlainText(buffer);
    const chunks = chunkPages(pages);
    if (chunks.length === 0) throw new Error('No extractable text found in document');

    // Embed BEFORE persisting so a failed LLM call leaves no partial document
    const embeddings = await embed(chunks.map((c) => c.content));

    // Deactivate prior versions if this is a new version of the same title
    const existing = db
      .prepare('SELECT id, latest_version FROM documents WHERE user_id = ? AND title = ?')
      .get(userId, title) as { id: string; latest_version: number } | undefined;

    let docId: string;
    let version: number;
    if (existing && replace) {
      docId = existing.id;
      version = existing.latest_version + 1;
      // hard-remove old version's chunks + file so stale content can never answer
      const oldVersions = db
        .prepare('SELECT id, file_path FROM doc_versions WHERE document_id = ?')
        .all(docId) as { id: string; file_path: string }[];
      db.prepare('DELETE FROM chunks WHERE document_id = ?').run(docId);
      db.prepare('DELETE FROM doc_versions WHERE document_id = ?').run(docId);
      for (const v of oldVersions) fs.rm(v.file_path, { force: true }, () => {});
    } else if (existing && !replace) {
      res.status(409).json({
        error: `A document titled "${title}" already exists. Re-upload with "Replace existing" checked to create version ${(existing.latest_version + 1)}.`,
      });
      fs.rm(file.path, { force: true }, () => {});
      return;
    } else {
      docId = nanoid();
      version = 1;
      db.prepare('INSERT INTO documents (id, user_id, title, latest_version) VALUES (?, ?, ?, 1)').run(
        docId,
        userId,
        title
      );
    }

    const versionId = nanoid();
    db.prepare(
      `INSERT INTO doc_versions (id, document_id, user_id, version, file_path, file_name, mime_type, size_bytes, active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
    ).run(versionId, docId, userId, version, file.path, file.originalname, file.mimetype, file.size);

    const insert = db.prepare(
      'INSERT INTO chunks (id, version_id, user_id, document_id, seq, page, content, embedding) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    const tx = db.transaction(() => {
      chunks.forEach((c, i) => {
        insert.run(nanoid(), versionId, userId, docId, i, c.page, c.content, pack(embeddings[i]));
      });
    });
    tx();

    res.json({ documentId: docId, version, chunksIndexed: chunks.length, pages: pages.length });
  } catch (err) {
    fs.rm(file.path, { force: true }, () => {});
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to process file' });
  }
});

docsRouter.delete('/:id', requireAuth, (req, res) => {
  const { userId } = req as AuthedRequest;
  const doc = db
    .prepare('SELECT id FROM documents WHERE id = ? AND user_id = ?')
    .get(req.params.id, userId);
  if (!doc) {
    res.status(404).json({ error: 'Document not found' });
    return;
  }
  const versions = db
    .prepare('SELECT id, file_path FROM doc_versions WHERE document_id = ?')
    .all(req.params.id) as { id: string; file_path: string }[];
  db.prepare('DELETE FROM chunks WHERE document_id = ?').run(req.params.id);
  db.prepare('DELETE FROM doc_versions WHERE document_id = ?').run(req.params.id);
  db.prepare('DELETE FROM documents WHERE id = ?').run(req.params.id);
  db.prepare('DELETE FROM messages WHERE document_id = ?').run(req.params.id);
  for (const v of versions) fs.rm(v.file_path, { force: true }, () => {});
  res.json({ ok: true });
});

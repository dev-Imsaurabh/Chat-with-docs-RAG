import 'dotenv/config';
import { embed, cosine } from '../src/lib/llm';
import Database from 'better-sqlite3';

(async () => {
  const db = new Database('data.db');
  const [q] = await embed([process.argv[2] || 'what is the task?']);
  for (const r of db.prepare('SELECT seq, page, content, embedding FROM chunks').all() as any[]) {
    const v = Array.from(new Float32Array(r.embedding.buffer));
    console.log(`chunk ${r.seq} (p${r.page}) score=${cosine(q, v).toFixed(3)} :: ${r.content.slice(0, 60).replace(/\n/g, ' ')}`);
  }
})();

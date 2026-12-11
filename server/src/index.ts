import express from 'express';
import cors from 'cors';
import { config } from './lib/config';
import { authRouter } from './routes/auth';
import { docsRouter } from './routes/documents';
import { chatRouter } from './routes/chat';

const app = express();
app.use(cors());
app.use(express.json());

app.get('/health', (_req, res) => res.json({ ok: true }));
app.use('/api/auth', authRouter);
app.use('/api/docs', docsRouter);
app.use('/api/chat', chatRouter);

app.listen(config.port, () => {
  console.log(`API listening on http://localhost:${config.port}`);
});

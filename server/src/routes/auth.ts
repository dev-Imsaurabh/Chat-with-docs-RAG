import { Router, type Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { nanoid } from 'nanoid';
import { db } from '../lib/db';
import { config } from '../lib/config';
import { requireAuth, type AuthedRequest } from '../middleware/auth';

export const authRouter = Router();

const creds = z.object({ email: z.string().email(), password: z.string().min(8) });

function send(res: Response, userId: string) {
  const token = jwt.sign({ sub: userId }, config.jwtSecret, { expiresIn: '7d' });
  res.json({ token, userId });
}

authRouter.post('/signup', (req, res) => {
  const parsed = creds.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid email and password (min 8 chars) required' });
    return;
  }
  const { email, password } = parsed.data;
  const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(email.toLowerCase());
  if (exists) {
    res.status(409).json({ error: 'Email already registered' });
    return;
  }
  const id = nanoid();
  db.prepare('INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)').run(
    id,
    email.toLowerCase(),
    bcrypt.hashSync(password, 10)
  );
  send(res, id);
});

authRouter.post('/login', (req, res) => {
  const parsed = creds.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid input' });
    return;
  }
  const user = db
    .prepare('SELECT id, password_hash FROM users WHERE email = ?')
    .get(parsed.data.email.toLowerCase()) as { id: string; password_hash: string } | undefined;
  if (!user || !bcrypt.compareSync(parsed.data.password, user.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password' });
    return;
  }
  send(res, user.id);
});

authRouter.get('/me', requireAuth, (req, res) => {
  const { userId } = req as AuthedRequest;
  const user = db.prepare('SELECT id, email FROM users WHERE id = ?').get(userId);
  res.json(user);
});

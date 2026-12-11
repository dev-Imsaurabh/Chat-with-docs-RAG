import { Router, type Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { nanoid } from 'nanoid';
import { db } from '../lib/db';
import { config } from '../lib/config';
import { requireAuth, type AuthedRequest } from '../middleware/auth';

export const authRouter = Router();

const signupCreds = z.object({
  email: z.string().email('Please enter a valid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});
const loginCreds = z.object({
  email: z.string().email('Please enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

function firstError(err: z.ZodError): string {
  return err.issues[0]?.message || 'Invalid input';
}

function send(res: Response, userId: string) {
  const token = jwt.sign({ sub: userId }, config.jwtSecret, { expiresIn: '7d' });
  res.json({ token, userId });
}

authRouter.post('/signup', (req, res) => {
  const parsed = signupCreds.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: firstError(parsed.error) });
    return;
  }
  const { email, password } = parsed.data;
  const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(email.toLowerCase());
  if (exists) {
    res.status(409).json({ error: 'An account with this email already exists. Try logging in instead.' });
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
  const parsed = loginCreds.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: firstError(parsed.error) });
    return;
  }
  const user = db
    .prepare('SELECT id, password_hash FROM users WHERE email = ?')
    .get(parsed.data.email.toLowerCase()) as { id: string; password_hash: string } | undefined;
  if (!user || !bcrypt.compareSync(parsed.data.password, user.password_hash)) {
    res.status(401).json({ error: 'No account matches this email and password. Create an account if you are new.' });
    return;
  }
  send(res, user.id);
});

authRouter.get('/me', requireAuth, (req, res) => {
  const { userId } = req as AuthedRequest;
  const user = db.prepare('SELECT id, email FROM users WHERE id = ?').get(userId);
  res.json(user);
});

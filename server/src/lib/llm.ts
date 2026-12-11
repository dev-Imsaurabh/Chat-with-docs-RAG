import OpenAI from 'openai';
import { config } from './config';

let _client: OpenAI | null = null;

/** Lazy OpenRouter client so the server can boot (auth/health) without a key. */
export function getClient(): OpenAI {
  if (!_client) {
    _client = new OpenAI({
      apiKey: config.openrouter.apiKey || 'missing-key',
      baseURL: config.openrouter.baseUrl,
      defaultHeaders: {
        'HTTP-Referer': 'http://localhost:3000',
        'X-Title': 'ViralLens',
      },
    });
  }
  return _client;
}

export async function embed(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  if (!config.openrouter.apiKey) throw new Error('OPENROUTER_API_KEY is not configured');
  const res = await getClient().embeddings.create({
    model: config.openrouter.embeddingModel,
    input: texts,
  });
  return res.data.map((d) => d.embedding as number[]);
}

export function cosine(a: number[], b: number[]): number {
  let dot = 0,
    na = 0,
    nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) || 1);
}

export async function chat(
  system: string,
  messages: { role: 'user' | 'assistant'; content: string }[]
): Promise<string> {
  if (!config.openrouter.apiKey) throw new Error('OPENROUTER_API_KEY is not configured');
  const res = await getClient().chat.completions.create({
    model: config.openrouter.chatModel,
    messages: [{ role: 'system', content: system }, ...messages],
    temperature: 0,
  });
  return res.choices[0]?.message?.content?.trim() || '';
}

export { getClient as client };

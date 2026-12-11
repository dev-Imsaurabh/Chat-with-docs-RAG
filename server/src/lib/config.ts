import 'dotenv/config';

export const config = {
  port: Number(process.env.PORT || 4000),
  jwtSecret: process.env.JWT_SECRET || 'dev-secret-change-me',
  openrouter: {
    apiKey: process.env.OPENROUTER_API_KEY || '',
    baseUrl: process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1',
    chatModel: process.env.OPENROUTER_CHAT_MODEL || 'anthropic/claude-3.5-haiku',
    embeddingModel:
      process.env.OPENROUTER_EMBEDDING_MODEL || 'openai/text-embedding-3-small',
  },
  uploadDir: process.env.UPLOAD_DIR || 'uploads',
  dbFile: process.env.DB_FILE || 'data.db',
};

if (!config.openrouter.apiKey) {
  console.warn('[config] OPENROUTER_API_KEY is not set — LLM features will fail.');
}

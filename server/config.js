import dotenv from 'dotenv';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const envPath = path.join(rootDir, '.env');

if (fs.existsSync(envPath)) {
  dotenv.config({ path: envPath });
} else {
  dotenv.config();
}

const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(rootDir, 'data');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DEFAULT_PROVIDER_MODELS = {
  gemini: 'gemini-3.5-flash-lite',
  openai: 'gpt-4o-mini',
  anthropic: 'claude-3-5-haiku-latest',
  deterministic: 'uc_rule_engine_v3',
};

function resolveAiProvider(env) {
  const explicit = String(env.AI_PROVIDER || '').trim().toLowerCase();
  if (explicit) return explicit;
  if (env.GEMINI_API_KEY) return 'gemini';
  if (env.OPENAI_API_KEY) return 'openai';
  if (env.ANTHROPIC_API_KEY) return 'anthropic';
  return 'deterministic';
}

export function getConfig() {
  const aiProvider = resolveAiProvider(process.env);
  const resolvedModel =
    String(process.env.AI_MODEL || '').trim() ||
    DEFAULT_PROVIDER_MODELS[aiProvider] ||
    DEFAULT_PROVIDER_MODELS.deterministic;

  return {
    port: parseInt(process.env.PORT || '3001', 10),
    rootDir,
    dataDir: DATA_DIR,
    ai: {
      provider: aiProvider,
      model: resolvedModel,
      geminiKey: process.env.GEMINI_API_KEY || '',
      openaiKey: process.env.OPENAI_API_KEY || '',
      anthropicKey: process.env.ANTHROPIC_API_KEY || '',
    },
    connectors: {
      youtube: {
        apiKey: process.env.YOUTUBE_API_KEY || '',
      },
      reddit: {
        clientId: process.env.REDDIT_CLIENT_ID || '',
        clientSecret: process.env.REDDIT_CLIENT_SECRET || '',
        userAgent: process.env.REDDIT_USER_AGENT || 'UC-Discovery-Engine/1.0',
      },
      x: {
        bearerToken: process.env.X_BEARER_TOKEN || '',
      },
      webSearch: {
        provider: process.env.WEB_SEARCH_PROVIDER || 'public_url_fetch',
        tavilyKey: process.env.TAVILY_API_KEY || '',
        serpApiKey: process.env.SERPAPI_API_KEY || '',
        braveKey: process.env.BRAVE_SEARCH_API_KEY || '',
      },
    },
  };
}

/**
 * Returns non-sensitive operational status without exposing any API keys or secrets.
 */
export function getPublicConfig(llmRuntimeStatus = null) {
  const cfg = getConfig();
  const keyConfigured =
    (cfg.ai.provider === 'gemini' && Boolean(cfg.ai.geminiKey)) ||
    (cfg.ai.provider === 'openai' && Boolean(cfg.ai.openaiKey)) ||
    (cfg.ai.provider === 'anthropic' && Boolean(cfg.ai.anthropicKey));

  const isVerifiedLive = Boolean(llmRuntimeStatus?.verified && llmRuntimeStatus?.provider && llmRuntimeStatus.provider !== 'deterministic');

  return {
    port: cfg.port,
    classification_engine: {
      mode: isVerifiedLive ? 'llm' : 'deterministic',
      provider: isVerifiedLive ? llmRuntimeStatus.provider : 'deterministic',
      model: isVerifiedLive ? llmRuntimeStatus.model : DEFAULT_PROVIDER_MODELS.deterministic,
      configured_provider: keyConfigured ? cfg.ai.provider : 'deterministic',
      configured_model: keyConfigured ? cfg.ai.model : DEFAULT_PROVIDER_MODELS.deterministic,
      key_configured: keyConfigured,
      verified: isVerifiedLive,
      last_success_at: llmRuntimeStatus?.last_success_at || null,
      last_error: llmRuntimeStatus?.last_error || null,
    },
    connectors: {
      apple_app_store: { operational: true },
      google_play_store: { operational: true },
      public_articles: { operational: true },
      youtube: {
        operational: Boolean(cfg.connectors.youtube.apiKey),
        requires_configuration: !cfg.connectors.youtube.apiKey,
      },
    },
  };
}

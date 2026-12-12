import { getConfig } from '../config.js';

export const DEFAULT_MODELS = {
  gemini: 'gemini-3.5-flash-lite',
  openai: 'gpt-4o-mini',
  anthropic: 'claude-3-5-haiku-latest',
};

const TRANSIENT_STATUS_CODES = new Set([408, 429, 500, 502, 503, 504]);
const RETRY_DELAYS_MS = [1200, 2500, 5000];

const runtimeStatus = {
  verified: false,
  provider: null,
  model: null,
  last_success_at: null,
  last_error: null,
  last_error_at: null,
  attempts: 0,
  successes: 0,
  failures: 0,
  retries_used: 0,
};

export function getLlmRuntimeStatus() {
  return { ...runtimeStatus };
}

export function resetLlmRuntimeStatus() {
  runtimeStatus.verified = false;
  runtimeStatus.provider = null;
  runtimeStatus.model = null;
  runtimeStatus.last_success_at = null;
  runtimeStatus.last_error = null;
  runtimeStatus.last_error_at = null;
  runtimeStatus.attempts = 0;
  runtimeStatus.successes = 0;
  runtimeStatus.failures = 0;
  runtimeStatus.retries_used = 0;
}

function sanitizeErrorText(text, secrets = []) {
  let clean = String(text || '');
  for (const s of secrets) {
    if (s && s.length >= 6) {
      clean = clean.split(s).join('[REDACTED_KEY]');
    }
  }
  return clean;
}

function stripJsonFences(text) {
  const trimmed = String(text || '').trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

function extractGeminiText(data) {
  const parts = data?.candidates?.[0]?.content?.parts || [];
  return parts
    .filter(p => typeof p?.text === 'string' && !p.thought)
    .map(p => p.text)
    .join('\n')
    .trim();
}

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

function isTransientNetworkError(err) {
  const msg = String(err?.message || '').toLowerCase();
  return (
    err?.name === 'AbortError' ||
    msg.includes('timed out') ||
    msg.includes('fetch failed') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout') ||
    msg.includes('socket') ||
    msg.includes('network')
  );
}

export async function callConfiguredLlm({
  systemPrompt,
  userPrompt,
  expectJson = true,
  timeoutMs = 35000,
  maxRetries = 3,
}) {
  const cfg = getConfig();
  const provider = cfg.ai.provider;
  const secrets = [cfg.ai.geminiKey, cfg.ai.openaiKey, cfg.ai.anthropicKey];

  if (!provider || provider === 'deterministic') {
    return { ok: false, provider: 'deterministic', error: 'No external LLM provider configured' };
  }

  const resolveKeyAndModel = () => {
    if (provider === 'gemini') {
      return { apiKey: cfg.ai.geminiKey, model: cfg.ai.model || DEFAULT_MODELS.gemini, envName: 'GEMINI_API_KEY' };
    }
    if (provider === 'openai') {
      return { apiKey: cfg.ai.openaiKey, model: cfg.ai.model || DEFAULT_MODELS.openai, envName: 'OPENAI_API_KEY' };
    }
    if (provider === 'anthropic') {
      return { apiKey: cfg.ai.anthropicKey, model: cfg.ai.model || DEFAULT_MODELS.anthropic, envName: 'ANTHROPIC_API_KEY' };
    }
    return { apiKey: '', model: '', envName: 'AI_PROVIDER' };
  };

  const { apiKey, model, envName } = resolveKeyAndModel();
  if (!model) {
    return { ok: false, provider, error: `Unsupported AI provider: ${provider}` };
  }
  if (!apiKey) {
    const err = `${envName} is not configured`;
    runtimeStatus.last_error = err;
    runtimeStatus.last_error_at = new Date().toISOString();
    return { ok: false, provider, model, error: err };
  }

  let lastError = 'Unknown LLM error';

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    runtimeStatus.attempts++;
    if (attempt > 0) {
      runtimeStatus.retries_used++;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      let res;
      if (provider === 'gemini') {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
        const body = {
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: {
            temperature: 0.1,
            ...(expectJson ? { responseMimeType: 'application/json' } : {}),
          },
        };
        res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
      } else if (provider === 'openai') {
        res = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            temperature: 0.1,
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: userPrompt },
            ],
            ...(expectJson ? { response_format: { type: 'json_object' } } : {}),
          }),
          signal: controller.signal,
        });
      } else if (provider === 'anthropic') {
        res = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model,
            max_tokens: 4096,
            temperature: 0.1,
            system: systemPrompt,
            messages: [{ role: 'user', content: userPrompt }],
          }),
          signal: controller.signal,
        });
      }

      if (!res.ok) {
        const rawErr = await res.text();
        lastError = sanitizeErrorText(`${provider} HTTP ${res.status}: ${rawErr.slice(0, 260)}`, secrets);
        if (TRANSIENT_STATUS_CODES.has(res.status) && attempt < maxRetries) {
          const retryAfterSec = parseInt(res.headers.get('retry-after') || '', 10);
          const delayMs = Number.isFinite(retryAfterSec) && retryAfterSec > 0
            ? Math.min(retryAfterSec * 1000, 15000)
            : RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)];
          await sleep(delayMs);
          continue;
        }
        break;
      }

      const data = await res.json();
      const rawText = provider === 'gemini'
        ? extractGeminiText(data)
        : provider === 'openai'
          ? (data.choices?.[0]?.message?.content || '')
          : (data.content?.[0]?.text || '');

      if (!rawText) {
        const finishReason = data?.candidates?.[0]?.finishReason || 'empty_response';
        lastError = `${provider} returned empty output (${finishReason})`;
        if (attempt < maxRetries) {
          await sleep(RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)]);
          continue;
        }
        break;
      }

      let parsed = rawText;
      if (expectJson) {
        try {
          parsed = JSON.parse(stripJsonFences(rawText));
        } catch (parseErr) {
          lastError = `${provider} returned invalid JSON: ${parseErr.message}`;
          if (attempt < maxRetries) {
            await sleep(RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)]);
            continue;
          }
          break;
        }
      }

      runtimeStatus.verified = true;
      runtimeStatus.provider = provider;
      runtimeStatus.model = model;
      runtimeStatus.last_success_at = new Date().toISOString();
      runtimeStatus.successes++;
      runtimeStatus.last_error = null;

      return {
        ok: true,
        provider,
        model,
        data: parsed,
        rawText,
        retries: attempt,
      };
    } catch (err) {
      lastError = sanitizeErrorText(err.name === 'AbortError' ? 'LLM request timed out' : err.message, secrets);
      if (isTransientNetworkError(err) && attempt < maxRetries) {
        await sleep(RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)]);
        continue;
      }
      break;
    } finally {
      clearTimeout(timer);
    }
  }

  runtimeStatus.failures++;
  runtimeStatus.last_error = lastError;
  runtimeStatus.last_error_at = new Date().toISOString();
  return { ok: false, provider, model, error: lastError };
}

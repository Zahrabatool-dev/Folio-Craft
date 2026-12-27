// utils/aiImprove.js - AI text improvement (Phase 3).
// Pure validation/prompt/response-parsing helpers + provider fetch wrappers
// with an injectable fetchImpl for tests. Keys come only from env vars and
// are sent in Authorization/x-goog-api-key headers (never in URLs, never
// logged, never returned to the client).
//
// Provider priority is Gemini, then Groq, then OpenRouter. Only providers
// with a configured key are tried; a retryable upstream failure (network,
// timeout, empty reply, HTTP 429 or 5xx) falls through to the next key.

const KINDS = ['bio', 'project'];
const LENGTHS = ['short', 'medium'];
const MIN_TEXT = 10;
const MAX_TEXT = 3000;
const MAX_TITLE = 150;
const DEFAULT_MODEL = 'gemini-2.0-flash';
const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b';
const DEFAULT_OPENROUTER_MODEL = 'openai/gpt-oss-120b:free';
const PROVIDER_ORDER = ['gemini', 'groq', 'openrouter'];

function validateImproveInput(body) {
  const { kind, text, title, length } = body || {};
  if (!KINDS.includes(kind)) {
    return { ok: false, error: "kind must be 'bio' or 'project'." };
  }
  if (typeof text !== 'string' || text.trim().length < MIN_TEXT) {
    return { ok: false, error: `text is required (at least ${MIN_TEXT} characters).` };
  }
  if (text.trim().length > MAX_TEXT) {
    return { ok: false, error: `text must be ${MAX_TEXT} characters or fewer.` };
  }
  if (title !== undefined && (typeof title !== 'string' || title.length > MAX_TITLE)) {
    return { ok: false, error: `title must be a string of ${MAX_TITLE} characters or fewer.` };
  }
  if (length !== undefined && !LENGTHS.includes(length)) {
    return { ok: false, error: "length must be 'short' or 'medium'." };
  }
  return {
    ok: true,
    value: {
      kind,
      text: text.trim(),
      title: typeof title === 'string' ? title.trim() : '',
      length: length || 'medium',
    },
  };
}

function buildPrompt({ kind, text, title, length }) {
  const what = kind === 'bio'
    ? 'a professional portfolio bio (first person)'
    : `a professional portfolio project description${title ? ` for the project "${title}"` : ''}`;
  const size = length === 'short'
    ? 'Keep it short: 1-2 sentences, under 60 words.'
    : 'Keep it medium length: 3-5 sentences, under 140 words.';
  return [
    `Rewrite the text below as ${what}.`,
    'Rules:',
    '- Keep only facts already present in the original text. Do not invent',
    '  skills, employers, numbers, metrics, or achievements.',
    '- Professional, clear, natural tone. Fix grammar and flow.',
    `- ${size}`,
    '- Reply with the rewritten text only: plain text, no markdown, no',
    '  quotes, no preamble, no explanation.',
    '',
    'Original text:',
    '"""',
    text,
    '"""',
  ].join('\n');
}

// Extract the model's plain-text reply from a generateContent response.
// Returns '' for empty/blocked/malformed responses.
function parseGeminiResponse(data) {
  const parts = data
    && data.candidates
    && data.candidates[0]
    && data.candidates[0].content
    && data.candidates[0].content.parts;
  if (!Array.isArray(parts)) return '';
  let text = parts.map((p) => (p && typeof p.text === 'string' ? p.text : '')).join('').trim();
  // Strip accidental markdown fences / wrapping quotes despite instructions.
  text = text.replace(/^```(?:\w+)?\s*/i, '').replace(/\s*```$/, '').trim();
  if (text.length > 1
    && ((text.startsWith('"') && text.endsWith('"'))
      || (text.startsWith('“') && text.endsWith('”')))) {
    text = text.slice(1, -1).trim();
  }
  return text.slice(0, 4000);
}

function aiError(status, code, message) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

function resolveModel(env = process.env) {
  const model = typeof env.GEMINI_MODEL === 'string' ? env.GEMINI_MODEL.trim() : '';
  // Model names go into the URL path; only allow safe characters.
  return /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,80}$/.test(model) ? model : DEFAULT_MODEL;
}


function cleanTextReply(text) {
  let out = String(text || '').trim();
  out = out.replace(/^```(?:\w+)?\s*/i, '').replace(/\s*```$/, '').trim();
  if (out.length > 1
    && ((out.startsWith('"') && out.endsWith('"'))
      || (out.startsWith('“') && out.endsWith('”')))) {
    out = out.slice(1, -1).trim();
  }
  return out.slice(0, 4000);
}

// OpenAI-compatible chat-completions reply (Groq + OpenRouter). Some
// reasoning models may put text in `reasoning`; only the final `content`
// is a user-facing rewrite, so reasoning is deliberately ignored.
function parseChatResponse(data) {
  const content = data
    && data.choices
    && data.choices[0]
    && data.choices[0].message
    && data.choices[0].message.content;
  if (typeof content === 'string') return cleanTextReply(content);
  if (Array.isArray(content)) {
    return cleanTextReply(content
      .map((part) => (part && typeof part.text === 'string' ? part.text : ''))
      .join(''));
  }
  return '';
}

function resolveProviderModel(provider, env = process.env) {
  const config = {
    gemini: ['GEMINI_MODEL', DEFAULT_MODEL],
    groq: ['GROQ_MODEL', DEFAULT_GROQ_MODEL],
    openrouter: ['OPENROUTER_MODEL', DEFAULT_OPENROUTER_MODEL],
  }[provider];
  if (!config) return '';
  const [envName, fallback] = config;
  const model = typeof env[envName] === 'string' ? env[envName].trim() : '';
  // Gemini model names go into a URL path. Groq/OpenRouter models go in a
  // JSON body, but the same conservative allowlist prevents surprises.
  // OpenRouter free variants legitimately end in ":free".
  const pattern = provider === 'openrouter'
    ? /^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,100}(?::free)?$/
    : /^[a-zA-Z0-9][a-zA-Z0-9._/-]{0,100}$/;
  return pattern.test(model) && !model.includes('..') ? model : fallback;
}

function configuredProviders(env = process.env) {
  const keys = {
    gemini: env.GEMINI_API_KEY,
    groq: env.GROQ_API_KEY,
    openrouter: env.OPENROUTER_API_KEY,
  };
  return PROVIDER_ORDER
    .filter((provider) => typeof keys[provider] === 'string' && keys[provider].trim())
    .map((provider) => ({
      provider,
      apiKey: keys[provider].trim(),
      model: resolveProviderModel(provider, env),
    }));
}

function providerRequest(provider, apiKey, model, input) {
  const prompt = buildPrompt(input);
  const maxTokens = input.length === 'short' ? 256 : 512;
  if (provider === 'gemini') {
    return {
      url: 'https://generativelanguage.googleapis.com/v1beta/models/'
        + `${encodeURIComponent(model)}:generateContent`,
      options: {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.4, maxOutputTokens: maxTokens },
        }),
      },
      parse: parseGeminiResponse,
    };
  }

  const isGroq = provider === 'groq';
  return {
    url: isGroq
      ? 'https://api.groq.com/openai/v1/chat/completions'
      : 'https://openrouter.ai/api/v1/chat/completions',
    options: {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        ...(isGroq ? {} : {
          // Optional OpenRouter attribution headers; no user data.
          'HTTP-Referer': 'https://folio-craft-6frg.vercel.app',
          'X-Title': 'FolioCraft',
        }),
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.4,
        max_tokens: maxTokens,
      }),
    },
    parse: parseChatResponse,
  };
}

async function callProvider({ provider, apiKey, model }, input, fetchImpl, timeoutMs) {
  const request = providerRequest(provider, apiKey, model, input);
  let res;
  try {
    res = await fetchImpl(request.url, {
      ...request.options,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    const err = aiError(502, 'AI_UPSTREAM_ERROR',
      'AI service could not be reached. Please try again.');
    err.retryable = true;
    throw err;
  }
  if (!res.ok) {
    // Never forward the upstream body (it may echo request details).
    const err = aiError(502, 'AI_UPSTREAM_ERROR',
      'AI service request failed. Please try again.');
    err.retryable = res.status === 429 || res.status >= 500;
    err.upstreamStatus = res.status;
    throw err;
  }
  const data = await res.json().catch(() => null);
  const text = request.parse(data);
  if (!text) {
    const err = aiError(502, 'AI_EMPTY_RESPONSE',
      'AI service returned no text. Please try again.');
    err.retryable = true;
    throw err;
  }
  return text;
}

// Throws errors carrying .status/.code for the route: 501 when no API key
// is configured, 502 on any upstream failure/timeout/empty reply.
async function improveText(input, {
  env = process.env, fetchImpl = fetch, timeoutMs = 20000,
} = {}) {
  const providers = configuredProviders(env);
  if (!providers.length) {
    throw aiError(501, 'AI_NOT_CONFIGURED', 'AI improvement is not configured.');
  }

  let lastError;
  for (const provider of providers) {
    try {
      const text = await callProvider(provider, input, fetchImpl, timeoutMs);
      return { kind: input.kind, text };
    } catch (error) {
      lastError = error;
      // A bad key/model (4xx other than 429) will not be fixed by trying
      // the same request elsewhere in a way the user can act on, and
      // silently masking it makes configuration problems hard to find.
      // Retryable failures (429/5xx/network/empty) use the next key.
      if (!error.retryable) throw error;
    }
  }
  throw lastError;
}

module.exports = {
  KINDS,
  LENGTHS,
  MIN_TEXT,
  MAX_TEXT,
  DEFAULT_MODEL,
  DEFAULT_GROQ_MODEL,
  DEFAULT_OPENROUTER_MODEL,
  PROVIDER_ORDER,
  validateImproveInput,
  buildPrompt,
  parseGeminiResponse,
  parseChatResponse,
  resolveModel,
  resolveProviderModel,
  configuredProviders,
  improveText,
};

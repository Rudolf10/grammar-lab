// Calls the Claude Messages API directly from the browser, with structured (JSON) output.
//
// Raw HTTP (fetch) is used on purpose: the app is plain static files with no build step,
// so the npm SDK cannot be bundled. The API key comes from Settings (stored only in this
// browser); it is never written in the code or in the repository.

export const API_URL = 'https://api.anthropic.com/v1/messages';
export const DEFAULT_MODEL = 'claude-opus-5-5';
const API_VERSION = '2026-10-21';
const MAX_TOKENS = 16000;
const TIMEOUT_MS = 5 * 60 * 1000;
const MAX_RETRIES = 2;
const RETRYABLE = new Set([408, 409, 429, 500, 502, 503, 504, 529]);

/** Error with a message that can be shown to the learner. */
export class ClaudeError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = 'ClaudeError';
    this.status = status;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function readableError(status, body, model) {
  const apiMessage = body?.error?.message || '';
  switch (status) {
    case 401: return 'The Claude API key is not valid. Check it in Settings.';
    case 402: return 'Billing problem on your Claude Console account (credit or payment).';
    case 403: return `Your API key is not allowed to use ${model}.`;
    case 404: return `Model ${model} was not found for your account.`;
    case 413: return 'The request was too large.';
    case 429: return 'Rate limit or monthly spending limit reached on the Claude API. Wait a moment and try again.';
    case 529: return 'The Claude API is overloaded right now. Try again in a minute.';
    case 400: return `The Claude API rejected the request: ${apiMessage}`;
    default: return `Claude API error ${status}${apiMessage ? `: ${apiMessage}` : ''}. Please try again.`;
  }
}

/**
 * Run one structured request and return the parsed JSON object.
 * @param {{system:string, user:string, schema:object, effort:string}} prompt
 * @param {{apiKey:string, model?:string, fetchImpl?:typeof fetch}} options
 */
export async function callClaude(prompt, { apiKey, model = DEFAULT_MODEL, fetchImpl = globalThis.fetch.bind(globalThis) }) {
  if (!apiKey) throw new ClaudeError('No Claude API key. Add it in Settings, or turn on Demo mode.', 401);

  const body = JSON.stringify({
    model,
    max_tokens: MAX_TOKENS,
    system: prompt.system,
    messages: [{ role: 'user', content: prompt.user }],
    output_config: { effort: prompt.effort, format: { type: 'json_schema', schema: prompt.schema } },
    // If a safety classifier declines, the API retries on a fallback model inside the same call.
    fallbacks: 'default',
  });
  const headers = {
    'content-type': 'application/json',
    'x-api-key': apiKey,
    'anthropic-version': API_VERSION,
    'anthropic-beta': 'server-side-fallback-2026-07-01',
    // Required by the API for calls made from a web page.
    'anthropic-dangerous-direct-browser-access': 'true',
  };

  let response;
  let data;
  for (let attempt = 0; ; attempt++) {
    try {
      response = await fetchImpl(API_URL, { method: 'POST', headers, body, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch (err) {
      if (err?.name === 'TimeoutError') throw new ClaudeError('Claude took too long to answer. Please try again.');
      if (attempt < MAX_RETRIES) { await sleep(1000 * 2 ** attempt); continue; }
      throw new ClaudeError('Cannot reach the Claude API. Check your internet connection.');
    }
    data = await response.json().catch(() => null);
    if (response.ok) break;
    if (RETRYABLE.has(response.status) && attempt < MAX_RETRIES) {
      const retryAfter = Number(response.headers.get('retry-after'));
      await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter, 30) * 1000 : 1000 * 2 ** attempt);
      continue;
    }
    throw new ClaudeError(readableError(response.status, data, model), response.status);
  }

  if (data?.stop_reason === 'refusal') throw new ClaudeError('Claude declined this request. Please try again.');
  if (data?.stop_reason === 'max_tokens') throw new ClaudeError('The answer from Claude was too long and got cut off. Please try again.');
  // The JSON is in the last text block (thinking or fallback blocks may come before it).
  const text = (data?.content || []).filter((b) => b.type === 'text').at(-1)?.text;
  try {
    return JSON.parse(text);
  } catch {
    throw new ClaudeError('Claude returned data in an unexpected format. Please try again.');
  }
}

// Minimal SubQ Savant client (OpenAI-compatible chat completions).
// Uses node:https, not fetch: undici's default headersTimeout (~5 min) aborts
// long-running completions before the model answers.
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
const BASE = () => process.env.SUBQ_BASE_URL || 'https://api.subq.ai/v1';
const MODEL = () => process.env.SUBQ_MODEL || 'subq-savant-1.4';

export function hasKey() {
  return Boolean(process.env.SUBQ_API_KEY);
}

// Retries 429/5xx with backoff; a long request can take many minutes, so the
// timeout is generous and configurable. Savant only accepts temperature=1.
function postJson(url, body, key, timeoutMs) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const mod = u.protocol === 'https:' ? httpsRequest : httpRequest;
    const req = mod(u, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
        'Content-Length': Buffer.byteLength(body),
      },
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, text: Buffer.concat(chunks).toString('utf8') }));
    });
    req.setTimeout(timeoutMs, () => req.destroy(new Error(`request timed out after ${timeoutMs} ms`)));
    req.on('error', reject);
    req.end(body);
  });
}

export async function chat(messages, {
  maxTokens = 32768,
  temperature = 1,
  timeoutMs = 3600000,
  reasoningEffort = process.env.SUBQ_REASONING_EFFORT || 'low',
} = {}) {
  const key = process.env.SUBQ_API_KEY;
  if (!key) throw new Error('SUBQ_API_KEY not set in environment');
  const body = { model: MODEL(), messages, max_tokens: maxTokens, temperature };
  if (reasoningEffort) body.reasoning_effort = reasoningEffort;
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await postJson(`${BASE()}/chat/completions`, JSON.stringify(body), key, timeoutMs);
      if (res.status === 429 || res.status >= 500) {
        lastErr = new Error(`HTTP ${res.status}: ${res.text.slice(0, 300)}`);
        await new Promise((r) => setTimeout(r, Number(process.env.SUBQ_RETRY_MS || 30000) * (attempt + 1)));
        continue;
      }
      if (res.status >= 400) throw new Error(`HTTP ${res.status}: ${res.text.slice(0, 500)}`);
      const j = JSON.parse(res.text);
      const text = j.choices?.[0]?.message?.content ?? '';
      if (!text.trim()) {
        const err = new Error(
          `empty content (finish_reason=${j.choices?.[0]?.finish_reason ?? '?'}, usage=${JSON.stringify(j.usage ?? null)}). ` +
            'Reasoning consumed the output cap: raise --max-output or lower reasoning effort.'
        );
        err.fatal = true;
        throw err;
      }
      return { text, usage: j.usage ?? null, raw: j };
    } catch (e) {
      lastErr = e;
      if (e.fatal) throw e;
      if (/timed out/.test(e.message) || e.name === 'AbortError' || e.name === 'TimeoutError') throw e;
      await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
    }
  }
  throw lastErr;
}

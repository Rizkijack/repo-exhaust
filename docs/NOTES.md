# SubQ Savant API notes (measured 2026-12-09)

Keep these in mind before changing prompts or budgets.

## Reasoning shares the output cap

Savant always reasons first, and reasoning tokens count against `max_tokens`.
A 16k cap can be consumed entirely by reasoning: `finish_reason: "length"`,
`content: null`, 0 chars of answer. Symptoms seen on the first Express run:
16384 completion tokens, all `reasoning_tokens`, empty content.

- Docs recommendation: `max_tokens` above 16,000, or omit it (input+output share the 4M window).
- `reasoning_effort` is supported: `low`, `high` (default), `max`. `none` returns 400.
  Lowering effort is the first lever, raising the cap is the second.
- `src/lib/savant.js` now defaults to 32768 and treats empty content as a fatal,
  non-retryable error with the usage attached.

## Calibration

- Token estimate is `ceil(chars/4)` in the packer. Measured actual `prompt_tokens`
  on Express: 206,060 vs 181,729 estimated = ~1.13x. Budget with ~1.15x headroom
  against the 4M window.
- Measured latency on Express (213 files, ~182k est tokens):
  audit 298s (49k cap, low effort), verify 92s.
- Repos measured: flask ~362k, express ~182k, nest ~2.55M, redis ~6.36M,
  fastapi ~5.61M, django (py only) ~4.92M, django (all) ~9.04M.

## Response shape

- `message.content` is the answer; `message.reasoning` is a separate field
  (opaque string on some responses, plain text on others).
- `usage.completion_tokens_details.reasoning_tokens` shows the split.

## Node quirk

Calling `process.exit()` while fetch sockets are still open triggered a libuv
assertion on Windows (`!(handle->flags & UV_HANDLE_CLOSING)`). The CLIs now set
`process.exitCode` and return instead.

## Very long requests (measured 2026-12-10)

- `fetch` (undici) has a ~5 minute headersTimeout: a multi-million-token completion
  can be aborted client-side (`UND_ERR_HEADERS_TIMEOUT`) while the server keeps
  working. `src/lib/savant.js` now uses `node:https` with a 1h socket timeout.
- Token limits are per minute and per model. An in-flight 4M-token request blocks a
  retry: HTTP 429 `Tokens per minute limit exceeded`. Retry backoff is
  `SUBQ_RETRY_MS` (default 30s) x attempt.
- The arrival check is conservative (docs: token limits use an estimate). Measured:
  est 3.57M (chars/4) was refused with max_tokens 32k, while est 3.16M passed and
  used **3,668,840 prompt tokens** (actual/est = 1.162). Budget ~1.25x headroom.
- Largest proven single request: 3,668,840 prompt tokens (87.5% of the 4,194,304 window),
  393s, audit of redis core C sources, coverage 456/456.
- Attempts at a ~4.0M prompt (est 3.45M) were refused at the context check or reset
  (`ECONNRESET`) twice. The 4M window is real, but practical headroom is needed.


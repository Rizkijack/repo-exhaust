# Measured results (2026-12-09 / 10, SubQ Savant)

All runs used `subq-savant-1.4` via the SubQ API. Token counts are from `usage`,
not estimates. "est" is the packer's `ceil(chars/4)` figure.

## Runs

| Run | Repo scope | Files | est tokens | actual prompt tokens | duration | findings | verify |
|---|---|---|---|---|---|---|---|
| smoke | Express (all) | 213 | 181,729 | 206,060 | 298s | 8 | 8/8 confirm, 6 new, 92s |
| demo | NestJS (all) | 2,824 | 2,550,632 | 2,719,126 | 267s | 4 | 4/4 confirm, 1 new, 2,719,497 prompt tok, 521s |
| max-context | Redis (`--ext c`, no tests) | 456 | 3,157,405 | **3,668,840** | 393s | 0 | - |

Largest proven single request: **3,668,840 prompt tokens** = 87.5% of the
4,194,304 context window. The Redis run reported coverage 456/456 files and no
authz defect it could evidence (a clean result, not a failure).

The Redis response reported `cached_tokens: 3,668,736` - nearly the whole
prompt was served from cache on that request.

## Calibration

actual / est ratio: Express 1.134, NestJS 1.066, Redis 1.162.
The API's arrival check is stricter than chars/4; budget ~1.25x headroom.

## Attempts near the 4M ceiling (all failed)

| est tokens | max_tokens | failure |
|---|---|---|
| 3,824,739 | 49,152 | HTTP 429 concurrent input tokens (alias `subq-savant-latest` shares one pool; use `subq-savant-1.4`) |
| 3,567,618 | 32,768 | HTTP 400 context_length_exceeded |
| 3,454,825 | 32,768 | UND_ERR_HEADERS_TIMEOUT (undici fetch headers timeout) |
| 3,454,825 | 32,768 | HTTP 429 tokens-per-minute (previous request still in flight) |
| 3,454,825 | 32,768 | ECONNRESET x2 (server dropped the connection) |

Lesson: the 4M window is real but practical headroom is required; 3.67M is the
largest size proven end-to-end.

## Line-number resolver

The model quotes code but miscounts lines in a raw dump. `src/lib/lines.js`
resolves each finding's line from its evidence against the real file.

Validated offline on 12 saved findings (NestJS 4 + Express 8):

- evidence resolved to a line: **12/12**
- model's own line number was correct: **6/12** (NestJS 0/4, Express 6/8)

So the resolver turned a coin-flip into an exact location every time.

## Negative control (chunked workflow)

Express, same task, same model family, forced into 29 chunks of <=8k tokens:

- 31 raw findings (no way to verify them against the whole repo)
- overlap with the whole-repo audit (same file, +/-3 lines): 7/8
- whole-repo finding never surfaced in any chunk: 1
- coverage proof: none possible

The chunked workflow can find local issues; it cannot prove coverage, cannot
deduplicate across chunks, and cannot verify its own output.

## Caveats

- Express findings are in the example apps (intentionally demo-grade code), not `lib/`.
- NestJS findings are in sample/integration code; the framework's own enforcement
  points were reviewed and described in the audit notes.
- Redis core is a mature codebase; a clean result is expected and proves absence
  only to the extent of the model's review.

# RepoExhaust

Exhaustive whole-repository audit powered by SubQ Savant's ultra-long context.

## The idea

Small-context models can only sample a repository. RepoExhaust reads ALL of it
in one request and answers with a coverage ledger: every file is accounted for,
so "nothing else exists" becomes a provable claim instead of a hope. Then a
second pass challenges its own findings before they reach the report.

## Why this needs long context

Retrieval (RAG) returns the top-k chunks that look relevant. It can find a bug,
but it can never prove its absence, and cross-file flows break at chunk
boundaries. A 4M-token context model sees the whole tree at once, which is the
only way to make coverage a verifiable property.

## Features

- one-request whole-repo packing with a per-file sha256 coverage manifest
- every skipped file/dir recorded with a reason (binary, empty, too large, excluded)
- git commit provenance of the packed tree
- token-budget guard: refuses a partial pack unless `--allow-partial`
- optional line-numbered packing (`--line-numbers`)
- task presets `authz`, `injection`, `secrets`, `trust-boundary` or free text (`--task list`)
- second-pass verification of every finding (confirm/refute/uncertain) plus a hunt for missed ones
- self-contained HTML report: severity sort + filter, verifier verdicts, coverage ledger,
  secret redaction for `secrets` runs
- line resolver: the model quotes code, the tool resolves the exact line against the real file
- chunked negative-control baseline (`scripts/negcontrol.js`)
- zero runtime dependencies

## Status

- [x] Phase 0: scaffold
- [x] Phase 1: packer + coverage manifest (`src/pack.js`)
- [x] Phase 2: audit prompt + structured findings (`src/audit.js`) - smoke: Express, 8 findings
- [x] Phase 3: verification pass (`src/verify.js`) - smoke: 8/8 confirm, 6 new
- [x] Phase 4: report generator (`src/report.js`) - `out/smoke-report/index.html`
- [x] Phase 5: demo run on a real OSS repo (NestJS: 2,824 files, 2.72M prompt tokens in ONE request, 4 findings, 4/4 verified + 1 new)
- [x] Phase 6: negative control (`scripts/negcontrol.js`) + launch post draft (`docs/LAUNCH-POST.md`)
- [x] Measured runs + caveats documented in `docs/RESULTS.md` (max proven request: 3,668,840 prompt tokens)

## Usage

```bash
# measure a repo
node src/pack.js path/to/repo --list

# pack it (coverage guard refuses partial packs by default)
node src/pack.js path/to/repo --out out --max-tokens 3000000

# pack only C sources, skip tests/vendor dirs, number the lines
node src/pack.js path/to/repo --ext c,h --exclude tests,modules --line-numbers

# run the test suite (no API key needed)
npm test

# audit with Savant (needs SUBQ_API_KEY in env; reasoning_effort via --reasoning-effort)
node src/audit.js path/to/repo --task authz --out out/audit

# verify the findings in a second pass
node src/verify.js path/to/repo --findings out/audit/findings.json --out out/verify

# render the HTML report
node src/report.js --audit out/audit/findings.json --verify out/verify/verification.json --out out/report

# negative control: same task, chunked (what a small-context setup must do)
node scripts/negcontrol.js path/to/repo --chunk-tokens 8000 --out out/negcontrol --compare out/audit/findings.json
```

Outputs `out/manifest.json` (per-file sha256, bytes, token estimate, skip
reasons) and `out/packed.txt` (every included file, complete).

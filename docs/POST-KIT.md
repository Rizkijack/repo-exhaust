# X post kit - Contextmaxxing entry

Everything the post needs, in one place. Only verified numbers appear here;
each one points at the file that proves it. Never add a number that is not in
section 3.

## 1. Hard requirements (Official Rules §4-5)

- [ ] X account is PUBLIC
- [ ] post contains a link to the project's PUBLIC code repository
- [ ] post contains a demo video OR screenshots
- [ ] post tags @subquadratic
- [ ] post contains #BuiltWithSavant and #contest
- [ ] posted inside the contest window (9 Dec 08:00 PT - 15 Dec 23:59 PT)
- [ ] repo stays public until winners are announced
- [ ] entry form submitted at subq.ai/contextmax
- [ ] max 3 entries, each a different project, each with its own post + form

## 2. Final copy

### Thread (main)

1/
I pointed SubQ Savant at an entire repository - 2,719,126 prompt tokens, 2,824 files - in ONE request.
My largest request so far: 3,668,840 tokens (87.5% of the 4M window), 456 files, one call.

Not a RAG pipeline. Not a summary. The whole tree.

It came back with a coverage ledger: every file accounted for, every finding carrying file:line evidence.

#BuiltWithSavant #contest

2/
Why that matters: a small-context model can only SAMPLE a repo. It can find a bug, but it can never prove "nothing else exists".
Chunking breaks cross-file flows exactly at the boundary.
Long context turns coverage into a verifiable property instead of a hope.

3/
So I built RepoExhaust:
- packs the whole repo with a per-file sha256 manifest (nothing silently skipped)
- one audit request -> structured findings with quoted code
- a second pass where the model attacks its own findings (4/4 confirmed, 1 new)
- a line resolver: the model quotes code, the tool finds the exact line (12/12 resolved; the model's own line number was right only 6/12)
- an HTML report

4/
Negative control: same task, same model, forced into 29 chunks of 8k tokens like a small-context setup.
It produced 31 raw, unverifiable findings, overlapped 7 of the 8 whole-repo findings, still missed one -
and had no way to prove coverage of anything.

That is what long context buys: not more guesses, but a claim you can check.

5/
Repo: https://github.com/Rizkijack/repo-exhaust
Report screenshots below.
Built with @subquadratic Savant.

#BuiltWithSavant #contest

### Short

2,719,126 tokens. One repo. One request.

RepoExhaust made @subquadratic Savant read an entire codebase and prove its coverage -
then attack its own findings in a second pass.

The chunked baseline produced 31 unverified findings and could not prove coverage. That's the point.

Repo + demo: https://github.com/Rizkijack/repo-exhaust
#BuiltWithSavant #contest

## 3. Verified numbers (the only allowed ones)

| Claim | Number | Proof |
|---|---|---|
| NestJS audit: files / prompt tokens | 2,824 / 2,719,126 | out/audit-nest/findings.json -> meta.usage.prompt_tokens |
| NestJS findings / verified | 4 / 4 confirmed + 1 new | out/verify-nest/verification.json |
| Largest proven request (Redis) | 3,668,840 prompt tokens = 87.5% of 4,194,304 | out/audit-redis-4m/findings.json -> meta.usage |
| Redis coverage | 456/456 files | out/audit-redis-4m/findings.json -> coverage |
| Express audit: findings / verified | 8 / 8 confirmed + 6 new | out/smoke-express/, out/smoke-express-verify/ |
| Chunked baseline | 29 chunks, 31 raw findings, 7/8 overlap, 1 missed, no coverage proof | out/negcontrol-express/findings.json |
| Line resolver | 12/12 resolved; model's own line right 6/12 | tests + checklines run (docs/RESULTS.md) |
| Test suite | 8/8 pass | npm test |

Do NOT claim: "first", "best", "SOTA", "fully secure", "found all bugs",
or any reward/funding promise.

## 4. Assets to capture

Screenshots (open these files in your own browser, capture at ~1400px wide):
1. `out/report-nest/index.html` - top: header + summary cards + coverage bar
2. same file - one finding card expanded (evidence + verifier verdict)
3. `out/smoke-report/index.html` - severity filter chips + a high finding
4. optional terminal shot: `node src/audit.js ...` output line with token count

Demo video script (60-90s, optional but stronger for Most Viral):
1. (5s) terminal: `npm test` -> 8/8 pass
2. (20s) terminal: pack + audit command on screen, then the "packed N files ~X tokens. calling Savant..." line
3. (30s) scroll the HTML report: coverage ledger -> findings with file:line -> verifier verdicts
4. (15s) the one-liner: "whole repo, one request, coverage you can check"

Optional cover image: can be generated later (offer, not done yet).

## 5. Repo link - the one missing piece

`https://github.com/Rizkijack/repo-exhaust` cannot be filled until the repo is public. Current state:
local git repo with root commit cff7463, no remote configured.
To publish (only with the user's go-ahead): create a GitHub repo (e.g.
`Rizkijack/subqhackathon` or similar), `git remote add origin ...`,
`git push -u origin main`.

## 6. Entry form fields (subq.ai/contextmax)

- full name
- email
- X handle
- country of residence
- link to the X post
- link to the repository
- team member names (if any)
- confirmation: 18+ and agrees to the Official Rules

## 7. Timing

- contest window: 9 Dec 2026 08:00 PT -> 15 Dec 2026 23:59 PT (16 Dec ~14:59 WIB)
- Most Viral reach snapshot: 18 Dec 2026 23:59 PT
- winners: week of 21 Dec

## 8. Pre-flight checklist

- [ ] repo public and link pasted into the post text
- [ ] screenshots attached (or video)
- [ ] numbers match section 3
- [ ] hashtags + @subquadratic present
- [ ] posted inside the window
- [ ] form submitted with the same links
- [ ] saved a copy of the post URL

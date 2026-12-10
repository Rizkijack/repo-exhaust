# Launch post drafts (X) - Contextmaxxing Competition

Rules: post must include (a) repo link, (b) demo video or screenshots,
(c) tag @subquadratic, (d) hashtags #BuiltWithSavant #contest.
Most Viral is judged on clarity of the post + demo, creativity, and reach.
Fill the {{placeholders}} with measured numbers before posting. Never invent numbers.

## Variant 1 - technical thread (main)

1/
I pointed SubQ Savant at an entire repository - 2,719,126 prompt tokens, 2,824 files - in ONE request.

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
- an HTML report

4/
Negative control: same task, same model, but forced into 29 chunks of 8k tokens like a small-context setup.
It produced 31 raw, unverifiable findings, overlapped 7 of the 8 whole-repo findings, still missed one -
and had no way to prove coverage of anything.

That is what long context buys: not more guesses, but a claim you can check.

5/
Repo: {{repo_url}}
Report screenshots below.
Built with @subquadratic Savant.

#BuiltWithSavant #contest

## Variant 2 - short

2.7M tokens. One repo. One request.

RepoExhaust made @subquadratic Savant read an entire codebase and prove its coverage - then attack its own findings in a second pass.

The chunked baseline produced 31 unverified findings and could not prove coverage. That's the point.

Repo + demo: {{repo_url}}
#BuiltWithSavant #contest

## Checklist before posting

- [ ] numbers filled from out/audit-nest/findings.json + verification.json + negcontrol comparison
- [ ] repo public with README explaining Savant usage
- [ ] screenshots of out/report/index.html
- [ ] tag @subquadratic, hashtags present
- [ ] form submitted at subq.ai/contextmax (after user review)

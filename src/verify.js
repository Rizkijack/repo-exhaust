#!/usr/bin/env node
// Verification pass: give Savant the whole repo again plus the claimed
// findings, and ask it to confirm or refute each one and surface what was
// missed. Findings that survive are the only ones worth a report.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { collectFiles, summarize, buildPackedText } from './lib/pack.js';
import { chat, hasKey } from './lib/savant.js';

function parseArgs(argv) {
  const opts = { repo: null, findings: null, out: 'out/verify', maxFileMb: 2, exts: null, exclude: null, maxOutput: 32768, timeoutMs: 3600000, effort: process.env.SUBQ_REASONING_EFFORT || 'low' };
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--findings') opts.findings = argv[++i];
    else if (a === '--out') opts.out = argv[++i];
    else if (a === '--max-file-mb') opts.maxFileMb = Number(argv[++i]);
    else if (a === '--ext') opts.exts = argv[++i].split(',').map((e) => e.trim().toLowerCase());
    else if (a === '--exclude') opts.exclude = argv[++i].split(',').map((e) => e.trim()).filter(Boolean);
    else if (a === '--max-output') opts.maxOutput = Number(argv[++i]);
    else if (a === '--timeout-ms') opts.timeoutMs = Number(argv[++i]);
    else if (a === '--reasoning-effort') opts.effort = argv[++i];
    else rest.push(a);
  }
  opts.repo = rest[0];
  return opts;
}

function buildMessages(summary, packed, findings) {
  const system = [
    'You are a skeptical senior reviewer verifying another auditor\'s findings against the full repository.',
    'Rules:',
    '- For each claimed finding: CONFIRM only if the quoted code really exists and the reasoning holds; otherwise REFUTE or mark UNCERTAIN with the exact reason.',
    '- Never invent files, lines or code. Quote exact lines.',
    '- Then hunt for additional real issues of the same classes that the first pass missed.',
    '- Answer with JSON only, matching the schema.',
  ].join('\n');
  const claims = findings.map((f) => ({
    id: f.id, title: f.title, file: f.file, line: f.line, evidence: f.evidence, severity: f.severity,
  }));
  const user = [
    `Repository: ${summary.repo} (${summary.included_files} files, ~${summary.total_tokens_estimate} tokens)`,
    'Claimed findings to verify:', JSON.stringify(claims, null, 2), '',
    'Output schema:',
    '{',
    '  "verdicts": [{"id": "F1", "verdict": "confirm|refute|uncertain", "file": "...", "line": 0,',
    '    "evidence": "<exact quoted code>", "reason": "..."}],',
    '  "new_findings": [{"id": "N1", "title": "...", "file": "...", "line": 0, "evidence": "...", "why": "...", "severity": "low|medium|high|critical", "confidence": "low|medium|high"}],',
    '  "coverage": {"files_total": 0, "files_analyzed": 0, "files_skipped": [{"path": "...", "reason": "..."}]},',
    '  "notes": "..."',
    '}', '',
    'The repository follows. Every file is complete. Paths and line numbers must match it exactly.',
    '', packed,
  ].join('\n');
  return [{ role: 'system', content: system }, { role: 'user', content: user }];
}

function extractJson(text) {
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fence ? fence[1] : text;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try { return JSON.parse(candidate.slice(start, end + 1)); } catch { return null; }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.repo || !opts.findings) {
    console.error('usage: node src/verify.js <repo> --findings out/audit/findings.json [--out dir]');
    process.exit(1);
  }
  if (!hasKey()) { console.error('SUBQ_API_KEY not set in environment'); process.exit(1); }
  const audit = JSON.parse(await readFile(path.resolve(opts.findings), 'utf8'));
  const findings = audit.findings || [];
  const root = path.resolve(opts.repo);
  const { files, skipped } = await collectFiles(root, { exts: opts.exts, maxFileMb: opts.maxFileMb, exclude: opts.exclude || [] });
  const summary = summarize(root, files, skipped);
  const packed = buildPackedText(summary, files);
  console.log(`verifying ${findings.length} findings against ${summary.included_files} files (~${summary.total_tokens_estimate} tokens)...`);

  const t0 = Date.now();
  const { text, usage } = await chat(buildMessages(summary, packed, findings), { maxTokens: opts.maxOutput, timeoutMs: opts.timeoutMs, reasoningEffort: opts.effort });
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`response: ${text.length} chars in ${secs}s`);

  const outDir = path.resolve(opts.out);
  await mkdir(outDir, { recursive: true });
  await writeFile(path.join(outDir, 'response.md'), text);
  const parsed = extractJson(text);
  if (!parsed) {
    console.error('could not parse JSON; raw saved to response.md');
    process.exitCode = 3;
    return;
  }
  await writeFile(path.join(outDir, 'verification.json'), JSON.stringify({
    ...parsed,
    meta: { repo: summary.repo, root, packed_tokens_estimate: summary.total_tokens_estimate, duration_s: Number(secs), usage, generated_at: new Date().toISOString() },
  }, null, 2));
  const v = parsed.verdicts || [];
  const counts = v.reduce((m, x) => { m[x.verdict] = (m[x.verdict] || 0) + 1; return m; }, {});
  console.log(`verdicts: ${JSON.stringify(counts)} | new: ${parsed.new_findings?.length ?? 0} -> ${outDir}\\verification.json`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; });

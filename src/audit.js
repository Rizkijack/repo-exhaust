#!/usr/bin/env node
// Exhaustive repo audit: pack the whole repo, ask SubQ Savant in ONE request,
// save structured findings with file:line evidence.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { collectFiles, summarize, buildPackedText } from './lib/pack.js';
import { resolveLine } from './lib/lines.js';
import { chat, hasKey } from './lib/savant.js';

const TASK_PRESETS = {
  authz: 'Map every authorization and authentication decision. For each protected action, find where the check is enforced; flag actions that look protected but have NO check on the server side (missing enforcement, client-only checks, inconsistent checks between endpoints), and flag checks that trust client-supplied identity/tenant/role data.',
  injection: 'Find every place untrusted input can reach a dangerous sink (SQL, shell, HTML, file paths, deserialization, template engines, SSRF fetchers). For each sink, trace the data flow from source to sink and judge whether it is sanitized/parameterized. Report only real flows you can quote in code.',
  secrets: 'Find hardcoded secrets or credentials (API keys, private keys, passwords, tokens) in tracked source files. Ignore obvious placeholders, test fixtures and documentation examples; say why each hit is or is not a real secret.',
  'trust-boundary': 'Map every trust boundary in the codebase (network entrypoints, parsers, file readers, subprocess calls, deserializers). For each boundary list where validation happens and where it is missing.',
};

function parseArgs(argv) {
  const opts = { repo: null, out: 'out/audit', task: 'authz', maxFileMb: 2, exts: null, exclude: null, lineNumbers: false, maxOutput: 32768, timeoutMs: 3600000, effort: process.env.SUBQ_REASONING_EFFORT || 'low' };
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--out') opts.out = argv[++i];
    else if (a === '--task') opts.task = argv[++i];
    else if (a === '--max-file-mb') opts.maxFileMb = Number(argv[++i]);
    else if (a === '--ext') opts.exts = argv[++i].split(',').map((e) => e.trim().toLowerCase());
    else if (a === '--exclude') opts.exclude = argv[++i].split(',').map((e) => e.trim()).filter(Boolean);
    else if (a === '--line-numbers') opts.lineNumbers = true;
    else if (a === '--max-output') opts.maxOutput = Number(argv[++i]);
    else if (a === '--timeout-ms') opts.timeoutMs = Number(argv[++i]);
    else if (a === '--reasoning-effort') opts.effort = argv[++i];
    else rest.push(a);
  }
  opts.repo = rest[0];
  return opts;
}

function buildMessages(summary, packed, task) {
  const system = [
    'You are an exhaustive code auditor. You receive an entire repository in one message.',
    'Rules:',
    '- Only report what is actually present in the code. Never invent files, lines or code.',
    '- Every finding must quote the exact source lines you refer to.',
    '- Prefer precision over recall: a false positive costs more than a missed low-confidence guess.',
    '- If the repository is clean for this task, return an empty findings array.',
    '- Give the exact evidence snippet. If you are not sure of the 1-based line number, set line to 0: the harness resolves it from your evidence.',
    '- Answer with JSON only, matching the schema. No prose outside JSON.',
  ].join('\n');
  const user = [
    `Repository: ${summary.repo} (${summary.included_files} files, ~${summary.total_tokens_estimate} tokens)`,
    'Task:', task, '',
    'Output schema:',
    '{',
    '  "findings": [',
    '    {"id": "F1", "title": "...", "file": "<path exactly as in the pack>", "line": <1-based line number>,',
    '     "evidence": "<exact quoted code, 1-5 lines>", "why": "<impact and reasoning>",',
    '     "severity": "low|medium|high|critical", "confidence": "low|medium|high"}',
    '  ],',
    '  "coverage": {"files_total": <n>, "files_analyzed": <n>, "files_skipped": [{"path": "...", "reason": "..."}]},',
    '  "notes": "<brief>"',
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
  if (!opts.repo) {
    console.error('usage: node src/audit.js <repo> [--task authz|injection|secrets|trust-boundary|custom text] [--out dir]');
    process.exit(1);
  }
  if (!hasKey()) {
    console.error('SUBQ_API_KEY not set. Export it in your shell (never paste keys into chat):');
    console.error('  export SUBQ_API_KEY=$(grep "^SUBQ_API_KEY=" /c/Users/USER/AppData/Local/hermes/.env | cut -d= -f2-)');
    process.exit(1);
  }
  if (opts.task === 'list') {
    console.log(Object.keys(TASK_PRESETS).join('\n'));
    return;
  }
  const root = path.resolve(opts.repo);
  const { files, skipped, git_commit } = await collectFiles(root, { exts: opts.exts, maxFileMb: opts.maxFileMb, exclude: opts.exclude || [] });
  const summary = summarize(root, files, skipped);
  const packed = buildPackedText(summary, files, { lineNumbers: opts.lineNumbers });
  const task = TASK_PRESETS[opts.task] || opts.task;
  console.log(`packed ${summary.included_files} files, ~${summary.total_tokens_estimate} tokens (est). calling Savant...`);

  const t0 = Date.now();
  const { text, usage } = await chat(buildMessages(summary, packed, task), {
    maxTokens: opts.maxOutput, timeoutMs: opts.timeoutMs, reasoningEffort: opts.effort,
  });
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`response: ${text.length} chars in ${secs}s`, usage ? `usage=${JSON.stringify(usage)}` : '');

  const outDir = path.resolve(opts.out);
  await mkdir(outDir, { recursive: true });
  await writeFile(path.join(outDir, 'response.md'), text);
  const parsed = extractJson(text);
  if (!parsed) {
    console.error('could not parse JSON from response; raw saved to response.md');
    process.exitCode = 3;
    return;
  }
  parsed.findings = await Promise.all((parsed.findings || []).map((f) => resolveLine(root, f)));
  const resolved = parsed.findings.filter((f) => f.line_resolved != null).length;
  const lineOk = parsed.findings.filter((f) => f.line_ok).length;
  console.log(`line check: ${resolved}/${parsed.findings.length} resolved from evidence, ${lineOk} matched the model's own line`);
  await writeFile(path.join(outDir, 'findings.json'), JSON.stringify({
    ...parsed,
    meta: { repo: summary.repo, root, git_commit, task: opts.task, line_numbers: opts.lineNumbers, packed_tokens_estimate: summary.total_tokens_estimate, included_files: summary.included_files, skipped_files: summary.skipped_files, duration_s: Number(secs), usage, generated_at: new Date().toISOString() },
  }, null, 2));
  console.log(`findings: ${parsed.findings?.length ?? 0} -> ${outDir}\\findings.json`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; });

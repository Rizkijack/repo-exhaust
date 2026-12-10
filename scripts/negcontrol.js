#!/usr/bin/env node
// Negative control: run the SAME task the way a small-context setup must -
// split the repo into chunks and audit each chunk blind. The aggregate is the
// best a chunked workflow can do; comparing it with the whole-repo audit shows
// what long context actually buys (coverage, cross-file flows, no boundary blindness).
// Usage: node scripts/negcontrol.js <repo> [--chunk-tokens 8000] [--model subq-snap-latest]
//        [--out out/negcontrol] [--compare out/audit/findings.json] [--limit N]
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { collectFiles, summarize, estTokens } from '../src/lib/pack.js';
import { chat, hasKey } from '../src/lib/savant.js';

const TASK = 'Find every authorization and authentication issue in this code: missing server-side checks, client-only checks, inconsistent enforcement between endpoints, and checks that trust client-supplied identity/tenant/role data. Quote exact code.';

function parseArgs(argv) {
  const opts = { repo: null, chunkTokens: 8000, model: 'subq-savant-latest', out: 'out/negcontrol', compare: null, limit: 0 };
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--chunk-tokens') opts.chunkTokens = Number(argv[++i]);
    else if (a === '--model') opts.model = argv[++i];
    else if (a === '--out') opts.out = argv[++i];
    else if (a === '--compare') opts.compare = argv[++i];
    else if (a === '--limit') opts.limit = Number(argv[++i]);
    else rest.push(a);
  }
  opts.repo = rest[0];
  return opts;
}

export function chunkFiles(files, maxTokens) {
  const chunks = [];
  let cur = { files: [], tokens: 0 };
  for (const f of files) {
    const parts = [];
    if (estTokens(f.text) > maxTokens) {
      const lines = f.text.split('\n');
      let buf = [], t = 0;
      for (const line of lines) {
        const lt = estTokens(line) + 1;
        if (t + lt > maxTokens && buf.length) { parts.push(buf.join('\n')); buf = []; t = 0; }
        buf.push(line); t += lt;
      }
      if (buf.length) parts.push(buf.join('\n'));
    } else {
      parts.push(f.text);
    }
    for (const part of parts) {
      const pt = estTokens(part);
      if (cur.tokens + pt > maxTokens && cur.files.length) { chunks.push(cur); cur = { files: [], tokens: 0 }; }
      cur.files.push({ path: f.path, text: part });
      cur.tokens += pt;
    }
  }
  if (cur.files.length) chunks.push(cur);
  return chunks;
}

function extractJson(text) {
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fence ? fence[1] : text;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try { return JSON.parse(candidate.slice(start, end + 1)); } catch { return null; }
}

function chunkPrompt(chunk, i, n) {
  const body = chunk.files.map((f) => `===== FILE: ${f.path} =====\n${f.text}`).join('\n');
  return [
    { role: 'system', content: 'You are a code auditor, but you only see PART of a repository. Only report what you can verify in the text you were given. Answer with JSON only.' },
    { role: 'user', content: [
      `Chunk ${i + 1} of ${n} of a repository.`,
      'Task:', TASK, '',
      'Output schema: {"findings":[{"title":"...","file":"...","line":0,"evidence":"<exact quoted code>","why":"...","severity":"low|medium|high|critical"}]}',
      '', body,
    ].join('\n') },
  ];
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.repo) {
    console.error('usage: node scripts/negcontrol.js <repo> [--chunk-tokens N] [--model id] [--out dir] [--compare findings.json] [--limit N]');
    process.exit(1);
  }
  if (!hasKey()) { console.error('SUBQ_API_KEY not set in environment'); process.exit(1); }
  process.env.SUBQ_MODEL = opts.model;
  const root = path.resolve(opts.repo);
  const { files, skipped } = await collectFiles(root, { maxFileMb: 2 });
  const summary = summarize(root, files, skipped);
  let chunks = chunkFiles(files, opts.chunkTokens);
  if (opts.limit) chunks = chunks.slice(0, opts.limit);
  console.log(`repo ~${summary.total_tokens_estimate} tokens -> ${chunks.length} chunks of <=${opts.chunkTokens} tokens, model ${opts.model}`);

  const all = [];
  for (let i = 0; i < chunks.length; i++) {
    const t0 = Date.now();
    try {
      const { text, usage } = await chat(chunkPrompt(chunks[i], i, chunks.length), { maxTokens: 16384, reasoningEffort: 'low' });
      const parsed = extractJson(text);
      const found = parsed?.findings || [];
      for (const f of found) all.push({ ...f, chunk: i + 1 });
      console.log(`  chunk ${i + 1}/${chunks.length} (~${chunks[i].tokens} tok): ${found.length} findings, ${((Date.now() - t0) / 1000).toFixed(0)}s, usage=${JSON.stringify(usage?.completion_tokens_details || {})}`);
    } catch (e) {
      console.log(`  chunk ${i + 1}/${chunks.length}: ERROR ${e.message.slice(0, 160)}`);
    }
  }

  const seen = new Set();
  const deduped = all.filter((f) => {
    const k = `${f.file}|${f.line}|${(f.title || '').toLowerCase().slice(0, 40)}`;
    if (seen.has(k)) return false;
    seen.add(k); return true;
  });

  let comparison = null;
  if (opts.compare) {
    const { readFile } = await import('node:fs/promises');
    const audit = JSON.parse(await readFile(path.resolve(opts.compare), 'utf8'));
    const base = audit.findings || [];
    const normPath = (s) => String(s || '').split(String.fromCharCode(92)).join('/').toLowerCase();
    const near = (a, b) => normPath(a.file) === normPath(b.file) && Math.abs((a.line || 0) - (b.line || 0)) <= 3;
    const matched = base.filter((b) => deduped.some((d) => near(d, b)));
    comparison = {
      whole_repo_findings: base.length,
      chunked_findings: deduped.length,
      whole_repo_matched_by_chunked: matched.length,
      whole_repo_missed: base.filter((b) => !matched.includes(b)).map((b) => `${b.id} ${b.file}:${b.line} ${b.title}`),
    };
    console.log(`compare: whole-repo ${base.length} vs chunked ${deduped.length} | matched ${matched.length} | missed ${comparison.whole_repo_missed.length}`);
    for (const m of comparison.whole_repo_missed) console.log('  MISSED:', m);
  }

  const outDir = path.resolve(opts.out);
  await mkdir(outDir, { recursive: true });
  await writeFile(path.join(outDir, 'findings.json'), JSON.stringify({
    meta: { repo: summary.repo, root, model: opts.model, chunk_tokens: opts.chunkTokens, chunks: chunks.length, packed_tokens_estimate: summary.total_tokens_estimate, generated_at: new Date().toISOString() },
    findings: deduped,
    comparison,
  }, null, 2));
  console.log(`wrote ${outDir}\\findings.json (${deduped.length} deduped findings)`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; });

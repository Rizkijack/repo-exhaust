#!/usr/bin/env node
// CLI: pack a repository into one prompt file + coverage manifest.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { collectFiles, summarize, buildPackedText } from './lib/pack.js';

function parseArgs(argv) {
  const opts = { repo: null, out: 'out', maxTokens: 0, maxFileMb: 2, allowPartial: false, listOnly: false, exts: null, exclude: null, lineNumbers: false };
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--out') opts.out = argv[++i];
    else if (a === '--max-tokens') opts.maxTokens = Number(argv[++i]);
    else if (a === '--max-file-mb') opts.maxFileMb = Number(argv[++i]);
    else if (a === '--ext') opts.exts = argv[++i].split(',').map((e) => e.trim().toLowerCase());
    else if (a === '--exclude') opts.exclude = argv[++i].split(',').map((e) => e.trim()).filter(Boolean);
    else if (a === '--line-numbers') opts.lineNumbers = true;
    else if (a === '--allow-partial') opts.allowPartial = true;
    else if (a === '--list') opts.listOnly = true;
    else rest.push(a);
  }
  opts.repo = rest[0];
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.repo) {
    console.error('usage: node src/pack.js <repo> [--out dir] [--max-tokens N] [--ext js,ts] [--list]');
    process.exit(1);
  }
  const root = path.resolve(opts.repo);
  const { files, skipped, git_commit } = await collectFiles(root, { exts: opts.exts, maxFileMb: opts.maxFileMb, exclude: opts.exclude || [] });
  const summary = summarize(root, files, skipped);
  console.log(JSON.stringify(summary, null, 2));

  if (opts.listOnly) {
    if (skipped.length) {
      const byReason = {};
      for (const s of skipped) byReason[s.reason] = (byReason[s.reason] || 0) + 1;
      console.log('skipped:', JSON.stringify(byReason));
    }
    return;
  }

  if (opts.maxTokens && summary.total_tokens_estimate > opts.maxTokens) {
    console.error(`OVER LIMIT: ~${summary.total_tokens_estimate} tokens > --max-tokens ${opts.maxTokens}`);
    if (!opts.allowPartial) {
      console.error('refusing partial pack; use --allow-partial to override (manifest will be marked partial)');
      process.exit(2);
    }
  }

  const outDir = path.resolve(opts.out);
  await mkdir(outDir, { recursive: true });
  const manifest = {
    ...summary,
    git_commit,
    partial: Boolean(opts.maxTokens && summary.total_tokens_estimate > opts.maxTokens),
    files: files.map(({ text, ...f }) => f),
    skipped,
  };
  await writeFile(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  const packed = buildPackedText(summary, files, { lineNumbers: opts.lineNumbers });
  await writeFile(path.join(outDir, 'packed.txt'), packed);
  console.log(`wrote ${outDir}\\manifest.json and ${outDir}\\packed.txt (${packed.length} chars)`);
}

main().catch((e) => { console.error(e); process.exit(1); });

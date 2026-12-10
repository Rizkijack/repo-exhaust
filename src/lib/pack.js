// Shared packing library: walk a repo, hash every file, estimate tokens.
// Coverage honesty lives here: every file is either included or skipped
// with an explicit reason.
import { readdir, readFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileP = promisify(execFile);

// Provenance: which commit of the target repo was packed (null when not a git checkout).
async function gitCommit(root) {
  try {
    const { stdout } = await execFileP('git', ['-C', root, 'rev-parse', 'HEAD'], { timeout: 10000 });
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

export const SKIP_DIRS = new Set([
  '.git', '.hg', '.svn', 'node_modules', 'dist', 'build', 'out', '.next',
  '.cache', 'coverage', 'vendor', 'target', '.venv', 'venv', '__pycache__',
  '.pytest_cache', '.mypy_cache', '.idea', '.vscode',
]);

export function estTokens(text) {
  return Math.ceil(text.length / 4);
}

async function walk(dir, root, out, opts) {
  const entries = await readdir(dir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const e of entries) {
    const p = path.join(dir, e.name);
    const rel = path.relative(root, p).split(path.sep).join('/');
    if (e.isDirectory()) {
      if (SKIP_DIRS.has(e.name)) continue;
      if (opts.exclude.some((x) => rel === x || rel.startsWith(`${x}/`))) {
        opts.excludedDirs.push({ path: `${rel}/`, reason: 'excluded' });
        continue;
      }
      await walk(p, root, out, opts);
    } else if (e.isFile()) {
      out.push(rel);
    }
  }
}

export async function collectFiles(root, { exts = null, maxFileMb = 2, exclude = [] } = {}) {
  const relPaths = [];
  const excludedDirs = [];
  const ex = exclude.map((x) => x.replace(/\/+$/, '')).filter(Boolean);
  await walk(root, root, relPaths, { exclude: ex, excludedDirs });
  const files = [];
  const skipped = [...excludedDirs];
  const git_commit = await gitCommit(root);
  const maxBytes = maxFileMb * 1024 * 1024;
  for (const rel of relPaths) {
    const abs = path.join(root, rel);
    const ext = path.extname(rel).slice(1).toLowerCase();
    if (exts && !exts.includes(ext)) { skipped.push({ path: rel, reason: 'ext-filter' }); continue; }
    const s = await stat(abs).catch(() => null);
    if (!s || !s.isFile()) { skipped.push({ path: rel, reason: 'not-file' }); continue; }
    if (s.size > maxBytes) { skipped.push({ path: rel, reason: `too-large (${s.size} B)` }); continue; }
    if (s.size === 0) { skipped.push({ path: rel, reason: 'empty' }); continue; }
    const buf = await readFile(abs);
    if (buf.subarray(0, 8192).includes(0)) { skipped.push({ path: rel, reason: 'binary' }); continue; }
    const text = buf.toString('utf8');
    files.push({
      path: rel,
      bytes: buf.length,
      tokens: estTokens(text),
      sha256: createHash('sha256').update(buf).digest('hex'),
      text,
    });
  }
  return { files, skipped, git_commit };
}

export function summarize(root, files, skipped) {
  return {
    repo: path.basename(root),
    root,
    generated_at: new Date().toISOString(),
    included_files: files.length,
    skipped_files: skipped.length,
    total_bytes: files.reduce((n, f) => n + f.bytes, 0),
    total_tokens_estimate: files.reduce((n, f) => n + f.tokens, 0),
    method: 'tokens estimated as ceil(chars/4)',
  };
}

export function buildPackedText(summary, files, { lineNumbers = false } = {}) {
  const parts = [];
  parts.push(`# Repo pack: ${summary.repo}\n`);
  parts.push(`# Files: ${files.length} | ~${summary.total_tokens_estimate} tokens | generated ${summary.generated_at}\n`);
  parts.push('# Every file below is complete. The manifest lists anything skipped and why.\n');
  for (const f of files) {
    parts.push(`\n===== FILE: ${f.path} | ~${f.tokens} tok | ${f.bytes} B =====\n`);
    if (lineNumbers) {
      const lines = f.text.replace(/\n$/, '').split('\n');
      const width = String(lines.length).length;
      parts.push(lines.map((l, i) => `${String(i + 1).padStart(width)}| ${l}`).join('\n') + '\n');
    } else {
      parts.push(f.text.endsWith('\n') ? f.text : f.text + '\n');
    }
  }
  return parts.join('');
}

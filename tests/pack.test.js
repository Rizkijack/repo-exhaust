import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { collectFiles, summarize, buildPackedText, estTokens, SKIP_DIRS } from '../src/lib/pack.js';

test('estTokens rounds up chars/4', () => {
  assert.equal(estTokens('abcd'), 1);
  assert.equal(estTokens('abcde'), 2);
});

test('collectFiles records excluded dirs in the manifest', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rx-'));
  try {
    await mkdir(path.join(root, 'src'), { recursive: true });
    await mkdir(path.join(root, 'legacy', 'x'), { recursive: true });
    await writeFile(path.join(root, 'src', 'a.js'), 'console.log(1)\n');
    await writeFile(path.join(root, 'legacy', 'x', 'b.js'), 'nope\n');
    const { files, skipped } = await collectFiles(root, { exclude: ['legacy'] });
    assert.deepEqual(files.map((f) => f.path), ['src/a.js']);
    assert.equal(skipped.find((s) => s.path === 'legacy/')?.reason, 'excluded');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('collectFiles hashes content and skips binaries', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rx-'));
  try {
    await writeFile(path.join(root, 'a.txt'), 'hello\n');
    await writeFile(path.join(root, 'b.bin'), Buffer.from([0, 1, 2]));
    const { files, skipped } = await collectFiles(root);
    assert.equal(files.length, 1);
    assert.equal(files[0].path, 'a.txt');
    assert.match(files[0].sha256, /^[0-9a-f]{64}$/);
    assert.equal(skipped.find((s) => s.path === 'b.bin')?.reason, 'binary');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('buildPackedText marks every file and ends newline-safe', () => {
  const files = [{ path: 'a.js', text: 'x', bytes: 1, tokens: 1 }];
  const s = summarize('C:/r', files, []);
  const out = buildPackedText(s, files);
  assert.match(out, /FILE: a\.js/);
  assert.ok(out.endsWith('x\n'));
});

test('default skip dirs are never walked', () => {
  assert.ok(SKIP_DIRS.has('node_modules'));
  assert.ok(SKIP_DIRS.has('.git'));
});

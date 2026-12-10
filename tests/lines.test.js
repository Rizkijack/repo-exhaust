import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { resolveLine } from '../src/lib/lines.js';

test('resolveLine finds the exact evidence line', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rl-'));
  try {
    await writeFile(path.join(root, 'a.js'), 'one\ntwo\nthree\nfour\n');
    const r = await resolveLine(root, { file: 'a.js', evidence: 'three', line: 3 });
    assert.equal(r.line_resolved, 3);
    assert.equal(r.line_ok, true);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('resolveLine falls back to the first evidence line and flags a wrong model line', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'rl-'));
  try {
    await writeFile(path.join(root, 'a.js'), 'alpha\nbeta gamma delta\nomega\n');
    const r = await resolveLine(root, { file: 'a.js', evidence: 'beta gamma delta\nnot-in-file', line: 1 });
    assert.equal(r.line_resolved, 2);
    assert.equal(r.line_ok, false);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('resolveLine reports null for a missing file or empty evidence', async () => {
  const r1 = await resolveLine('C:/definitely/not/here', { file: 'x.js', evidence: 'x' });
  assert.equal(r1.line_resolved, null);
  const root = await mkdtemp(path.join(os.tmpdir(), 'rl-'));
  try {
    await writeFile(path.join(root, 'a.js'), 'x\n');
    const r2 = await resolveLine(root, { file: 'a.js', evidence: '  ' });
    assert.equal(r2.line_resolved, null);
  } finally { await rm(root, { recursive: true, force: true }); }
});

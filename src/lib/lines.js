// Resolve a finding's line number from its quoted evidence against the real
// file, so the model never has to count lines in a raw dump.
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const CRLF = String.fromCharCode(13, 10);
const LF = String.fromCharCode(10);

export async function resolveLine(root, f) {
  let text;
  try {
    text = (await readFile(path.join(root, f.file), 'utf8')).split(CRLF).join(LF);
  } catch {
    return { ...f, line_resolved: null, line_ok: false };
  }
  const ev = String(f.evidence || '').split(CRLF).join(LF).trim();
  if (!ev) return { ...f, line_resolved: null, line_ok: false };
  let idx = text.indexOf(ev);
  if (idx === -1) {
    const first = ev.split(LF).map((l) => l.trim()).find((l) => l.length >= 8);
    if (first) idx = text.indexOf(first);
  }
  if (idx === -1) return { ...f, line_resolved: null, line_ok: false };
  const line = text.slice(0, idx).split(LF).length;
  return { ...f, line_resolved: line, line_ok: f.line === line };
}

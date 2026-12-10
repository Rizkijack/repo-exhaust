#!/usr/bin/env node
// Render a self-contained HTML report from an audit run (+ optional verification).
// Usage: node src/report.js --audit out/audit/findings.json [--verify out/verify/verification.json] [--out out/report]
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

function parseArgs(argv) {
  const opts = { audit: null, verify: null, out: 'out/report' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--audit') opts.audit = argv[++i];
    else if (a === '--verify') opts.verify = argv[++i];
    else if (a === '--out') opts.out = argv[++i];
  }
  return opts;
}

const h = (s) => String(s ?? '')
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&#39;');

const SEV_ORDER = ['critical', 'high', 'medium', 'low'];
const sevClass = (s) => (SEV_ORDER.includes(s) ? s : 'low');
const VERDICT_CLASS = { confirm: 'ok', refute: 'bad', uncertain: 'warn' };

function findingCard(f, verdict) {
  const v = verdict ? `<span class="badge ${VERDICT_CLASS[verdict.verdict] || 'warn'}">${h(verdict.verdict)}</span>` : '';
  return `<article class="finding ${sevClass(f.severity)}">
  <header>
    <span class="badge sev ${sevClass(f.severity)}">${h(f.severity)}</span>
    <span class="badge">${h(f.id)}</span>
    ${v}
    <span class="badge conf">conf: ${h(f.confidence)}</span>
    <h3>${h(f.title)}</h3>
  </header>
  <p class="loc">${h(f.file)}:${h(f.line)}</p>
  <pre><code>${h(f.evidence)}</code></pre>
  <p>${h(f.why)}</p>
  ${verdict?.reason ? `<p class="reason"><strong>verifier:</strong> ${h(verdict.reason)}</p>` : ''}
</article>`;
}

function render({ audit, verification }) {
  const meta = audit.meta || {};
  const SEV_RANK = { critical: 0, high: 1, medium: 2, low: 3 };
  const bySev = (a, b) => (SEV_RANK[a.severity] ?? 9) - (SEV_RANK[b.severity] ?? 9);
  const maskSecret = (s) => String(s ?? '').replace(/[A-Za-z0-9_-]{16,}/g, (m) => `${m.slice(0, 4)}...${m.slice(-4)}`);
  const redact = meta.task === 'secrets' ? (f) => ({ ...f, evidence: maskSecret(f.evidence) }) : (f) => f;
  const findings = [...(audit.findings || [])].sort(bySev).map(redact);
  const verdicts = new Map((verification?.verdicts || []).map((v) => [v.id, v]));
  const newFindings = [...(verification?.new_findings || [])].sort(bySev).map(redact);
  const cov = audit.coverage || {};
  const counts = SEV_ORDER.map((s) => [s, findings.filter((f) => f.severity === s).length]).filter(([, n]) => n);
  const verdictCounts = (verification?.verdicts || []).reduce((m, v) => ((m[v.verdict] = (m[v.verdict] || 0) + 1), m), {});
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>RepoExhaust report - ${h(meta.repo || 'repo')}</title>
<style>
  :root { color-scheme: dark; --bg:#0b0d10; --panel:#12161b; --fg:#e8edf2; --muted:#9aa7b3;
          --crit:#ff4d6d; --high:#ff9f43; --med:#ffd166; --low:#4cc9f0; --ok:#2ec27e; --bad:#ff5c5c; --warn:#ffb020; }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--fg); font:15px/1.55 ui-sans-serif, system-ui, sans-serif; }
  main { max-width: 1000px; margin: 0 auto; padding: 32px 20px 80px; }
  h1 { font-size: 26px; margin: 0 0 4px; }
  h1 small { color: var(--muted); font-weight: 400; font-size: 14px; }
  .meta { color: var(--muted); font-size: 13px; margin-bottom: 24px; }
  .meta b { color: var(--fg); }
  .cards { display:flex; flex-wrap:wrap; gap:10px; margin: 18px 0 28px; }
  .card { background:var(--panel); border:1px solid #1d242c; border-radius:10px; padding:10px 14px; min-width:110px; }
  .card .n { font-size:22px; font-weight:700; }
  .card .l { color:var(--muted); font-size:12px; text-transform:uppercase; letter-spacing:.04em; }
  .coverage { background:var(--panel); border:1px solid #1d242c; border-radius:10px; padding:14px 16px; margin-bottom:28px; }
  .bar { height:10px; background:#1d242c; border-radius:6px; overflow:hidden; margin-top:8px; }
  .bar > span { display:block; height:100%; background:linear-gradient(90deg, #2ec27e, #4cc9f0); }
  h2 { margin: 34px 0 14px; font-size: 19px; border-bottom: 1px solid #1d242c; padding-bottom: 8px; }
  .finding { background:var(--panel); border:1px solid #1d242c; border-left: 4px solid var(--low); border-radius:10px; padding:14px 16px; margin: 14px 0; }
  .finding.critical { border-left-color: var(--crit); } .finding.high { border-left-color: var(--high); }
  .finding.medium { border-left-color: var(--med); } .finding.low { border-left-color: var(--low); }
  .finding header { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
  .finding h3 { font-size:15px; margin: 6px 0 0; width:100%; }
  .badge { font-size:11px; text-transform:uppercase; letter-spacing:.05em; padding:3px 8px; border-radius:999px; background:#1d242c; color:var(--muted); }
  .badge.sev.critical { background:rgba(255,77,109,.15); color:var(--crit); }
  .badge.sev.high { background:rgba(255,159,67,.15); color:var(--high); }
  .badge.sev.medium { background:rgba(255,209,102,.15); color:var(--med); }
  .badge.sev.low { background:rgba(76,201,240,.15); color:var(--low); }
  .badge.ok { background:rgba(46,194,126,.15); color:var(--ok); }
  .badge.bad { background:rgba(255,92,92,.15); color:var(--bad); }
  .badge.warn { background:rgba(255,176,32,.15); color:var(--warn); }
  .loc { font-family: ui-monospace, monospace; color:var(--muted); font-size:13px; margin: 8px 0; }
  pre { background:#0a0c0f; border:1px solid #1d242c; border-radius:8px; padding:12px; overflow-x:auto; font-size:12.5px; }
  code { font-family: ui-monospace, monospace; }
  .reason { color: var(--muted); }
  .empty { color: var(--muted); font-style: italic; }
  .sub { color: var(--muted); font-size: 12px; margin-top: 6px; }
  .filters { display:flex; gap:8px; flex-wrap:wrap; margin: 0 0 8px; }
  .filters .chip { background:var(--panel); border:1px solid #1d242c; color:var(--muted); border-radius:999px; padding:4px 12px; font-size:12px; cursor:pointer; }
  .filters .chip.on { color: var(--fg); border-color: var(--muted); }
  footer { color: var(--muted); font-size:12px; margin-top: 48px; }
</style></head>
<body><main>
  <h1>RepoExhaust <small>exhaustive whole-repo audit</small></h1>
  <div class="meta">
    repo <b>${h(meta.repo || '?')}</b> &middot; task <b>${h(meta.task || '?')}</b> &middot;
    ~${h(meta.packed_tokens_estimate ?? '?')} tokens packed (${h(meta.included_files ?? '?')} files) &middot;
    ${meta.git_commit ? `commit <b>${h(String(meta.git_commit).slice(0, 12))}</b> &middot; ` : ''}${h(meta.duration_s ?? '?')}s &middot;
    generated ${h(meta.generated_at || '?')}
  </div>
  <div class="cards">
    <div class="card"><div class="n">${findings.length}</div><div class="l">findings</div></div>
    ${counts.map(([s, n]) => `<div class="card"><div class="n" style="color:var(--${s === 'medium' ? 'med' : s === 'critical' ? 'crit' : s})">${n}</div><div class="l">${s}</div></div>`).join('')}
    ${verification ? `<div class="card"><div class="n">${verification.verdicts?.length ?? 0}</div><div class="l">verified</div></div>
    <div class="card"><div class="n" style="color:var(--ok)">${verdictCounts.confirm || 0}</div><div class="l">confirmed</div></div>
    <div class="card"><div class="n" style="color:var(--bad)">${verdictCounts.refute || 0}</div><div class="l">refuted</div></div>
    <div class="card"><div class="n">${newFindings.length}</div><div class="l">new in pass 2</div></div>` : ''}
  </div>
  <div class="coverage">
    <div><b>Coverage ledger</b> &mdash; ${h(cov.files_analyzed ?? '?')} / ${h(cov.files_total ?? '?')} files analyzed
      ${cov.files_skipped?.length ? `&middot; ${cov.files_skipped.length} skipped inside the pack` : '&middot; nothing skipped inside the pack'}</div>
    <div class="sub">packer: ${h(meta.included_files ?? '?')} files included, ${h(meta.skipped_files ?? '?')} skipped (manifest.json has every reason)${meta.line_numbers ? ' &middot; line-numbered' : ''}</div>
    <div class="bar"><span style="width:${Math.min(100, Math.round(100 * (cov.files_analyzed || 0) / Math.max(1, cov.files_total || 1)))}%"></span></div>
  </div>
  <div class="filters" id="filters">
    <button class="chip on" data-sev="all">all ${findings.length}</button>
    ${SEV_ORDER.filter((s) => counts.find(([x]) => x === s)).map((s) => `<button class="chip" data-sev="${s}">${s} ${counts.find(([x]) => x === s)[1]}</button>`).join('')}
  </div>
  <h2>Findings (${findings.length})</h2>
  ${findings.length ? findings.map((f) => findingCard(f, verdicts.get(f.id))).join('\n') : '<p class="empty">No findings.</p>'}
  ${verification ? `<h2>New findings from verification (${newFindings.length})</h2>
  ${newFindings.length ? newFindings.map((f) => findingCard({ ...f, confidence: f.confidence || '?' })).join('\n') : '<p class="empty">None.</p>'}` : ''}
  ${audit.notes ? `<h2>Notes from the auditor</h2><p>${h(audit.notes)}</p>` : ''}
  <script>
  (() => {
    const cards = [...document.querySelectorAll('.finding')];
    document.querySelectorAll('#filters .chip').forEach((b) => b.addEventListener('click', () => {
      document.querySelectorAll('#filters .chip').forEach((x) => x.classList.toggle('on', x === b));
      const v = b.dataset.sev;
      cards.forEach((c) => { c.style.display = v === 'all' || c.classList.contains(v) ? '' : 'none'; });
    }));
  })();
  </script>
  <footer>Generated by RepoExhaust &middot; SubQ Savant &middot; every claim carries file:line evidence from the packed repository.</footer>
</main></body></html>`;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.audit) {
    console.error('usage: node src/report.js --audit out/audit/findings.json [--verify out/verify/verification.json] [--out dir]');
    process.exit(1);
  }
  const audit = JSON.parse(await readFile(path.resolve(opts.audit), 'utf8'));
  const verification = opts.verify ? JSON.parse(await readFile(path.resolve(opts.verify), 'utf8')) : null;
  const outDir = path.resolve(opts.out);
  await mkdir(outDir, { recursive: true });
  const html = render({ audit, verification });
  await writeFile(path.join(outDir, 'index.html'), html);
  console.log(`report: ${path.join(outDir, 'index.html')} (${(html.length / 1024).toFixed(0)} KB, ${(audit.findings || []).length} findings${verification ? `, ${verification.verdicts?.length ?? 0} verdicts` : ''})`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; });

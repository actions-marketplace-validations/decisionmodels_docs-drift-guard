// Usage: DECISIONMODELS_API_KEY=... node eval/run.mjs [threshold]
import { readFileSync, writeFileSync } from 'node:fs';
import { parseChange, splitDoc, checkDrift, makeClient } from '../lib/engine.mjs';
const S = JSON.parse(readFileSync(new URL('./scenarios.json', import.meta.url)));
const client = makeClient({ apiKey: process.env.DECISIONMODELS_API_KEY });
const T = Number(process.argv[2] || 0.6), rows = [];
const norm = (s) => s.replace(/\s+/g, ' ').trim();
let reasons = 0;
for (const s of S) {
  const units = splitDoc(s.doc, s.id), changes = parseChange(s.change);
  const stale = new Set(s.staleText.map(norm));
  const missing = [...stale].filter((t) => !units.some((u) => u.text === t));
  if (missing.length) throw new Error(`${s.id}: label not found: ${missing}`);
  const r = await checkDrift({ units, changes, client, threshold: T, parallel: 2 });
  for (const c of r.checked) rows.push({ id: s.id, text: c.text, y: stale.has(c.text) ? 1 : 0, p: c.drift, status: c.status, change: c.change?.text });
}
const m = (t) => { let tp = 0, fp = 0, fn = 0; for (const r of rows) { const f = r.p >= t; if (f && r.y) tp++; else if (f) fp++; else if (r.y) fn++; } return { t, tp, fp, fn, precision: +(tp / (tp + fp)).toFixed(3), recall: +(tp / (tp + fn)).toFixed(3) }; };
for (const t of [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]) console.log(JSON.stringify(m(t)));
const brier = rows.reduce((a, r) => a + (r.p - r.y) ** 2, 0) / rows.length;
console.log('passages', rows.length, 'stale', rows.filter((r) => r.y).length, 'brier', brier.toFixed(4), JSON.stringify(client.usage));
for (const r of rows) if ((r.p >= T) !== !!r.y) console.log(r.y ? 'MISS ' : 'FALSE', r.p, r.id, '|', r.text, '|', r.change || '');
if (process.argv.includes('--reasons')) for (const r of rows) if (r.change && r.y) console.log(r.p, r.text, '=>', r.change.slice(0, 110).replace(/\n/g, ' / '));
writeFileSync(new URL('./last-run.json', import.meta.url), JSON.stringify({ threshold: T, metrics: m(T), brier, usage: client.usage, rows }, null, 1));

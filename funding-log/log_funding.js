#!/usr/bin/env node
// Hourly funding logger for the six Ataraxa stocks on Lighter on Robinhood Chain.
// Appends every settled hourly rate to data/<SYM>.csv (backfilling all history on the first run),
// then rewrites data/REPORT.md with what a vault would have earned. Run hourly (see .github/workflows/funding-log.yml).
//
//   node log_funding.js              log and report
//   node log_funding.js --report     report only, from the CSVs already on disk
const fs = require('fs'), path = require('path');
const BASE = process.env.LIGHTER_API || 'https://api.rh.lighter.xyz/api/v1';
const SYMS = (process.env.SYMS || 'NVDA,TSLA,AAPL,MSFT,META,AMZN').split(',');
const DATA = path.join(__dirname, 'data');
const HEDGE = 0.8;          // the short covers 80% of a deposit
const COST_APR = 1.1;       // yearly drag in %: spreads, fees, rebalancing (same figure as the site)
const PAGE = 750;           // rows per /fundings call

async function getJSON(p) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(BASE + p, { headers: { accept: 'application/json', 'user-agent': 'ataraxa-funding-log' } });
      if (r.status === 429) { await new Promise((s) => setTimeout(s, 2000 * (i + 1))); continue; }
      if (!r.ok) throw new Error(p.split('?')[0] + ' ' + r.status);
      return await r.json();
    } catch (e) { if (i === 2) throw e; await new Promise((s) => setTimeout(s, 1500)); }
  }
}

// One page of settled hourly funding ending at endS (seconds). Tries seconds, then milliseconds.
async function page(marketId, endS) {
  const q = (st, en) => `/fundings?market_id=${marketId}&resolution=1h&start_timestamp=${st}&end_timestamp=${en}&count_back=${PAGE}`;
  let j = await getJSON(q(endS - (PAGE + 2) * 3600, endS));
  if (!(j.fundings || []).length) j = await getJSON(q((endS - (PAGE + 2) * 3600) * 1000, endS * 1000));
  return (j.fundings || []).map((f) => {
    const t = Number(f.timestamp); const ts = t > 1e12 ? Math.round(t / 1000) : t;
    const pct = Math.abs(Number(f.rate)); const dir = String(f.direction).toLowerCase();
    return { t: ts, pct: dir === 'short' ? -pct : pct, dir, raw: String(f.rate) };
  }).filter((x) => Number.isFinite(x.t) && Number.isFinite(x.pct));
}

const csvPath = (s) => path.join(DATA, s + '.csv');
const HEAD = 'hour_utc,unix,rate_pct_per_hour,direction,raw_rate\n';
function readCsv(s) {
  if (!fs.existsSync(csvPath(s))) return [];
  return fs.readFileSync(csvPath(s), 'utf8').trim().split('\n').slice(1).filter(Boolean).map((l) => { const c = l.split(','); return { t: +c[1], pct: +c[2], dir: c[3], raw: c[4] }; });
}
function writeCsv(s, rows) {
  rows.sort((a, b) => a.t - b.t);
  fs.writeFileSync(csvPath(s), HEAD + rows.map((r) => `${new Date(r.t * 1000).toISOString().slice(0, 13)}:00Z,${r.t},${r.pct},${r.dir},${r.raw}`).join('\n') + '\n');
}

async function logAll() {
  fs.mkdirSync(DATA, { recursive: true });
  const books = await getJSON('/orderBookDetails?filter=perp');
  const perps = (books.order_book_details || []).filter((m) => (m.market_type || 'perp') === 'perp');
  const nowS = Math.floor(Date.now() / 1000);
  for (const s of SYMS) {
    const m = perps.find((x) => String(x.symbol).toUpperCase() === s);
    if (!m) { console.log(`${s}: no perp listed on Lighter RH`); continue; }
    const have = readCsv(s), seen = new Set(have.map((r) => r.t)); const last = have.length ? have[have.length - 1].t : 0;
    let end = nowS, added = 0;
    for (let i = 0; i < 40; i++) {                     // page backwards until we reach what we already have
      const rows = await page(m.market_id, end);
      const fresh = rows.filter((r) => !seen.has(r.t));
      fresh.forEach((r) => { seen.add(r.t); have.push(r); }); added += fresh.length;
      if (!rows.length) break;
      const oldest = Math.min(...rows.map((r) => r.t));
      if (oldest <= last || rows.length < PAGE / 2) break;
      end = oldest - 1;
    }
    writeCsv(s, have);
    console.log(`${s}: market ${m.market_id}, +${added} hours, ${have.length} total`);
  }
}

// ---------- report ----------
const apr = (rows) => (rows.length ? (rows.reduce((a, r) => a + r.pct, 0) / rows.length) * 8760 : null); // pct/h -> %/yr
const f1 = (x) => (x == null ? 'n/a' : (x >= 0 ? '' : '−') + Math.abs(x).toFixed(1) + '%');
const isWeekend = (t) => { const d = new Date(t * 1000).getUTCDay(), h = new Date(t * 1000).getUTCHours(); return d === 6 || (d === 0 && h < 22) || (d === 5 && h >= 21); };
function worstDay(rows) { let w = null; for (let i = 0; i + 24 <= rows.length; i++) { const s = rows.slice(i, i + 24).reduce((a, r) => a + r.pct, 0); if (w == null || s < w) w = s; } return w; }
function report() {
  const nowS = Math.floor(Date.now() / 1000);
  const lines = ['# Funding on Lighter (Robinhood Chain): what a vault would have earned', '',
    `Updated ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC by \`log_funding.js\`. Settled hourly funding for each stock's perp. Positive means longs paid shorts, which is what an Ataraxa vault collects.`, '',
    `**Vault estimate** = funding APR × ${HEDGE} (the short covers ${HEDGE * 100}% of a deposit) − ${COST_APR}% a year for spreads, fees and rebalancing. Simple annualised averages, no compounding. Past funding does not promise future funding.`, '',
    '| Stock | Hours logged | Since | Funding APR, all | 30 days | 7 days | Weekend hours | Hours shorts paid | Worst 24h | **Vault est., 30 days** |',
    '|---|---:|---|---:|---:|---:|---:|---:|---:|---:|'];
  for (const s of SYMS) {
    const rows = readCsv(s); if (!rows.length) { lines.push(`| ${s} | 0 | | | | | | | | |`); continue; }
    const d30 = rows.filter((r) => r.t > nowS - 30 * 86400), d7 = rows.filter((r) => r.t > nowS - 7 * 86400);
    const neg = rows.filter((r) => r.pct < 0).length / rows.length * 100;
    const wk = rows.filter((r) => isWeekend(r.t));
    const v30 = apr(d30) != null ? apr(d30) * HEDGE - COST_APR : null;
    lines.push(`| ${s} | ${rows.length} | ${new Date(rows[0].t * 1000).toISOString().slice(0, 10)} | ${f1(apr(rows))} | ${f1(apr(d30))} | ${f1(apr(d7))} | ${f1(apr(wk))} | ${neg.toFixed(1)}% | ${(worstDay(rows) ?? 0).toFixed(4)}% | **${f1(v30)}** |`);
  }
  lines.push('', '**Reading it:** the vault is worth launching for a stock only if the 30-day estimate stays clearly above what USDG earns idle, through weekends and at least one earnings report. "Worst 24h" is the sum of 24 straight hourly rates, in percent of the short, at its lowest.', '',
    'Columns: *Funding APR* is the mean hourly rate × 8,760 on the short alone. *Weekend hours* covers Friday 21:00 to Sunday 22:00 UTC, when the stock market is closed.');
  fs.writeFileSync(path.join(DATA, 'REPORT.md'), lines.join('\n') + '\n');
  console.log(lines.slice(6, 6 + SYMS.length + 2).join('\n'));
}

(async () => { if (!process.argv.includes('--report')) await logAll(); report(); })().catch((e) => { console.error(e); process.exit(1); });

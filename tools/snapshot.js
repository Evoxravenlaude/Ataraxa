// Refreshes assets/js/snapshot.js, the dated real numbers the site shows when no live feed can be reached.
//   node tools/snapshot.js
const fs = require('fs'), path = require('path'), handler = require('../api/funding.js');
const rle = (v) => { const o = []; for (let i = 0; i < v.length;) { let j = i; while (j < v.length && v[j] === v[i]) j++; const n = j - i; o.push(...(n > 2 ? [`${v[i]}*${n}`] : Array(n).fill(String(v[i])))); i = j; } return o.join(' '); };
const res = { setHeader() {}, status(c) { this.c = c; return this; }, send(b) { this.b = JSON.parse(b); }, json(b) { this.b = b; } };
(async () => {
  await handler({ query: {} }, res); if (res.c !== 200) throw new Error('Lighter did not answer: ' + JSON.stringify(res.b));
  const M = res.b.markets, end = M[0].end;
  for (const m of M) if (!m.listed || m.end !== end || m.rates.length < 720 || m.rates.includes(null)) throw new Error(m.s + ': incomplete history, keeping the old snapshot');
  const day = new Date(end * 1000).toISOString().slice(0, 16).replace('T', ' ');
  const out = `// Real settled funding on Lighter (Robinhood Chain), ${M[0].rates.length} hours to ${day} UTC, plus prices at that moment.\n// Used only when the live feeds cannot be reached, and always labelled with its date. Regenerate with: node tools/snapshot.js\n// rates: 0.0001 percent per hour, oldest first, positive = longs paid shorts. "4*61" means 61 hours at 4.\nwindow.SI_SNAPSHOT = {\n  end: ${end},\n  markets: {\n`
    + M.map((m) => `    ${m.s}: { mark: ${m.mark}, index: ${m.index}, oiUsd: ${Math.round(m.oiUsd)}, vol24: ${Math.round(m.vol24)}, now: ${+m.now.toFixed(3)}, rates: '${rle(m.rates)}' },\n`).join('') + '  },\n};\n';
  fs.writeFileSync(path.join(__dirname, '../assets/js/snapshot.js'), out); console.log('snapshot to', day, 'UTC,', out.length, 'bytes');
})().catch((e) => { console.error(e.message); process.exit(1); });

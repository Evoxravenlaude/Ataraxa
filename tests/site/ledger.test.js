// Replays the app's own practice ledger over random days: deposits, partial and full withdrawals, tolls that arrive hours
// late, good and bad hours. The money must always add up: cash + positions = start + funding - costs.
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../../assets/js/app.js'), 'utf8'), a = src.indexOf('  const worth = p =>'), b = src.indexOf('  const open = () =>');
if (a < 0 || b < a) { console.error('ledger code not found in app.js'); process.exit(1); }
let seed = 11; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647, HOUR = 3600, S = ['NVDA', 'AAPL'];
let clock, known, rates; const SI = { settledSince: (s, t) => rates.filter(x => x.h > t && x.h <= known).map(x => ({ h: x.h, r: x[s], on: x['on' + s] })) };
const make = new Function('SI', 'now', 'HEDGE', 'COST', 'has', `let st = { cash: 25000, pos: {}, ev: [], tolls: [], f: 0, c: 0 }, saveOk = true, disk = JSON.stringify(st); const load = () => JSON.parse(disk), save = () => { disk = JSON.stringify(st); };\n${src.slice(a, b)}\nreturn { settle, putIn, takeOut, worth, get st() { return st; } };`);
let bad = 0, moves = 0, worst = 0; const RUNS = 3000;
for (let run = 0; run < RUNS; run++) {
  const t0 = 1.8e9 - 1.8e9 % HOUR; clock = t0 + 600; known = t0; rates = Array.from({ length: 60 }, (_, i) => ({ h: t0 + i * HOUR, NVDA: (R() - .4) * 4e-3, AAPL: (R() - .6) * 4e-3, onNVDA: R() > .1, onAAPL: R() > .3 }));
  const L = make(SI, () => Math.floor(clock), .8, 1.1, (o, k) => Object.prototype.hasOwnProperty.call(o, k)); let ok = true;
  for (let k = 0; k < 30; k++) {
    clock += R() * 5400; const settled = Math.floor(clock / HOUR) * HOUR; if (R() < .6) known = settled - (R() < .3 ? HOUR : 0) > known ? settled - (R() < .3 ? HOUR : 0) : known; // the feed is often behind
    const s = S[R() < .5 ? 0 : 1], p = L.st.pos[s]; if (R() < .45) L.putIn(s, Math.floor(R() * Math.min(9000, L.st.cash) * 100) / 100); else if (p) L.takeOut(s, R() < .5 ? L.worth(p) : L.worth(p) * R()); L.settle(); moves++;
    const st = L.st, sum = st.cash + Object.values(st.pos).reduce((x, q) => x + q.q.reduce((y, z) => y + z[1], q.v), 0), off = Math.abs(sum - (25000 + st.f - st.c)); worst = Math.max(worst, off);
    if (off > 1e-6 || st.cash < 0 || Object.values(st.pos).some(q => !(q.v >= -1e-9))) { ok = false; if (bad < 3) console.log('run', run, 'step', k, 'off by', off, JSON.stringify(st.pos), st.cash); break; }
  }
  if (!ok) bad++;
}
console.log(`ledger: ${RUNS} random runs, ${moves} moves, largest gap $${worst.toExponential(1)}, ${bad} failed`); process.exit(bad ? 1 : 0);

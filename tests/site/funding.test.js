const assert = require('assert');
const { install, RATES } = require('./mock_lighter');
const handler = require('../../api/funding');
function call(query = {}) { return new Promise((resolve) => { const res = { h: {}, setHeader(k, v) { this.h[k] = v; }, status(c) { this.c = c; return this; }, send(b) { resolve({ c: this.c, b: JSON.parse(b), h: this.h }); }, json(b) { resolve({ c: this.c, b, h: this.h }); } }; handler({ query }, res); }); }
(async () => {
  const calls = install(); let r = await call(); const top = Math.floor(Date.now() / 3600e3) * 3600;
  assert.equal(r.c, 200); assert.equal(r.b.markets.length, 6);
  for (const m of r.b.markets) { assert.ok(m.listed, m.s); assert.deepEqual(m.rates, RATES[m.s].slice(-m.rates.length), m.s + ' rates survive the round trip, signs included'); assert.ok(m.rates.length >= 749); assert.equal(m.end, top); assert.ok(m.oiUsd > 1e5 && m.vol24 > 1e6); }
  const nv = r.b.markets.find((m) => m.s === 'NVDA'), tr = r.b.markets.find((m) => m.s === 'TSLA');
  assert.ok(Math.abs(nv.now - 5) < 1e-9 && Math.abs(tr.now - 4) < 1e-9, 'now comes from the Lighter row only, per 8 hours divided by 8');
  r = await call({ s: 'aapl,nope' }); assert.deepEqual(r.b.markets.map((m) => m.s), ['AAPL']);
  install({ ms: true }); r = await call({ s: 'TSLA' }); assert.equal(r.b.markets[0].end, top, 'millisecond timestamps are understood');
  install({ gap: true }); r = await call({ s: 'TSLA' }); assert.equal(r.b.markets[0].rates.at(-5), null, 'a missing hour stays missing'); assert.equal(r.b.markets[0].rates.length, 750);
  install({ drop: 'META' }); r = await call(); assert.equal(r.c, 200); assert.equal(r.b.markets.find((m) => m.s === 'META').rates.length, 0, 'one bad stock does not take the others down'); assert.ok(r.h['Cache-Control'].includes('s-maxage=10'), 'and is asked for again soon');
  install({ fail: true }); r = await call(); assert.equal(r.c, 502); assert.equal(r.h['Cache-Control'], 'no-store');
  console.log('api/funding: all checks passed');
})().catch((e) => { console.error(e); process.exit(1); });

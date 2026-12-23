// Offline stand-in for Lighter on Robinhood Chain: the real response shapes, replaying the real 30-day snapshot so that
// its last hour lands on the current hour.
const fs = require('fs'), path = require('path');
const win = {}; new Function('window', fs.readFileSync(path.join(__dirname, '../../assets/js/snapshot.js'), 'utf8'))(win);
const SNAP = win.SI_SNAPSHOT, SY = { AAPL: 10, AMZN: 11, META: 13, MSFT: 14, NVDA: 15, TSLA: 16 };
const unpack = (str) => str.split(' ').flatMap((t) => { const [v, n] = t.split('*'); return Array(+n || 1).fill(+v); });
const RATES = Object.fromEntries(Object.keys(SY).map((s) => [s, unpack(SNAP.markets[s].rates)]));
const PRICES = Object.fromEntries(Object.keys(SY).map((s) => [s, SNAP.markets[s].index]));
const END = Math.floor(Date.now() / 3600e3) * 3600; // fixed for the life of the process, so a run that crosses the hour stays consistent
/** The page's own fallback record on the same clock, a few hours behind, as it is on the real site. */
const LAG = 5, pageSnapshot = () => `window.SI_SNAPSHOT = ${JSON.stringify({ ...SNAP, end: END - LAG * 3600, markets: Object.fromEntries(Object.entries(SNAP.markets).map(([s, m]) => [s, { ...m, rates: RATES[s].slice(0, -LAG).join(' ') }])) })};`;
const ok = (j) => ({ ok: true, status: 200, json: async () => j });
function reply(url, { ms = false, gap = false, drop = null } = {}) {
  const u = new URL(url), p = u.pathname;
  if (p.endsWith('/orderBookDetails')) return { code: 200, order_book_details: Object.entries(SY).map(([s, id]) => { const m = SNAP.markets[s]; return { symbol: s, market_id: id, market_type: 'perp', status: 'active', maker_fee: '0.0000', taker_fee: '0.0000', mark_price: String(m.mark), index_price: String(m.index), open_interest: m.oiUsd / m.mark, daily_quote_token_volume: m.vol24 }; }).concat([{ symbol: 'BTC', market_id: 1, market_type: 'perp' }]) };
  if (p.endsWith('/funding-rates')) return { code: 200, funding_rates: Object.keys(SY).flatMap((s) => [{ market_id: SY[s], exchange: 'binance', symbol: s, rate: 0.01 }, { market_id: SY[s], exchange: 'lighter', symbol: s, rate: SNAP.markets[s].now * 8 / 1e6 }]) };
  if (p.endsWith('/fundings')) {
    const s = Object.keys(SY).find((k) => SY[k] === +u.searchParams.get('market_id')), end = END, r = RATES[s];
    if (s === drop) return null;
    const from = +u.searchParams.get('start_timestamp'), to = +u.searchParams.get('end_timestamp'), max = Math.min(750, +u.searchParams.get('count_back'));
    const rows = r.map((v, i) => ({ timestamp: (end - (r.length - 1 - i) * 3600) * (ms ? 1000 : 1), value: '0', rate: (Math.abs(v) / 1e4).toFixed(4), direction: v < 0 ? 'short' : 'long' }));
    const inside = rows.filter((x) => { const t = ms ? x.timestamp / 1000 : x.timestamp; return t >= from && t <= to; }).slice(-max); // the real API caps a page at 750
    return { code: 200, resolution: '1h', fundings: gap ? inside.filter((x) => x.timestamp !== end - 4 * 3600) : inside };
  }
  return null;
}
function install(opts = {}) {
  const calls = [];
  global.fetch = async (url) => { calls.push(url); if (opts.fail) return { ok: false, status: 503, json: async () => ({}) }; const j = reply(url, opts); return j ? ok(j) : { ok: false, status: 404, json: async () => ({}) }; };
  return calls;
}
module.exports = { install, reply, pageSnapshot, SY, RATES, PRICES, SNAP };

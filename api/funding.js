// Vercel serverless function: live perp funding for the six Ataraxa stocks.
// Reads Lighter on Robinhood Chain's public REST API (read-only, no key) and returns one compact payload.
// Checked against the live API on 23 Dec 2026: all six stocks list an active perp there.
//
// GET /api/funding             -> NVDA, TSLA, AAPL, MSFT, META, AMZN
// GET /api/funding?s=NVDA,AAPL -> only these symbols
//
// Per market:
//   rates  up to 888 settled hours (30 days, plus the 7 before them so the vault's 7-day rule can be replayed), oldest first, as integers in 0.0001% per hour (the API's own precision).
//          Positive means longs paid shorts, which is what a vault collects. null marks a missing hour.
//   end    unix seconds of the newest settled hour in `rates`
//   now    Lighter's current estimate for the hour in progress, same units, not rounded
// Lighter's /funding-rates is a decimal per 8 hours; /fundings is percent per hour with a direction.

const BASE = 'https://api.rh.lighter.xyz/api/v1';
const SYMS = ['NVDA', 'TSLA', 'AAPL', 'MSFT', 'META', 'AMZN'];
const HOURS = 888, PAGE = 750; // Lighter returns at most 750 hours a call

async function getJSON(path) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 8000);
  try {
    const r = await fetch(BASE + path, { signal: ctrl.signal, headers: { accept: 'application/json', 'user-agent': 'ataraxa-site' } });
    if (!r.ok) throw new Error(path.split('?')[0] + ' ' + r.status);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

const num = (x) => (x == null || x === '' || !Number.isFinite(Number(x)) ? null : Number(x));

// Turn /fundings rows into an hour-aligned array ending at the newest settled hour.
function align(rows) {
  const by = new Map(); let end = 0;
  for (const f of rows || []) {
    let t = Number(f.timestamp); if (t > 1e12) t = Math.round(t / 1000);
    const pct = Number(f.rate); if (!Number.isFinite(t) || !Number.isFinite(pct)) continue;
    t = Math.floor(t / 3600) * 3600;
    by.set(t, Math.round(Math.abs(pct) * 1e4) * (String(f.direction).toLowerCase() === 'short' ? -1 : 1));
    if (t > end) end = t;
  }
  if (!end) return { end: 0, rates: [] };
  const out = [];
  for (let i = HOURS - 1; i >= 0; i--) { const v = by.get(end - i * 3600); out.push(v === undefined ? null : v); }
  while (out.length && out[0] === null) out.shift();
  return { end, rates: out };
}

async function history(marketId) {
  const now = Math.floor(Date.now() / 1000);
  const page = async (from, to, n) => (await getJSON(`/fundings?market_id=${marketId}&resolution=1h&start_timestamp=${from}&end_timestamp=${to}&count_back=${n}`)).fundings || [];
  const [recent, older] = await Promise.all([
    page(now - PAGE * 3600, now, PAGE),
    page(now - (HOURS + 2) * 3600, now - (PAGE - 2) * 3600, HOURS - PAGE + 4).catch(() => []), // nice to have
  ]);
  return align([...older, ...recent]);
}

async function handler(req, res) {
  const want = String((req.query && req.query.s) || '').split(',').map((s) => s.trim().toUpperCase()).filter((s) => SYMS.includes(s));
  const syms = want.length ? [...new Set(want)] : SYMS;

  try {
    const [books, rates] = await Promise.all([
      getJSON('/orderBookDetails?filter=perp'),
      getJSON('/funding-rates').catch(() => ({ funding_rates: [] })),
    ]);
    const perps = (books.order_book_details || []).filter((m) => (m.market_type || 'perp') === 'perp');
    const now8h = new Map((rates.funding_rates || [])
      .filter((f) => String(f.exchange || 'lighter').toLowerCase() === 'lighter')
      .map((f) => [String(f.symbol).toUpperCase(), Number(f.rate)]));

    const markets = await Promise.all(syms.map(async (s) => {
      const m = perps.find((x) => String(x.symbol).toUpperCase() === s);
      if (!m) return { s, listed: false };
      const h = await history(m.market_id).catch(() => ({ end: 0, rates: [] }));
      const r8 = now8h.get(s), mark = num(m.mark_price), oi = num(m.open_interest);
      return {
        s, listed: true, marketId: m.market_id, status: m.status || null,
        mark, index: num(m.index_price),
        oiUsd: oi != null && mark != null ? oi * mark : null, // one side of the market, in dollars
        vol24: num(m.daily_quote_token_volume),
        now: Number.isFinite(r8) ? (r8 / 8) * 1e6 : null,      // decimal per 8h -> 0.0001% per hour
        end: h.end, rates: h.rates,
      };
    }));
    const good = markets.filter((m) => m.rates && m.rates.length >= 24).length;
    if (!good) throw new Error('no settled funding returned');

    // a complete answer is kept for a minute or two; one with a stock missing is asked for again quickly
    res.setHeader('Cache-Control', good === syms.length ? 'public, s-maxage=60, stale-while-revalidate=60' : 'public, s-maxage=10');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.status(200).send(JSON.stringify({
      source: 'Lighter on Robinhood Chain',
      units: '0.0001% per hour; positive means longs paid shorts',
      servedAt: new Date().toISOString(),
      markets,
    }));
  } catch (err) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(502).json({ error: 'upstream_unavailable', detail: String((err && err.message) || err) });
  }
}
module.exports = handler;
module.exports.align = align;

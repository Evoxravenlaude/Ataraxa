// Vercel serverless function: live stock-token prices for the Ataraxa pages.
// Reads Robinhood Chain's public REST pricing API (read-only, no key) and returns one compact payload.
// The upstream API doesn't send CORS headers, so browsers can't call it directly; this proxies and caches it.
//
// GET /api/market            → every listed stock token on Robinhood Chain (chain 4663)
// GET /api/market?s=NVDA,AAPL → only these symbols

const BASE = 'https://api.robinhood.com/rhj';
const CHAIN_ID = 4663;

async function getJSON(path) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 6000);
  try {
    const r = await fetch(BASE + path, { signal: ctrl.signal, headers: { accept: 'application/json', 'user-agent': 'ataraxa-site' } });
    if (!r.ok) throw new Error(path + ' ' + r.status);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

const short = (t) => String(t || '').replace('CORPORATE_ACTION_TYPE_', '').toLowerCase();
const tradable = (cap) => (cap ? cap.whole !== 'TRADING_STATUS_UNTRADABLE' : null);

module.exports = async function handler(req, res) {
  const want = String((req.query && req.query.s) || '')
    .split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);

  try {
    const [prices, assets, actions] = await Promise.all([
      getJSON('/prices'),
      getJSON('/assets'),
      getJSON('/corporate-actions').catch(() => ({ corpActions: [] })),
    ]);

    const inProgress = new Map();
    for (const ca of actions.corpActions || []) {
      if (ca.status !== 'CORPORATE_ACTION_STATUS_IN_PROGRESS' || inProgress.has(ca.tokenSymbol)) continue;
      const d = ca.processDate;
      inProgress.set(ca.tokenSymbol, { type: short(ca.type), date: d ? `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}` : null });
    }

    const quotes = new Map((prices.quotes || []).map((q) => [q.tokenSymbol, q]));
    let generatedAt = null;
    const tokens = [];
    for (const a of assets.assets || []) {
      const sym = a.tokenSymbol;
      if (want.length && !want.includes(sym)) continue;
      const dep = (a.deployments || []).find((d) => d.chainId === CHAIN_ID);
      if (!dep) continue;
      const q = quotes.get(sym) || {};
      if (q.generatedAt && (!generatedAt || q.generatedAt > generatedAt)) generatedAt = q.generatedAt;
      const tc = a.tradingCapabilities || {};
      tokens.push({
        s: sym,
        n: String(a.tokenName || sym).replace(/\s*•\s*Robinhood Token$/, ''),
        a: dep.contractAddress,
        b: q.bid != null ? +q.bid : null,
        k: q.ask != null ? +q.ask : null,
        v: q.dailyTradingVolume != null ? +q.dailyTradingVolume : null,
        h: !!q.isTradingHalt,
        t: q.generatedAt || null,
        m: a.currentMultiplier || null,
        pm: a.pendingMultiplier || null,
        pt: a.pendingMultiplierEffectiveTime || null,
        on: a.status === 'ASSET_STATUS_ACTIVE',
        tr: { regular: tradable(tc.market), extended: tradable(tc.extended), overnight: tradable(tc.overnight) },
        ca: inProgress.get(sym) || null,
      });
    }
    tokens.sort((x, y) => (y.v || 0) - (x.v || 0));

    res.setHeader('Cache-Control', 'public, s-maxage=10, stale-while-revalidate=50');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.status(200).send(JSON.stringify({ source: 'Robinhood Chain pricing API', chainId: CHAIN_ID, generatedAt, servedAt: new Date().toISOString(), count: tokens.length, tokens }));
  } catch (err) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(502).json({ error: 'upstream_unavailable', detail: String(err && err.message || err) });
  }
};

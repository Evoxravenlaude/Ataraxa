// Ataraxa: shared data, prices, demo funding and formatting.
window.SI = (() => {
  const VAULTS = [
    { s: 'NVDA', n: 'NVIDIA', art: 'moonc', t: 'spicy', apr: 16.8, tvl: 4.82e6, cap: 10e6, ch: 's' },
    { s: 'TSLA', n: 'Tesla', art: 'road', t: 'spicy', apr: 21.4, tvl: 6.31e6, cap: 10e6, ch: 'i' },
    { s: 'AAPL', n: 'Apple', art: 'dunes', t: 'calm', apr: 9.6, tvl: 2.14e6, cap: 10e6, ch: 'e' },
    { s: 'MSFT', n: 'Microsoft', art: 'sky', t: 'calm', apr: 8.9, tvl: 1.77e6, cap: 10e6, ch: 's' },
    { s: 'META', n: 'Meta Platforms', art: 'skyline', t: 'steady', apr: 12.7, tvl: 3.05e6, cap: 10e6, ch: 't' },
    { s: 'AMZN', n: 'Amazon', art: 'mesa', t: 'steady', apr: 11.3, tvl: 2.66e6, cap: 10e6, ch: 'a' },
  ];
  // Last prices read from Robinhood's public stock token feed, used when the live feed can't be reached.
  const SNAP = { at: '2026-12-16T23:17:55Z', q: { NVDA: [125.74, 125.75, 1.00188], TSLA: [365.15, 365.4, 1], AAPL: [327.23, 327.35, 1.00109], MSFT: [424.3, 424.53, 1.00174], META: [679.21, 679.96, 1.00107], AMZN: [250.85, 251, 1] } };
  const COST = 1.1; // yearly cost drag in %: spread on entry and exit, perp fees, rebalancing

  // Demo funding: seeded so every visitor sees the same history.
  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const cache = {};
  function funding(sym, hours = 168) {
    if (cache[sym]) return cache[sym];
    const v = VAULTS.find(x => x.s === sym) || VAULTS[0];
    const r = rng([...sym].reduce((a, c) => a * 31 + c.charCodeAt(0), 7));
    const mean = v.apr / 100 / 8760; const out = []; let drift = 0;
    for (let i = 0; i < hours; i++) {
      drift = drift * 0.92 + (r() - 0.5) * mean * 0.9;
      let x = mean + drift + (r() - 0.5) * mean * 1.4;
      if (r() < 0.035) x = -Math.abs(x) * (0.4 + r());
      out.push(x);
    }
    const scale = mean / (out.reduce((a, b) => a + b, 0) / hours); // keep the 7-day average on the stated APR
    return (cache[sym] = out.map(x => x * scale));
  }
  function stats(sym) {
    const v = VAULTS.find(x => x.s === sym) || VAULTS[0]; const f = funding(sym);
    const last8 = f.slice(-8).reduce((a, b) => a + b, 0) / 8;
    return { ...v, now: last8 * 8760 * 100, avg: v.apr, net: v.apr - COST, hourly: f[f.length - 1] };
  }

  // Prices: live through /api/market when deployed, otherwise the snapshot above.
  const px = {}; const subs = []; let live = false, liveAt = null;
  for (const [s, [b, k, m]] of Object.entries(SNAP.q)) px[s] = { b, k, m, h: false, mid: (b + k) / 2 };
  function emit() { subs.forEach(f => { try { f(px, live); } catch (e) { console.error(e); } }); feedLabel(); }
  async function poll() {
    const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 7000);
    try {
      const r = await fetch('/api/market?s=' + VAULTS.map(v => v.s).join(','), { signal: ctrl.signal, cache: 'no-store' });
      if (!r.ok) throw 0;
      const j = await r.json();
      for (const t of j.tokens || []) if (t.b != null && t.k != null) px[t.s] = { b: t.b, k: t.k, m: t.m ?? px[t.s]?.m, h: !!t.h, mid: (t.b + t.k) / 2 };
      live = true; liveAt = j.generatedAt || new Date().toISOString();
    } catch (e) { live = false; }
    clearTimeout(t); emit();
    if (live) setTimeout(poll, 15000);
  }
  function onPrices(f) { subs.push(f); f(px, live); }
  function feedLabel() {
    const fmtT = iso => { const d = new Date(iso); return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' }) + ' UTC'; };
    document.querySelectorAll('.feed').forEach(el => {
      el.classList.toggle('live', live);
      const b = el.querySelector('b'); if (b) b.textContent = live ? 'live prices' : 'price snapshot, ' + fmtT(SNAP.at);
    });
  }

  const logo = s => 'assets/logos/' + s + '.png';
  const usd = (x, d = 2) => '$' + Number(x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  const big = x => x >= 1e6 ? '$' + (x / 1e6).toFixed(2).replace(/\.00$/, '') + 'M' : x >= 1e3 ? '$' + (x / 1e3).toFixed(1) + 'k' : usd(x);
  const pct = (x, d = 1) => (x > 0 ? '' : '') + x.toFixed(d) + '%';
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // nav turns solid once you scroll
  const nav = document.querySelector('.nav');
  if (nav) { const set = () => nav.classList.toggle('solid', scrollY > 30 || nav.dataset.solid === '1'); addEventListener('scroll', set, { passive: true }); set(); }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  setTimeout(poll, 0);
  return { VAULTS, SNAP, funding, stats, onPrices, logo, usd, big, pct, esc, reduced, get live() { return live; } };
})();

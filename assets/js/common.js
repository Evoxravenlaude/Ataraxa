// Ataraxa: shared data, prices, funding and formatting. Every number here is either live or a dated, real snapshot.
// Funding comes from Lighter on Robinhood Chain: /api/funding first, then Lighter's public API straight from the
// browser, then the snapshot in snapshot.js. Prices come from the stock token feed (/api/market), then Lighter's index.
window.SI = (() => {
  const VAULTS = [
    { s: 'NVDA', n: 'NVIDIA', art: 'moonc' },
    { s: 'TSLA', n: 'Tesla', art: 'road' },
    { s: 'AAPL', n: 'Apple', art: 'dunes' },
    { s: 'MSFT', n: 'Microsoft', art: 'sky' },
    { s: 'META', n: 'Meta Platforms', art: 'skyline' },
    { s: 'AMZN', n: 'Amazon', art: 'mesa' },
  ];
  const SYMS = VAULTS.map(v => v.s);
  const HEDGE = 0.8;   // share of a deposit the short covers, so a vault earns funding on 80% of it
  const COST = 1.1;    // our estimate of yearly costs, in % of a deposit: spreads in and out, and rebalancing
  const FLOOR = 2, RESUME = 3; // the vault steps aside when 7-day funding drops under FLOOR % a year, and returns above RESUME
  const UNIT = 1e-6;   // feed units are 0.0001% per hour
  const HOUR = 3600;
  const LIGHTER = 'https://api.rh.lighter.xyz/api/v1';
  const SNAPSHOT = window.SI_SNAPSHOT;

  // ---------- funding ----------
  const WINDOW = 720; // the 30 days on show. Up to 168 older hours are kept too, so the 7-day rule has its run-up
  const F = {}, fsubs = [];
  const unpack = str => { const o = []; for (const t of str.split(' ')) { const [v, n] = t.split('*'); for (let i = 0; i < (+n || 1); i++) o.push(+v); } return o; };
  for (const s of SYMS) { const m = SNAPSHOT.markets[s]; F[s] = { s, src: 'snapshot', end: SNAPSHOT.end, rates: unpack(m.rates), now: m.now, mark: m.mark, index: m.index, oiUsd: m.oiUsd, vol24: m.vol24 }; }
  let skew = 0; // how far this device's clock is from the server's, in ms
  const clockNow = () => Date.now() + skew;

  const known = a => a.filter(x => x != null);
  const apr = a => { const k = known(a); return k.length ? k.reduce((x, y) => x + y, 0) / k.length * UNIT * 8760 * 100 : 0; };
  const rates = s => F[s].rates.slice(-WINDOW);
  /** Hourly funding as a fraction of the short's size, oldest first. Positive: longs paid shorts. Missing hours read 0. */
  const funding = (s, hours = 168) => F[s].rates.slice(-hours).map(x => (x || 0) * UNIT);
  /** For each hour we have: would a vault following the rules have been in the trade? The keeper uses the same two numbers. */
  const cacheOn = {};
  function awakeAll(s) {
    const m = F[s], c = cacheOn[s]; if (c && c.src === m.rates) return c.on;
    const on = []; let sum = 0, n = 0, st = true;
    m.rates.forEach((x, i) => { if (x != null) { sum += x; n++; } const y = m.rates[i - 168]; if (i >= 168 && y != null) { sum -= y; n--; }
      if (i >= 167 && n) { const a = sum / n * UNIT * 876000; if (st && a < FLOOR) st = false; else if (!st && a >= RESUME) st = true; } on.push(st); });
    cacheOn[s] = { src: m.rates, on }; return on;
  }
  const awake = s => awakeAll(s).slice(-WINDOW);
  /** Settled hours after `t` (unix seconds): [{h, r, on}] oldest first. Used by practice mode to pay real tolls. */
  function settledSince(s, t) {
    const m = F[s], o = [], n = m.rates.length, on = awakeAll(s);
    for (let i = Math.max(0, n - 1 - Math.floor((m.end - t) / HOUR)); i < n; i++) { const h = m.end - (n - 1 - i) * HOUR; if (h > t && m.rates[i] != null) o.push({ h, r: m.rates[i] * UNIT, on: i ? on[i - 1] : true }); }
    return o;
  }

  // Temperament ranks how far hourly funding swings from its own average. A stock the rules stepped out of is never calm.
  let temper = {};
  function rank() {
    const dev = s => { const k = known(rates(s)), m = k.reduce((a, b) => a + b, 0) / k.length; return Math.sqrt(k.reduce((a, b) => a + (b - m) ** 2, 0) / k.length); }, left = s => awake(s).some(x => !x);
    const L = SYMS.map(s => [s, dev(s) + (left(s) ? 1e-6 : 0), left(s)]).sort((a, b) => a[1] - b[1]), calm = L.filter(x => !x[2]).slice(0, 2).map(x => x[0]), rest = L.filter(x => !calm.includes(x[0]));
    temper = {}; calm.forEach(s => { temper[s] = 'calm'; }); rest.forEach(([s], i) => { temper[s] = i < 2 ? 'steady' : 'spicy'; });
  }
  rank();
  const net = raw => raw * HEDGE - COST;
  function stats(s) {
    const v = VAULTS.find(x => x.s === s) || VAULTS[0], m = F[v.s], r = rates(v.s), k = known(r), on = awake(v.s), f7 = apr(r.slice(-168)), f30 = apr(r);
    return {
      ...v, t: temper[v.s], source: m.src, end: m.end, hours: k.length, fresh: m.src === 'live' && (clockNow() / 1000 - m.end) / HOUR < 3,
      fund1: apr(r.slice(-24)), fund7: f7, fund30: f30,                 // on the short, % a year
      net7: net(f7), net30: net(f30),                                    // on the deposit, after estimated costs
      now: m.now != null ? m.now * UNIT * 8760 * 100 : f7,               // the hour in progress, % a year on the short
      last: (k.slice(-1)[0] || 0) * UNIT,                                // last settled hour, fraction
      paid: k.filter(x => x > 0).length / k.length * 100,                // % of hours longs paid shorts
      neg: k.filter(x => x < 0).length / k.length * 100,                 // % of hours shorts paid longs
      on: on[on.length - 1], aside: on.filter(x => !x).length,           // following the rules: in the trade now? hours out of it
      mark: m.mark, index: m.index, oiUsd: m.oiUsd, vol24: m.vol24,
    };
  }

  const num0 = x => (x != null && Number.isFinite(+x) ? +x : null);
  /** Take whatever good stocks a source has. Each stock keeps its own source and time, so one bad feed cannot spoil the rest. */
  function take(markets) {
    const got = [], top = clockNow() / 1000 + HOUR;
    for (const m of markets || []) {
      const f = m && F[m.s]; if (!f || m.listed === false || !Array.isArray(m.rates)) continue;
      const r = m.rates.map(num0); if (known(r).length < 24 || !Number.isFinite(m.end) || m.end % HOUR || m.end > top || (f.src === 'live' && m.end < f.end)) continue;
      const keepRates = f.src === 'live' && m.end === f.end && r.length <= f.rates.length;
      F[m.s] = { s: m.s, src: 'live', end: m.end, rates: keepRates ? f.rates : r, now: num0(m.now), mark: num0(m.mark) ?? f.mark, index: num0(m.index) ?? f.index, oiUsd: num0(m.oiUsd), vol24: num0(m.vol24) }; got.push(m.s);
    }
    if (got.length) rank(); return got;
  }
  const getJSON = async (url, ms) => { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); try { const r = await fetch(url, { signal: c.signal, cache: 'no-store' }); if (!r.ok) throw new Error(r.status); const j = await r.json(); if (j && typeof j === 'object') Object.defineProperty(j, 'age', { value: (+r.headers.get('age') || 0) * 1e3 }); return j; } finally { clearTimeout(t); } };

  /** Straight from Lighter's public API, for stocks /api/funding could not give us (a static host, or a failed call). */
  async function direct(syms) {
    const now = Math.floor(clockNow() / 1000), PAGE = 750;
    const [books, cur] = await Promise.all([getJSON(LIGHTER + '/orderBookDetails?filter=perp', 9000), getJSON(LIGHTER + '/funding-rates', 9000).catch(() => ({}))]);
    const at = new Map((cur.funding_rates || []).filter(f => String(f.exchange || 'lighter').toLowerCase() === 'lighter').map(f => [f.symbol, +f.rate]));
    return Promise.all(syms.map(async s => {
      try {
        const b = (books.order_book_details || []).find(x => x.symbol === s && (x.market_type || 'perp') === 'perp'); if (!b) return { s, listed: false };
        const page = async (a, z, n) => (await getJSON(`${LIGHTER}/fundings?market_id=${b.market_id}&resolution=1h&start_timestamp=${a}&end_timestamp=${z}&count_back=${n}`, 9000)).fundings || [];
        const [rec, old] = await Promise.all([page(now - PAGE * HOUR, now, PAGE), page(now - 890 * HOUR, now - (PAGE - 2) * HOUR, 142).catch(() => [])]), by = new Map(); let end = 0;
        for (const f of [...old, ...rec]) { let t = +f.timestamp; if (t > 1e12) t /= 1000; t = Math.floor(t / HOUR) * HOUR; by.set(t, Math.round(Math.abs(+f.rate) * 1e4) * (String(f.direction).toLowerCase() === 'short' ? -1 : 1)); if (t > end) end = t; }
        const r = []; if (end) for (let i = 887; i >= 0; i--) r.push(by.get(end - i * HOUR) ?? null); while (r.length && r[0] == null) r.shift();
        const r8 = at.get(s), mark = +b.mark_price; return { s, listed: true, end, rates: r, mark, index: +b.index_price, oiUsd: +b.open_interest * mark, vol24: +b.daily_quote_token_volume, now: Number.isFinite(r8) ? r8 / 8 * 1e6 : null };
      } catch (e) { return { s, listed: false }; }
    }));
  }
  let tried = false; setTimeout(() => { if (!tried) { tried = true; labels(); } }, 6000); // until then the page says it is still reading
  let fundFails = 0, gotFirst; const ready = new Promise(res => { gotFirst = res; }); // settles after the first attempt, live or not
  async function pollFunding() {
    const before = SYMS.map(s => F[s].end).join(), got = new Set();
    try { const j = await getJSON('/api/funding', 12000), t = Date.parse(j.servedAt); if (t) { const d = t + j.age - Date.now(); skew = d > 120e3 || d < -300e3 ? d : 0; } take(j.markets).forEach(s => got.add(s)); } catch (e) { /* try the next source */ }
    const miss = SYMS.filter(s => !got.has(s)); if (miss.length) try { take(await direct(miss)).forEach(s => got.add(s)); } catch (e) { /* keep what we have */ }
    fundFails = got.size ? 0 : fundFails + 1; tried = true;
    if (got.size) emitFunding(SYMS.map(s => F[s].end).join() !== before); else labels();
    gotFirst(got.size > 0);
    // catch each toll soon after it settles at the top of the hour, otherwise refresh every five minutes
    const late = SYMS.some(s => got.has(s) && clockNow() / 1000 - F[s].end > HOUR + 40), toHour = toNextHour() + 40e3;
    setTimeout(pollFunding, got.size === SYMS.length ? (late ? 45e3 : Math.min(300e3, toHour)) : Math.min(300e3, 20e3 * 2 ** Math.min(4, fundFails)));
  }
  function emitFunding(newHour) { for (const x of [...fsubs]) { if (x.once && x.done) continue; x.done = true; try { x.f({ newHour }); } catch (e) { console.error(e); } } emit(); }
  const anyLive = () => SYMS.some(s => F[s].src === 'live');
  /** f runs when live funding arrives. once: only the first time. Runs straight away if live funding is already here. Returns an off switch. */
  function onFunding(f, once = false) { const x = { f, once, done: false }; fsubs.push(x); if (anyLive()) { x.done = true; f({ newHour: false }); } return () => { const i = fsubs.indexOf(x); if (i >= 0) fsubs.splice(i, 1); }; }
  const newest = () => Math.max(...SYMS.map(s => F[s].end));

  // ---------- prices ----------
  const px = {}, subs = []; let live = false, liveAt = null;
  const fromIndex = () => { for (const s of SYMS) if (!px[s] || px[s].src !== 'feed') { const m = F[s].index || F[s].mark; px[s] = { b: m, k: m, mid: m, m: null, h: false, src: F[s].src === 'live' ? 'index' : 'snapshot' }; } };
  fromIndex();
  function emit() { fromIndex(); for (const f of subs) { try { f(px); } catch (e) { console.error(e); } } labels(); }
  let pxFails = 0, pT;
  async function poll() {
    try {
      const j = await getJSON('/api/market?s=' + SYMS.join(','), 7000); let n = 0;
      for (const t of j.tokens || []) if (SYMS.includes(t.s) && t.b > 0 && t.k > 0) { px[t.s] = { b: +t.b, k: +t.k, m: t.m ?? null, h: !!t.h, mid: (+t.b + +t.k) / 2, src: 'feed' }; n++; }
      live = n > 0; if (live) liveAt = j.generatedAt || new Date().toISOString(); pxFails = 0;
    } catch (e) { pxFails++; if (pxFails > 3) { live = false; for (const s of SYMS) if (px[s].src === 'feed') px[s].src = 'old'; } }
    emit(); clearTimeout(pT); pT = setTimeout(poll, live ? 15e3 : Math.min(300e3, 20e3 * 2 ** Math.min(4, pxFails)));
  }
  function onPrices(f) { subs.push(f); f(px); return () => { const i = subs.indexOf(f); if (i >= 0) subs.splice(i, 1); }; }

  // ---------- labels: where the numbers on the page come from ----------
  const utc = (sec, o) => new Date(sec * 1000).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC', ...o }) + ' UTC';
  function status() {
    const st = SYMS.map(stats), fresh = st.filter(x => x.fresh).length, liveN = st.filter(x => x.source === 'live').length;
    return { fresh: fresh === 6, freshN: fresh, price: live ? 'live' : liveN === 6 ? 'index' : 'snapshot', funding: fresh === 6 ? 'live' : fresh ? 'part' : liveN ? 'late' : 'snapshot' };
  }
  function sourceText() {
    const s = status();
    if (s.funding === 'live') return 'Funding is real: hourly settled rates from Lighter on Robinhood Chain.';
    if (s.funding === 'part') return `Funding is real, from Lighter on Robinhood Chain. ${s.freshN} of 6 stocks are up to date right now.`;
    if (!tried) return 'Reading the feeds.';
    if (s.funding === 'late') return `Funding is real, from Lighter on Robinhood Chain. The newest hour we have is ${utc(newest())}.`;
    return `The live feed can't be reached from here, so this is a snapshot of real Lighter funding for the 30 days to ${utc(SNAPSHOT.end)}.`;
  }
  function labels() {
    const s = status(), P = { live: 'live prices', index: 'Lighter index prices', snapshot: 'prices from ' + utc(SNAPSHOT.end) }[s.price], G = { live: 'live funding', part: `live funding for ${s.freshN} of 6`, late: 'funding to ' + utc(newest()), snapshot: 'snapshot funding' }[s.funding], txt = !tried && s.funding === 'snapshot' ? 'reading the feeds' : `${P}, ${G}`;
    document.querySelectorAll('.feed').forEach(el => { el.classList.toggle('live', s.price !== 'snapshot' && s.funding === 'live'); const b = el.querySelector('b'); if (b && b.textContent !== txt) b.textContent = txt; });
    const put = (q, t) => document.querySelectorAll(q).forEach(el => { if (el.textContent !== t) el.textContent = t; });
    put('[data-fundsrc]', sourceText()); put('[data-pxsrc]', !tried && s.price === 'snapshot' ? '' : { live: 'Token prices come from the public stock token feed.', index: 'Prices are Lighter’s index prices: the stock token feed is not answering.', snapshot: `Prices are from ${utc(SNAPSHOT.end)}: the live feeds are not answering.` }[s.price]);
    put('[data-asof]', tried && (s.price === 'snapshot' || s.funding === 'snapshot') ? `Numbers from ${utc(SNAPSHOT.end)}` : ''); document.documentElement.dataset.feed = s.price === 'snapshot' ? 'old' : 'ok';
  }

  // ---------- formatting ----------
  const logo = s => 'assets/logos/' + s + '.png';
  const usd = (x, d = 2) => x == null || !Number.isFinite(+x) ? '–' : '$' + Number(x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  const sgn = (x, d = 2) => (x < 0 ? '−' : '+') + usd(Math.abs(x), d);
  const big = x => x == null || !Number.isFinite(+x) ? '–' : x >= 1e9 ? '$' + (x / 1e9).toFixed(2) + 'B' : x >= 1e6 ? '$' + (x / 1e6).toFixed(1) + 'M' : x >= 1e3 ? '$' + (x / 1e3).toFixed(1) + 'k' : usd(x);
  const pct = (x, d = 1) => (x < 0 && +x.toFixed(d) !== 0 ? '−' : '') + Math.abs(x).toFixed(d) + '%';
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /** Read an amount the way people type it. Commas only as thousands ("1,000.50"); anything unclear is NaN, never a guess. */
  const plain = s => { s = String(s ?? '').replace(/[$\s\u00a0]/g, ''); return /^(\d{1,3}(,\d{3})+|\d*)(\.\d*)?$/.test(s) && /\d/.test(s) ? s.replace(/,/g, '') : null; };
  const num = s => { const p = plain(s); return p == null ? NaN : +p; };
  function toNextHour() { return 3600e3 - clockNow() % 3600e3; }
  const clock = ms => `${String(Math.floor(ms / 60e3)).padStart(2, '0')}:${String(Math.floor(ms / 1e3) % 60).padStart(2, '0')}`;
  const store = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
  };

  const nav = document.querySelector('.nav');
  if (nav) { const set = () => nav.classList.toggle('solid', scrollY > 30); addEventListener('scroll', set, { passive: true }); set(); }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const CFG = window.SI_CONFIG;
  const anyVault = SYMS.some(s => CFG.vaults[s]);

  labels(); setTimeout(poll, 0); setTimeout(pollFunding, 0);
  addEventListener('online', () => { poll(); });
  return { VAULTS, SYMS, HEDGE, COST, FLOOR, RESUME, ready, awake, rates, CFG, anyVault, SNAPSHOT, funding, settledSince, stats, net, onPrices, onFunding, status, sourceText, relabel: labels, logo, usd, sgn, big, pct, esc, utc, clock, plain, num, toNextHour, now: clockNow, store, reduced, px,
    get live() { return live; }, get source() { return anyLive() ? 'live' : 'snapshot'; }, get end() { return newest(); } };
})();

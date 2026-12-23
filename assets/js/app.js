// The Ataraxa app. Two modes share the same screens:
//   practice  practice money on real funding. Each toll is paid from the hour that settled on Lighter, under the vault's own rules.
//   chain     a real wallet and a real vault, for stocks whose vault address is in config.js. None until one is deployed.
{
  const $ = id => document.getElementById(id), view = $('main'), START = 25000, PK = 'ataraxa-practice-v2', UK = 'ataraxa-prefs-v1';
  const { usd, sgn, pct, esc, big, logo, store, HEDGE, COST } = SI, now = () => Math.floor(SI.now() / 1000), TK = 'ataraxa-txs-v1';
  const V = s => SI.VAULTS.find(v => v.s === s), stat = s => SI.stats(s), has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const fin = Number.isFinite, obj = x => x && typeof x === 'object' && !Array.isArray(x);
  const fresh = () => ({ v: 3, cash: START, pos: {}, ev: [], tolls: [], f: 0, c: 0 });
  /** Read saved practice money, keep only what makes sense. */
  const load = () => {
    const x = store.get(PK, null); if (!obj(x) || !(x.v === 2 || x.v === 3) || !fin(x.cash) || x.cash < 0 || !obj(x.pos) || !Array.isArray(x.tolls) || !Array.isArray(x.ev)) return fresh();
    const o = { ...fresh(), cash: x.cash, f: +x.f || 0, c: +x.c || 0 };
    for (const s of SI.SYMS) { const p = has(x.pos, s) && x.pos[s]; if (obj(p) && fin(p.v) && fin(p.last)) o.pos[s] = { v: Math.max(0, p.v), put: +p.put || 0, f: +p.f || 0, c: +p.c || 0, last: p.last, since: +p.since || p.last, q: (Array.isArray(p.q) ? p.q : []).filter(q => Array.isArray(q) && fin(q[0]) && fin(q[1])) }; }
    o.ev = x.ev.filter(e => obj(e) && fin(e.t) && fin(e.a) && SI.SYMS.includes(e.s)); o.tolls = x.tolls.filter(t => Array.isArray(t) && fin(t[0]) && SI.SYMS.includes(t[1]) && fin(t[2]) && fin(t[3])); return o;
  };
  let st = load(), saveOk = true; const save = () => { saveOk = store.set(PK, st); };
  // preferences are shared by every open tab: write only what changed, on top of what is there
  const PDEF = { mode: 'practice', watch: [], alerts: {}, sort: 'fund30', filt: 'all', range: '7d', told: {}, log: [] }, clean = x => { const o = { ...PDEF, ...(obj(x) ? x : {}) }; if (o.mode !== 'chain') o.mode = 'practice'; for (const k of ['watch', 'log']) if (!Array.isArray(o[k])) o[k] = []; for (const k of ['alerts', 'told']) if (!obj(o[k])) o[k] = {}; o.watch = o.watch.filter(s => SI.SYMS.includes(s)); if (!['fund30', 'fund7', 'paid', 'vol', 'az'].includes(o.sort)) o.sort = 'fund30'; if (!['all', 'calm', 'steady', 'spicy', 'watching'].includes(o.filt)) o.filt = 'all'; if (!['24h', '7d', '30d'].includes(o.range)) o.range = '7d'; return o; };
  const prefs = clean(store.get(UK, {})), keep = (...ks) => { const cur = clean(store.get(UK, prefs)); for (const k of ks) cur[k] = prefs[k]; store.set(UK, cur); Object.assign(prefs, cur); };
  // transactions this browser sent, with how each one ended
  const txs = () => { const t = store.get(TK, []); return (Array.isArray(t) ? t : []).filter(x => obj(x) && /^0x[0-9a-fA-F]{64}$/.test(x.h) && SI.SYMS.includes(x.s) && fin(x.t)); };
  const putTx = x => { const t = txs(), i = t.findIndex(y => y.h === x.h); if (i >= 0) t[i] = { ...t[i], ...x }; else t.unshift(x); store.set(TK, t.slice(0, 80)); };
  try { localStorage.removeItem('ataraxa-demo-v1'); } catch (e) { /* storage off */ }
  let px = SI.px, route = '', offs = [], isReady = false, live = null; const pending = {}, cancelling = new Set(); // live: the vault on screen. pending: transactions still on their way, by stock
  const every = (f, ms) => { const id = setInterval(f, ms); offs.push(() => clearInterval(id)); };
  const sized = (el, f) => { const o = new ResizeObserver(f); o.observe(el); offs.push(() => o.disconnect()); };
  const chain = () => prefs.mode === 'chain';
  const local = (sec, o) => new Date(sec * 1000).toLocaleString('en-US', o || { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const lg = (s, c = '') => `<span class="lg ${c}"><img src="${logo(s)}" alt=""></span>`;
  const chip = '<span class="asof" data-asof></span>'; // says how old the numbers are, only when they are not live

  // ---------- practice ledger ----------
  // A position holds `v`, its value at the last settled hour, and `q`, money that moved in or out since. An hour is always
  // paid on what was there when it settled, however late we hear about it.
  const worth = p => Math.max(0, p.q.reduce((a, x) => a + x[1], p.v)), held = s => (has(st.pos, s) && worth(st.pos[s]) >= .005 ? st.pos[s] : null);
  /** Pay every toll that has settled since each position last looked. Returns what arrived. */
  function settle() {
    if (saveOk) st = load(); let n = 0, sum = 0; const got = {}, cash = x => { st.cash = Math.max(0, st.cash + x); };
    for (const [s, p] of Object.entries(st.pos)) {
      for (const { h, r, on } of SI.settledSince(s, p.last)) {
        while (p.q.length && p.q[0][0] < h) { const [, d, all] = p.q.shift(); p.v += d; if (all || p.v < 0) { cash(p.v); p.v = 0; } }
        const was = p.v, a = on ? was * HEDGE * r : 0, c = on ? was * COST / 100 / 8760 : 0; p.f += a; p.c += c; p.last = h; st.f += a; st.c += c;
        if (p.q.some(x => x[2])) cash(a - c); // all of it was taken out after this hour settled: the late toll follows it home
        else { p.v += a - c; const w = p.q.reduce((x, y) => x + y[1], p.v); if (w < 0) { cash(w); p.v -= w; } }
        if (was >= .005) { st.tolls.push([h, s, +a.toFixed(6), +c.toFixed(6), on ? 1 : 0]); n++; sum += a; got[s] = (got[s] || 0) + a; }
      }
      if (!p.q.length && p.v < .01) { cash(p.v); delete st.pos[s]; } // closed, and every hour it was open for is paid
    }
    if (n) st.tolls.sort((x, y) => x[0] - y[0]); if (st.tolls.length > 5400) st.tolls = st.tolls.slice(-5400); save(); return { n, sum, got };
  }
  /** Both return what really moved, or 0 when it could not (another tab may have spent the money meanwhile). */
  function putIn(s, amt) { settle(); if (!(amt > 0) || amt > st.cash + 1e-9) return 0; const t = now(), p = held(s) || has(st.pos, s) ? st.pos[s] : (st.pos[s] = { v: 0, put: 0, f: 0, c: 0, last: t, since: t, q: [] }); if (!held(s)) { p.since = t; p.put = p.f = p.c = 0; } st.cash = Math.max(0, st.cash - amt); p.q.push([t, amt]); p.put += amt; st.ev.push({ t, k: 'dep', s, a: amt }); save(); return amt; }
  function takeOut(s, amt) { settle(); const p = held(s); if (!p) return 0; const w = worth(p); if (amt > w + .005) return 0; const all = w - amt < .01; if (all) amt = w; const left = (w - amt) / w; p.put *= left; p.f *= left; p.c *= left; p.q.push(all ? [now(), -amt, 1] : [now(), -amt]); st.cash += amt; st.ev.push({ t: now(), k: 'wd', s, a: amt }); save(); return amt; }
  const open = () => Object.keys(st.pos).filter(held).map(s => [s, st.pos[s]]), inVaults = () => open().reduce((a, [, p]) => a + worth(p), 0);
  /** The next toll at this hour's rate, on a deposit of `amt`. Nothing while the rules have the vault out of the trade. */
  const nextToll = (s, amt) => { const v = stat(s); return v.on ? amt * HEDGE * v.now / 876000 : 0; };
  /** What a deposit would have done over real past hours, following the vault's rules. */
  function curve(s, amt, from = 0) {
    const r = SI.rates(s), on = SI.awake(s), pts = [amt], off = [false]; let v = amt, f = 0, c = 0, out = 0;
    for (let i = from; i < r.length; i++) { const w = i ? on[i - 1] : on[0], a = w ? v * HEDGE * (r[i] || 0) * 1e-6 : 0, k = w ? v * COST / 876000 : 0; v += a - k; f += a; c += k; if (!w) out++; pts.push(v); off.push(!w); }
    return { pts, off, f, c, out, net: v - amt };
  }

  // ---------- downloads ----------
  function csv(name, rows) { const b = new Blob([rows.map(r => r.map(x => /[",\n]/.test(String(x)) ? '"' + String(x).replace(/"/g, '""') + '"' : x).join(',')).join('\n') + '\n'], { type: 'text/csv' }), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); CR.toast(`Saved ${esc(name)}`, { kind: 'ok' }); }
  const csvFunding = () => { const rows = [['hour_utc', ...SI.SYMS.map(s => s + '_percent_per_hour')]]; for (let i = 719; i >= 0; i--) { const h = SI.end - i * 3600; rows.push([new Date(h * 1000).toISOString(), ...SI.SYMS.map(s => { const r = SI.rates(s), v = r[r.length - 1 - Math.round((stat(s).end - h) / 3600)]; return v == null ? '' : (v / 1e4).toFixed(4); })]); } csv('ataraxa-funding-30d.csv', rows); };
  const csvTolls = () => csv('ataraxa-practice.csv', [['time_utc', 'type', 'stock', 'usdg', 'est_cost_usdg'], ...[...st.ev.map(e => [e.t, e.k === 'dep' ? 'deposit' : 'withdraw', e.s, (e.k === 'dep' ? 1 : -1) * e.a, 0]), ...st.tolls.map(t => [t[0], t[4] ? 'toll' : 'aside', t[1], t[2], t[3]])].sort((a, b) => a[0] - b[0]).map(r => [new Date(r[0] * 1000).toISOString(), ...r.slice(1)])]);

  // ---------- the account button ----------
  const acct = $('acct'), amenu = $('amenu'); let cashUSDG = null;
  function acctLabel() {
    const c = CH.W; let h;
    if (!chain()) h = `Practice <span class="mono">${usd(st.cash, 0)}</span>`; else if (!c.acc) h = 'Connect wallet'; else if (!CH.right()) h = 'Wrong network'; else h = `<span class="mono">${CH.short(c.acc)}</span>`;
    CR.swap(acct, h); acct.classList.toggle('moon', chain() && (!c.acc || !CH.right())); document.documentElement.dataset.mode = prefs.mode;
  }
  CR.menu(acct, amenu, { onOpen: el => {
    const c = CH.W, m = prefs.mode, it = (id, t, x = 'role="menuitem"') => `<button type="button" id="${id}" ${x}>${t}</button>`;
    el.innerHTML = `<div class="hd" role="presentation">${!chain() ? `Practice money, kept in this browser<b>${usd(st.cash)}</b>free, ${usd(inVaults())} in vaults` : c.acc ? `${esc(c.name)}<b>${CH.short(c.acc)}</b>${CH.right() ? (cashUSDG == null ? 'reading balance' : CH.format(cashUSDG) + ' USDG') : 'not on ' + esc(SI.CFG.chain.name)}` : 'On-chain mode uses your own wallet'}</div>`
      + it('mP', 'Practice', `role="menuitemradio" aria-checked="${m === 'practice'}"`) + it('mC', 'On-chain', `role="menuitemradio" aria-checked="${m === 'chain'}"`)
      + (chain() ? (c.acc ? (CH.right() ? '' : it('mSw', 'Switch network')) + it('mCp', `<span>Copy address</span>${CR.icon2('copy', 'check')}`, 'role="menuitem" data-on="0"') + it('mDc', 'Disconnect') : it('mCn', 'Connect wallet')) : it('mCsv', 'Download history') + it('mRs', 'Start practice over')) + (innerWidth <= 760 || innerHeight <= 500 ? '<hr>' + it('mCo', 'Compare all six') + it('mAl', 'Set alerts') + it('mFd', '30 days of funding, as a file') : '');
    const on = (id, f) => { if ($(id)) $(id).onclick = f; }, shut = () => { amenu.classList.remove('on'); acct.setAttribute('aria-expanded', 'false'); acct.focus(); };
    on('mP', () => { shut(); setMode('practice'); }); on('mC', () => { shut(); setMode('chain'); });
    on('mCn', () => { shut(); connectDialog(); }); on('mSw', () => { shut(); doSwitch(); }); on('mDc', () => { shut(); CH.disconnect(); });
    on('mCp', async () => { try { await navigator.clipboard.writeText(c.acc); $('mCp').dataset.on = 1; setTimeout(() => { if ($('mCp')) $('mCp').dataset.on = 0; }, 1600); } catch (e) { CR.toast('Could not copy. Select it from your wallet instead.', { kind: 'no' }); } });
    on('mCo', () => { shut(); location.hash = 'compare'; }); on('mAl', () => { shut(); alertsDialog(); }); on('mFd', () => { shut(); csvFunding(); }); on('mCsv', () => { shut(); csvTolls(); }); on('mRs', () => { shut(); resetDialog(); });
  } });
  function setMode(m) { if (prefs.mode === m) return; document.querySelectorAll('.toast').forEach(t => t.remove()); prefs.mode = m; keep('mode'); acctLabel(); render(); CR.toast(m === 'chain' ? (SI.anyVault ? 'On-chain mode. Real wallet, real money.' : 'On-chain mode. No vault is open yet, so there is nothing to sign.') : 'Practice mode. No real money.'); }

  // ---------- dialogs ----------
  function dialog(html, wire) {
    const d = document.createElement('dialog'); d.className = 'dlg'; d.innerHTML = `<div class="card">${html}</div>`; document.body.append(d);
    d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-x]')) d.close(); }); d.addEventListener('close', () => { d.classList.add('bye'); setTimeout(() => d.remove(), 160); }); d.showModal(); wire && wire(d); offs.push(() => d.open && d.close()); return d;
  }
  const resetDialog = () => dialog(`<h3 id="dh">Start practice over?</h3><p class="lead">Your practice positions and history go, and you get ${usd(START, 0)} of practice money back. This cannot be undone.</p><div class="tiles"><button class="tile" data-x type="button">Keep it</button><button class="tile moon" id="dOk" type="button">Start over</button></div>`, d => { d.setAttribute('aria-labelledby', 'dh'); d.querySelector('#dOk').onclick = () => { st = fresh(); save(); d.close(); acctLabel(); render(); CR.toast('Fresh start.', { kind: 'ok' }); }; });
  function connectDialog() {
    const row = w => `<button class="wrow" type="button" data-w="${esc(w.id)}">${w.icon ? `<img src="${esc(w.icon)}" alt="">` : '<i></i>'}<span>${esc(w.name)}</span></button>`;
    dialog(`<h3 id="dh">Connect a wallet</h3><p class="lead">Ataraxa asks for your address only. Your keys stay in your wallet, and each transaction needs your yes.</p><div id="dw">${CH.W.list.length ? CH.W.list.map(row).join('') : '<p>No wallet found in this browser. Install one, or open this page inside your wallet’s own browser, then come back.</p>'}</div><p class="say" role="alert" id="de"></p><div class="tiles"><button class="pill" data-x type="button">Close</button></div>`, d => {
      d.setAttribute('aria-labelledby', 'dh'); d.querySelectorAll('[data-w]').forEach(b => b.onclick = async () => { const t = b.querySelector('span'); t.classList.add('shim'); t.textContent = 'Waiting for your wallet'; try { await CH.connect(b.dataset.w); d.close(); if (!CH.right()) await doSwitch(); } catch (e) { t.classList.remove('shim'); t.textContent = CH.W.list.find(x => x.id === b.dataset.w).name; d.querySelector('#de').textContent = CH.explain(e).text; CR.shake(b); } });
    });
  }
  async function doSwitch() { try { await CH.switchChain(); } catch (e) { CR.toast(esc(CH.explain(e).text), { kind: 'no' }); } }
  function alertsDialog() {
    const a = prefs.alerts, bx = (s, k, t) => CR.box(`al-${s}-${k}`, `<span class="sr">${s}: </span>${t}`, a[s] && a[s][k]), log = prefs.log.filter(x => obj(x) && fin(x.t)).slice(0, 5);
    dialog(`<h3 id="dh">Tell me when</h3><p class="lead">These run while this tab is open. They check each hour as it settles, and keep a note here if you missed one.</p><div class="alg">${SI.VAULTS.map(v => `<div>${lg(v.s)}<b>${v.s}</b>${bx(v.s, 'neg', 'an hour turns negative')}${bx(v.s, 'aside', 'the rules say step aside')}</div>`).join('')}</div>${CR.box('al-toll', 'a toll lands on one of my practice positions', a.toll ?? true)}${log.length ? `<h3 class="h4">Lately</h3><ul class="alog">${log.map(x => `<li><span class="mono mute">${local(x.t)}</span> ${esc(x.m)}</li>`).join('')}</ul>` : ''}<div class="tiles" style="margin-top:16px"><button class="tile moon" data-x type="button">Done</button></div>`, d => {
      d.classList.add('wide'); d.setAttribute('aria-labelledby', 'dh'); d.querySelectorAll('input').forEach(i => i.onchange = () => { const [, s, k] = i.id.split('-'); if (s === 'toll') a.toll = i.checked; else { (a[s] = obj(a[s]) ? a[s] : {})[k] = i.checked; prefs.told[s] = stat(s).end; } keep('alerts', 'told'); });
    });
  }
  /** One note for everything new, once per stock per settled hour, however often the page is opened. It stays until dismissed. */
  function runAlerts(got) {
    const a = prefs.alerts, out = [];
    for (const { s } of SI.VAULTS) {
      const c = a[s], x = stat(s); if (!obj(c) || x.source !== 'live' || x.end <= (prefs.told[s] || 0)) continue;
      const since = Math.max(prefs.told[s] || 0, x.end - 24 * 3600), hrs = SI.settledSince(s, since), neg = hrs.filter(h => h.r < 0), wasOn = !hrs.length || hrs[0].on; prefs.told[s] = x.end;
      if (c.neg && neg.length) out.push({ t: neg[neg.length - 1].h, m: neg.length === 1 ? `${s} turned negative: shorts paid ${pct(-neg[0].r * 876000)} a year for an hour.` : `${s} was negative for ${neg.length} of the last ${hrs.length} hours.` });
      if (c.aside && !x.on && wasOn) out.push({ t: x.end, m: `${s}: 7-day funding is ${pct(x.fund7)}. The rules say step aside.` });
    }
    if (out.length) { prefs.log = [...out, ...prefs.log].slice(0, 30); CR.toast(out.map(x => esc(x.m)).join('<br>'), { ms: 0 }); if (document.hidden) document.title = '(!) ' + document.title.replace(/^\(!\) /, ''); }
    keep('told', 'log');
    if (got && got.n && (a.toll ?? true)) CR.toast(`${got.n === 1 ? 'A practice toll landed:' : got.n > 6 ? `You slept through ${got.n} practice tolls:` : got.n + ' practice tolls landed:'} <b class="mono">${sgn(got.sum, Math.abs(got.sum) < 1 ? 4 : 2)}</b>`, { kind: got.sum >= 0 ? 'ok' : 'no', ms: 7000 });
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) document.title = document.title.replace(/^\(!\) /, ''); });

  // ---------- small pieces ----------
  const star = s => `<button class="wt" type="button" data-star="${s}" data-on="${prefs.watch.includes(s) ? 1 : 0}" aria-pressed="${prefs.watch.includes(s)}" aria-label="Watch ${s}">${CR.icon2('star', 'starF')}</button>`;
  view.addEventListener('click', e => { const b = e.target.closest('[data-star]'); if (!b) return; const s = b.dataset.star, on = !prefs.watch.includes(s); prefs.watch = on ? [...prefs.watch, s] : prefs.watch.filter(x => x !== s); keep('watch'); b.dataset.on = on ? 1 : 0; b.setAttribute('aria-pressed', on); if (on) CR.flecks(b); });
  const roots = v => Math.sign(v) * Math.sqrt(Math.abs(v)); // square-root scale, so one wild hour does not flatten the rest
  function spark(s, w = 300, h = 34) {
    const f = SI.funding(s), d = []; for (let i = 0; i < f.length; i += 4) d.push(roots(f.slice(i, i + 4).reduce((a, b) => a + b, 0) / 4));
    const lo = Math.min(0, ...d), hi = Math.max(1e-9, ...d), X = i => i / (d.length - 1) * w, Y = v => 2 + (hi - v) / (hi - lo) * (h - 4), z = Y(0), p = d.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join('');
    return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><path d="${p}L${w} ${z}L0 ${z}Z" fill="var(--up)" opacity=".14"/><path d="M0 ${z}H${w}" stroke="var(--line2)" vector-effect="non-scaling-stroke"/><path d="${p}" fill="none" stroke="var(--up)" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>`;
  }
  const RANGE = { '24h': [24, 1, 'one hour'], '7d': [168, 1, 'one hour'], '30d': [720, 4, 'the average of four hours'] };
  /** Hourly funding bars. Pointer, touch or arrow keys read one bar at a time. */
  function bars(svg, s, key) {
    const w = svg.clientWidth, h = 220; if (!w) return; const [hrs, grp] = RANGE[key], raw = SI.rates(s).slice(-hrs), f = [];
    for (let i = raw.length % grp; i < raw.length; i += grp) { const g = raw.slice(i, i + grp).filter(x => x != null); f.push({ v: g.length ? g.reduce((a, b) => a + b, 0) / g.length * .876 : null, h: stat(s).end - (raw.length - 1 - i - (grp - 1)) * 3600 }); }
    const q = f.map(x => roots(x.v || 0)), hi = Math.max(roots(5), ...q) * 1.06, lo = Math.min(0, ...q) * 1.06, L = 46, T = 8, B = 24, iw = w - L - 2, ih = h - T - B, y = v => T + (hi - v) / (hi - lo) * ih, bw = iw / f.length;
    const ticks = [3.5, 25, 100, 400, -25, -100, -400].filter(t => roots(t) < hi && roots(t) > lo).filter((t, i, a) => !a.slice(0, i).some(u => Math.abs(y(roots(u)) - y(roots(t))) < 15)).filter(t => Math.abs(y(roots(t)) - y(0)) > 13);
    const tx = 'font-size="11.5" font-family="var(--mono)" fill="var(--mute)"', ago = { '24h': '24 hours ago', '7d': '7 days ago', '30d': '30 days ago' }[key];
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.innerHTML = ticks.map(t => `<line x1="${L}" x2="${w}" y1="${y(roots(t))}" y2="${y(roots(t))}" stroke="var(--line)"/><text x="${L - 8}" y="${y(roots(t)) + 4}" text-anchor="end" ${tx}>${pct(t, t === 3.5 ? 1 : 0)}</text>`).join('')
      + f.map((x, i) => { const a = y(0), b = y(q[i]); return `<rect x="${(L + i * bw + (bw > 3 ? .75 : .15)).toFixed(2)}" y="${Math.min(a, b).toFixed(1)}" width="${Math.max(.8, bw - (bw > 3 ? 1.5 : .3)).toFixed(2)}" height="${Math.max(1, Math.abs(b - a)).toFixed(1)}" rx="${bw > 5 ? 1.5 : 0}" fill="${x.v < 0 ? 'var(--down)' : 'var(--up)'}"/>`; }).join('')
      + `<path d="${Array.from({ length: 60 }, (_, i) => [y(0) - 6 * (i + 1), y(0) + 6 * (i + 1)]).flat().filter(v => v > T && v < h - B).map(v => `M${L} ${v.toFixed(1)}H${w}`).join('')}" stroke="var(--bg2)" stroke-width="1.4"/>`
      + `<line x1="${L}" x2="${w}" y1="${y(0)}" y2="${y(0)}" stroke="var(--mute)" stroke-opacity=".6"/><text x="${L - 8}" y="${y(0) + 4}" text-anchor="end" ${tx}>0%</text><text x="${L}" y="${h - 4}" ${tx}>${ago}</text><text x="${w}" y="${h - 4}" text-anchor="end" ${tx}>${stat(s).fresh ? 'now' : SI.utc(stat(s).end)}</text>`;
    const tt = svg.parentNode.querySelector('.tt'), R = [...svg.querySelectorAll('rect')]; let cur = f.length - 1;
    const show = (i, say) => { cur = i = Math.min(f.length - 1, Math.max(0, i)); const x = f[i]; tt.textContent = `${local(x.h, { month: 'short', day: 'numeric', hour: 'numeric' })}: ${x.v == null ? 'no data' : pct(x.v, 1) + ' a year'}`; const c = L + (i + .5) * bw; tt.style.left = Math.min(w - 88, Math.max(88, c)) + 'px'; tt.style.top = Math.min(y(q[i]), y(0)) + 'px'; tt.style.opacity = 1; R.forEach((b, k) => b.setAttribute('opacity', k === i ? 1 : .42)); if (say) svg.parentNode.querySelector('.say1').textContent = tt.textContent; };
    const hide = () => { tt.style.opacity = 0; R.forEach(b => b.removeAttribute('opacity')); };
    svg.onpointermove = svg.onpointerdown = e => show(Math.floor((e.clientX - svg.getBoundingClientRect().left - L) / bw)); svg.onpointerleave = e => { if (e.pointerType !== 'touch') hide(); }; svg.onblur = hide;
    svg.onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1, Home: -1e9, End: 1e9 }[e.key]; if (d) { e.preventDefault(); show(cur + d, true); } };
  }
  const empty = (t, p, b) => `<div class="empty"><img src="assets/art/hero.jpg" alt=""><div class="card"><h2 class="h3">${t}</h2><p class="mute" style="margin:8px 0 18px">${p}</p><div class="tiles">${b}</div></div></div>`;
  const head = (t, p, extra = chip) => `<div class="app-h"><div><h1 tabindex="-1">${t}</h1><p class="lede" style="margin-top:8px">${p}</p></div>${extra}</div>`;

  // ---------- vaults ----------
  let q = '';
  const SORT = { fund30: ['Highest 30-day rate', (a, b) => b.fund30 - a.fund30], fund7: ['Highest 7-day rate', (a, b) => b.fund7 - a.fund7], paid: ['Most hours paid', (a, b) => b.paid - a.paid], vol: ['Busiest perp', (a, b) => b.vol24 - a.vol24], az: ['A to Z', (a, b) => (a.s < b.s ? -1 : 1)] };
  const FILT = ['all', 'calm', 'steady', 'spicy', 'watching'];
  function vaults() {
    view.innerHTML = head('Vaults', 'Six stock tokens. Each vault holds the token, shorts its perp and keeps the hourly toll.') + `
      <div class="bar-t"><label class="srch">${CR.I.search}<span class="sr">Find a stock</span><input id="q" type="text" placeholder="Find a stock" autocomplete="off" spellcheck="false" value="${esc(q)}"><kbd aria-hidden="true">/</kbd><button type="button" id="qx" aria-label="Clear search" hidden>${CR.I.x}</button></label>
        <div class="tiles" role="group" aria-label="Filter">${FILT.map(t => `<button class="pill" type="button" data-f="${t}" aria-pressed="${t === prefs.filt}">${t === 'all' ? 'All six' : t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div>
        <a class="pill" href="#compare">Compare</a><div class="mw"><button class="pill" type="button" id="sort"></button><div class="mn" id="sortM" role="menu"></div></div></div>
      <div class="vgrid" id="grid"></div><p class="mute fine"><span data-fundsrc></span> Rates are yearly, on the short. After costs is on a deposit: 80% of it is hedged, less an estimated ${COST}% a year. Past funding does not promise future funding.</p>`;
    const i = $('q'), upd = () => { q = i.value; $('qx').hidden = !q; grid(); }; i.oninput = upd; $('qx').onclick = () => { CR.dissolve(i); i.focus(); }; $('qx').hidden = !q; i.onkeydown = e => { if (e.key === 'Escape' && i.value) { e.preventDefault(); CR.dissolve(i); } };
    view.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { prefs.filt = b.dataset.f; keep('filt'); view.querySelectorAll('[data-f]').forEach(x => x.setAttribute('aria-pressed', x === b)); grid(); });
    const lab = () => CR.swap($('sort'), SORT[prefs.sort][0]); lab();
    CR.menu($('sort'), $('sortM'), { onOpen: el => { el.innerHTML = Object.entries(SORT).map(([k, [l]]) => `<button type="button" role="menuitemradio" data-k="${k}" aria-checked="${k === prefs.sort}">${l}</button>`).join(''); el.querySelectorAll('button').forEach(b => b.onclick = () => { prefs.sort = b.dataset.k; keep('sort'); lab(); el.classList.remove('on'); $('sort').setAttribute('aria-expanded', 'false'); $('sort').focus(); grid(); }); } });
    grid();
  }
  function grid() {
    const g = $('grid'); if (!g) return; const k = q.trim().toLowerCase(), wait = isReady ? '' : ' sk';
    const list = SI.VAULTS.map(v => stat(v.s)).filter(v => (prefs.filt === 'all' || (prefs.filt === 'watching' ? prefs.watch.includes(v.s) : v.t === prefs.filt)) && (!k || v.s.toLowerCase().includes(k) || v.n.toLowerCase().includes(k))).sort((SORT[prefs.sort] || SORT.fund30)[1]);
    const html = list.map(v => { const p = held(v.s); return `<article class="vc" data-tilt data-s="${v.s}">
        <div class="img"><img src="assets/art/${v.art}.jpg" alt="" loading="lazy">${lg(v.s)}<span class="tag">${v.on ? v.t : 'stepped aside'}</span>${star(v.s)}</div>
        <div class="bd"><div class="nm"><a class="hit" href="#${v.s.toLowerCase()}"><b>${esc(v.n)}</b></a><span>${v.s} <span data-px="${v.s}">–</span></span></div>
        <div class="vs"><div class="stat"><b class="${v.fund30 < 0 ? 'down' : 'hot'}${wait}">${pct(v.fund30)}</b><span>30-day rate</span></div><div class="stat"><b class="${wait}">${pct(v.fund7)}</b><span>7-day rate</span></div><div class="stat"><b class="${v.net30 < 0 ? 'down' : ''}${wait}">${pct(v.net30)}</b><span>after costs</span></div></div>
        <div class="sp${wait}">${spark(v.s)}</div>
        <div class="ft"><span>Shorts got paid in ${Math.round(v.paid)}% of hours</span>${!chain() && p ? `<b>${usd(worth(p))} in</b>` : ''}</div></div></article>`; }).join('') || `<div class="none"><p>${prefs.filt === 'watching' && !k ? 'Nothing on your watch list yet. Tap the star on a vault.' : `Nothing matches${k ? ` “${esc(q.trim())}”` : ''}.`}</p><button class="pill" type="button" id="clr">Show all six</button></div>`;
    CR.shift(g, () => { g.innerHTML = html;
    if ($('clr')) $('clr').onclick = () => { q = ''; prefs.filt = 'all'; keep('filt'); vaults(); };
    g.querySelectorAll('[data-tilt]').forEach(e => CR.tilt(e, 5)); prices(); SI.relabel(); });
  }

  // ---------- one vault ----------
  const fieldErr = (act, t) => { $('err').textContent = t; const f = act.querySelector('.field'); f.classList.add('bad'); $('amt').setAttribute('aria-invalid', 'true'); CR.shake(f); $('amt').focus(); };
  const NOT_A_NUMBER = 'Write it like 1,000.50, with a dot for the cents.';
  /** Send one transaction and follow it to the end. Its fate is written down as it happens, whatever page is open. */
  async function track(s, k, a, tx) { const h = await tx(); putTx({ t: now(), s, k, h, a: String(a), st: 'sent' }); try { await CH.wait(h); putTx({ h, st: 'ok' }); return h; } catch (e) { if (e.failed) putTx({ h, st: 'failed' }); throw e; } }
  /** Ask again about transactions that were still open when this tab, or an earlier one, stopped watching. */
  async function recheck() { let n = 0; for (const t of txs().filter(x => x.st === 'sent').slice(0, 5)) { const r = await CH.receipt(t.h); if (r) { putTx({ h: t.h, st: r }); n++; } } return n; }

  function detail(s) {
    const v0 = V(s); let amtS = '1000', mode = 'dep', step = 'form', busy = false, ack = false, moved = 0, alive = true, sums = null; offs.push(() => { alive = false; });
    view.innerHTML = `<a class="pill" href="#vaults" style="margin:18px 0 12px">All vaults</a>
      <div class="banner"><img class="bg" src="assets/art/wide_${s.toLowerCase()}.jpg" alt=""><div class="act2">${star(s)}<button class="wt" id="bell" type="button" aria-label="Set alerts">${CR.I.bell.replace('class="ln"', 'class="ln" width="20" height="20"')}</button></div><div class="in">
        <div class="who">${lg(s, 'xl')}<div><h1 tabindex="-1">${s}</h1><span id="sub"></span></div></div><div class="px plate"><b data-px="${s}">–</b>${chip}</div></div></div>
      <div class="card" style="margin-bottom:10px"><div class="stats" id="stats"></div></div>
      <div class="dgrid"><div class="side">
        <div class="card" id="act"></div><div class="card" id="mine" hidden></div>
        <div class="card"><h2 class="h3">Latest tolls</h2><p class="lead">On a $1,000 deposit. Next one in <b class="mono" id="ncd" style="color:var(--moon2)">--:--</b></p><ul class="feedl" id="tolls"></ul></div>
      </div><div>
        <div class="card"><div class="ch"><div><h2 class="h3">Funding, hour by hour</h2><p class="lead" id="fcap"></p></div><div class="seg" role="group" aria-label="Range">${Object.keys(RANGE).map(k => `<button type="button" data-r2="${k}" aria-pressed="${k === prefs.range}">${k}</button>`).join('')}</div></div><div class="chart"><svg id="fc" tabindex="0" role="img" aria-label="Funding bars for ${s}. Use the left and right arrow keys to read each bar."></svg><div class="tt" aria-hidden="true"></div><span class="sr say1" aria-live="polite"></span></div></div>
        <div class="card sim"><h2 class="h3">If you had been in</h2><p class="lead">A replay on the real hours, not a forecast. It assumes the two legs cancel exactly, which real ones don’t.</p>
          <label class="lb" for="simA">Amount <b id="simAV"></b></label><input type="range" id="simA" min="0" max="100" value="67">
          <label class="lb" for="simD" style="margin-top:6px">Got in <b id="simDV"></b></label><input type="range" id="simD" min="1" max="30" value="30">
          <p class="big" id="simO"></p><p class="mute" id="simN" style="font-size:14px"></p><div class="chart"><svg id="simC" role="img" aria-label="Replay of the value of the deposit"></svg></div>
          <h3 class="h4">A full year, if funding stayed</h3><div class="kv" id="yr"></div></div>
        <div class="card"><h2 class="h3">The two legs</h2><p class="lead">For the amount in the panel. They move in opposite directions, so price exposure stays near zero.</p><div class="bal" id="bal"></div></div>
      </div></div>`;
    $('bell').onclick = alertsDialog;
    const act = $('act'), simAmt = () => Math.round(100 * Math.pow(1000, +$('simA').value / 100) / 100) * 100;
    function data() {
      if (!alive) return; const v = stat(s), sk = isReady ? '' : 'sk'; $('sub').textContent = `${v.n} vault, ${v.t}${v.on ? '' : ', stepped aside'}`;
      $('stats').innerHTML = [[pct(v.fund30), '30-day funding, on the short', v.fund30 < 0 ? 'down' : 'hot'], [pct(v.fund7), '7-day funding', v.fund7 < 0 ? 'down' : ''], [pct(v.now), v.fresh ? 'this hour so far' : 'last known rate', v.now < 0 ? 'down' : ''], [pct(v.net30), '30-day, after costs, on a deposit', v.net30 < 0 ? 'down' : ''], [Math.round(v.paid) + '%', `of ${v.hours} hours paid shorts`, ''], [big(v.vol24), 'perp volume, 24 hours', ''], [big(v.oiUsd), 'open interest', '']].map(([a, b, c]) => `<div class="stat"><b class="${c} ${sk}">${a}</b><span>${b}</span></div>`).join('');
      $('fcap').textContent = `Each bar is ${RANGE[prefs.range][2]}, as a yearly rate. Above the line, shorts got paid. Square-root scale, so quiet hours stay visible.`;
      bars($('fc'), s, prefs.range); sim(); if (sums && $('sum') && !chain() && !busy) sums();
      $('tolls').innerHTML = SI.settledSince(s, v.end - 8 * 3600).reverse().map(({ h, r, on }) => { const a = r * 1000 * HEDGE; return `<li><span>${local(h, { hour: 'numeric', minute: '2-digit' })}</span><span>${!on ? 'stepped aside' : r > 0 ? 'longs paid' : r < 0 ? 'shorts paid' : 'nobody paid'}</span><b class="${!on ? 'mute' : a >= 0 ? 'up' : 'down'}">${on ? sgn(a, 4) : '$0'}</b></li>`; }).join('');
      SI.relabel();
    }
    function sim() {
      if (!alive) return; const A = simAmt(), r = SI.rates(s), D = +$('simD').value, from = Math.max(0, r.length - D * 24), c = curve(s, A, from), v = stat(s), days = Math.round((r.length - from) / 24);
      $('simAV').textContent = usd(A, 0); $('simA').setAttribute('aria-valuetext', usd(A, 0)); $('simDV').textContent = days === 1 ? '1 day ago' : days + ' days ago'; $('simD').setAttribute('aria-valuetext', $('simDV').textContent); $('simO').className = 'big ' + (c.net < 0 ? 'down' : 'up'); CR.num($('simO'), sgn(c.net));
      $('simN').textContent = `${sgn(c.f)} of funding, less about ${usd(c.c)} in costs.` + (c.out ? ` The vault’s rules had it out of the trade for ${c.out} of those hours, shaded below.` : '');
      const svg = $('simC'), w = svg.clientWidth, h = 150; if (w) {
        const p = c.pts.map(x => x - A), lo = Math.min(0, ...p), hi = Math.max(.001, ...p), n = p.length - 1, X = i => 2 + i / n * (w - 4), Y = z => 8 + (hi - z) / (hi - lo) * (h - 34), line = p.map((z, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(z).toFixed(1)}`).join(''), col = c.net < 0 ? 'var(--down)' : 'var(--up)'; let sh = '';
        for (let i = 0; i <= n;) { if (!c.off[i]) { i++; continue; } let j = i; while (j <= n && c.off[j]) j++; sh += `<rect x="${X(i)}" y="0" width="${Math.max(1, X(Math.min(n, j)) - X(i))}" height="${h - 22}" fill="var(--sky)" opacity=".13"/>`; i = j; }
        svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.innerHTML = sh + `<line x1="0" x2="${w}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--line2)"/><path d="${line}L${X(n)} ${Y(0)}L${X(0)} ${Y(0)}Z" fill="${col}" opacity=".12"/><path d="${line}" fill="none" stroke="${col}" stroke-width="2" stroke-linejoin="round"/><text x="2" y="${h - 4}" fill="var(--mute)" font-size="12">${local(v.end - n * 3600, { month: 'short', day: 'numeric' })}</text><text x="${w - 2}" y="${h - 4}" text-anchor="end" fill="var(--mute)" font-size="12">${local(v.end, { month: 'short', day: 'numeric' })}</text>`;
      }
      const y = f => `<b class="${SI.net(f) < 0 ? 'down' : ''}">${sgn(A * SI.net(f) / 100, 0)}</b>`; $('yr').innerHTML = `<div><span>at the quiet rate, ${pct(3.504)}</span>${y(3.504)}</div><div><span>at the last 7 days’ rate, ${pct(v.fund7)}</span>${y(v.fund7)}</div><div><span>at the last 30 days’ rate, ${pct(v.fund30)}</span>${y(v.fund30)}</div>`;
    }
    view.querySelectorAll('[data-r2]').forEach(b => b.onclick = () => { prefs.range = b.dataset.r2; keep('range'); view.querySelectorAll('[data-r2]').forEach(x => x.setAttribute('aria-pressed', x === b)); data(); $('fc').classList.remove('unveil'); void $('fc').getBoundingClientRect(); $('fc').classList.add('unveil'); });
    ['simA', 'simD'].forEach(id => $(id).addEventListener('input', sim)); sized($('fc'), () => alive && bars($('fc'), s, prefs.range)); sized($('simC'), sim);
    const cd = () => { $('ncd').textContent = SI.clock(SI.toNextHour()); }; cd(); every(cd, 1000);
    function legs(A) { const L = A * HEDGE, m = Math.max(L, 1); $('bal').innerHTML = [['Stock token', L, '#e6d6b8', usd(L, 0)], ['Perp short', L, '#7fa6d6', '−' + usd(L, 0)], ['Margin', A - L, '#ec7a40', usd(A - L, 0)], ['Price exposure', 0, '#a9bd78', '≈ $0']].map(([l, x, c, t]) => `<div class="br"><span>${l}</span><div class="t"><i class="tess" style="width:${Math.max(x ? 2 : .6, x / m * 100)}%;--c:${c}"></i></div><span class="r">${t}</span></div>`).join(''); }

    // ---- practice panel: form, review, the three moves, done
    const num = () => SI.num(amtS), bad = t => fieldErr(act, t), two = x => (Math.floor(x * 100 + 1e-6) / 100).toFixed(2);
    const tabs = () => `<div class="tabs" role="group" aria-label="Deposit or withdraw">${[['dep', 'Deposit'], ['wd', 'Withdraw']].map(([k, l]) => `<button type="button" data-m="${k}" aria-pressed="${mode === k}">${l}</button>`).join('')}</div>`;
    const field = right => `<label class="lb" for="amt">Amount <span>${right}</span></label><div class="field"><input id="amt" inputmode="decimal" autocomplete="off" value="${esc(amtS)}" aria-describedby="err"><span>USDG</span></div><div class="chips">${[100, 1000, 10000].map(x => `<button type="button" data-v="${x}">${x.toLocaleString('en-US')}</button>`).join('')}<button type="button" data-v="max">Max</button></div>`;
    const wireForm = (max, upd) => {
      $('amt').oninput = () => { amtS = $('amt').value; $('err').textContent = ''; act.querySelector('.field').classList.remove('bad'); $('amt').removeAttribute('aria-invalid'); upd(); }; $('amt').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('go').click(); } };
      act.querySelectorAll('.chips button').forEach(b => b.onclick = () => { $('amt').value = amtS = b.dataset.v === 'max' ? max() : b.dataset.v; $('amt').oninput(); });
      act.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { if (busy) return; mode = b.dataset.m; amtS = mode === 'wd' ? max('wd') : '1000'; step = 'form'; panel(); act.querySelector(`[data-m="${mode}"]`).focus(); });
    };
    function practice() {
      const p = held(s), have = () => (mode === 'dep' ? st.cash : held(s) ? worth(held(s)) : 0);
      if (step === 'form') {
        act.style.minHeight = ''; act.innerHTML = tabs() + field(mode === 'dep' ? `${usd(st.cash)} practice money` : p ? `${usd(worth(p))} in this vault` : 'nothing in this vault') + `<div class="kv" id="sum"></div><p class="say err" id="err" role="alert"></p><button class="tile moon wide" id="go" type="button"><span id="goL"></span><small>practice, no real money</small></button>`;
        const upd = () => { const A = num(), a = A > 0 ? A : 0, v = stat(s), k = px[s] && px[s].k, nt = nextToll(s, a); legs(mode === 'dep' ? a : p ? Math.max(0, worth(p) - a) : 0);
          $('sum').innerHTML = mode === 'dep' ? `<div><span>Vault buys</span><b>${k ? (a * HEDGE / k).toFixed(4) : '–'} ${s}</b></div><div><span>Vault shorts the same, on margin of</span><b>${usd(a * (1 - HEDGE))}</b></div><div><span>${v.on ? `Next toll, at ${v.fresh ? 'this hour’s' : 'the last known'} rate` : 'Next toll, while stepped aside'}</span><b class="${nt < 0 ? 'down' : nt > 0 ? 'up' : ''}">${v.on ? sgn(nt, 4) : '$0'}</b></div>` : `<div><span>Left in the vault</span><b>${usd(Math.max(0, have() - a))}</b></div><div><span>Back in practice money</span><b>${usd(a)}</b></div>`;
          CR.swap($('goL'), mode === 'dep' ? 'Review deposit' : 'Review withdrawal'); }; sums = upd;
        wireForm(m => two(m === 'wd' ? (held(s) ? worth(held(s)) : 0) : have()), upd); upd();
        $('go').onclick = () => { settle(); const A = num(), h = have(); if (!String(amtS).trim() || A === 0) return bad('Enter an amount.'); if (!(A > 0)) return bad(NOT_A_NUMBER); if (A > h + 1e-9) return bad(mode === 'dep' ? `You have ${usd(st.cash)} of practice money.` : p ? `You have ${usd(h)} in this vault.` : 'You have nothing in this vault yet.'); if (mode === 'dep' && A < 1) return bad('The smallest practice deposit is $1.'); step = 'review'; panel(); };
      } else if (step === 'review') {
        const A = num(), v = stat(s), k = px[s]; act.style.minHeight = act.offsetHeight + 'px';
        act.innerHTML = `<h2 class="h3" tabindex="-1">Review ${mode === 'dep' ? 'deposit' : 'withdrawal'}</h2><p class="lead">${esc(v.n)} vault, practice money</p><div class="kv">${mode === 'dep' ? `<div><span>You deposit</span><b>${usd(A)}</b></div><div><span>Vault buys</span><b>${k ? (A * HEDGE / k.k).toFixed(4) : '–'} ${s}</b></div><div><span>Vault shorts</span><b>${usd(A * HEDGE)} of the ${s} perp</b></div><div><span>Margin</span><b>${usd(A * (1 - HEDGE))}</b></div><div><span>30-day rate after costs</span><b class="${v.net30 < 0 ? 'down' : ''}">${pct(v.net30)}</b></div>` : `<div><span>You withdraw</span><b>${usd(A)}</b></div><div><span>Vault sells</span><b>${k ? (A * HEDGE / k.b).toFixed(4) : '–'} ${s}</b></div><div><span>Vault closes</span><b>${usd(A * HEDGE)} of the short</b></div>`}</div>
          <p class="mute" style="font-size:14px;margin:14px 0">${mode === 'dep' ? (v.on ? 'Rates move every hour and can turn negative. When they do, you pay.' : 'The vault’s rules have it out of the trade right now, so no tolls until 7-day funding is back over 3%.') : 'A real vault pays withdrawals from a queue. Practice pays at once.'}</p><div class="tiles"><button class="tile bk" id="back" type="button">Back</button><button class="tile moon" id="ok" type="button">Confirm</button></div>`;
        $('back').onclick = () => { step = 'form'; panel(); $('amt').focus(); }; $('ok').onclick = () => { step = 'work'; panel(); }; act.querySelector('.h3').focus();
      } else if (step === 'work') {
        const A = num(), L = mode === 'dep' ? [`Buying the ${s} token`, 'Opening the perp short', 'Tying the rope'] : ['Closing the perp short', `Selling the ${s} token`, 'Sending it back']; act.classList.add('aura'); busy = true;
        act.innerHTML = `<h2 class="h3">${mode === 'dep' ? 'Lying down' : 'Getting up'}</h2><div class="steps3" role="status">${L.map(l => `<div><i></i><span>${l}</span></div>`).join('')}</div>`; const rows = [...act.querySelectorAll('.steps3 div')]; let k = 0;
        const go = () => {
          if (!alive) return; // left the page before it was done: nothing has moved
          rows.forEach((r, i) => { r.className = i < k ? 'ok' : i === k ? 'on' : ''; r.lastChild.classList.toggle('shim', i === k); }); if (k < rows.length) { k++; setTimeout(go, SI.reduced ? 0 : 520); return; }
          moved = mode === 'dep' ? putIn(s, A) : takeOut(s, A); busy = false; acctLabel(); mine(); if (!moved) { step = 'form'; panel(); return bad(mode === 'dep' ? `That money moved while you were here. You have ${usd(st.cash)} now.` : 'Your position changed while you were here. Check the amount.'); } step = 'done'; panel(); }; go();
      } else {
        act.style.minHeight = ''; act.innerHTML = `${CR.ok()}<h2 class="h3" tabindex="-1" style="margin-top:16px">${mode === 'dep' ? 'You’re in the hammock.' : 'Back on your feet.'}</h2><p class="lead" style="margin-top:6px">${mode === 'dep' ? `${usd(moved)} of practice money in the ${s} vault. The next toll lands in ${SI.clock(SI.toNextHour())}.` : `${usd(moved)} is back in your practice money.`}</p>${saveOk ? '' : '<p class="say err">This browser is not saving data, so your practice ends when you close the tab.</p>'}<div class="tiles"><a class="tile moon" id="see" href="#portfolio">See portfolio</a><button class="tile" id="again" type="button">Do another</button></div>`;
        $('again').onclick = () => { step = 'form'; amtS = '1000'; mode = 'dep'; panel(); $('amt').focus(); }; act.querySelector('.h3').focus({ preventScroll: true }); if (mode === 'dep') setTimeout(() => alive && $('see') && CR.burst($('see')), 600);
      }
    }

    // ---- on-chain panel
    const F = (x, d = 2) => CH.format(x, 6, d), sharesFor = (x, A) => { const up = (A * (x.totalShares + 1000000n) + x.totalAssets) / (x.totalAssets + 1n); return A >= x.userAssets || up > x.userShares ? x.userShares : up; }; // rounded up: a request for the minimum must not land a hair under it
    async function readLive() {
      if (!chain() || !CH.vault(s) || (CH.W.acc && !CH.right())) { live = null; return; } const who = CH.W.acc; let got;
      try { const [a, b] = await Promise.all([CH.status(s), CH.requests(s)]); got = { s, who, st: a, reqs: b }; } catch (e) { got = live && live.s === s && live.who === who && live.st ? { ...live, old: true } : { s, who, err: CH.explain(e).text }; }
      if (who !== CH.W.acc) return; live = got; if (got.st && !got.old) cashUSDG = who ? got.st.userCash : null; // a slow answer about another account is not ours
    }
    function onchain() {
      const W = CH.W, say = (h, p, b) => { act.innerHTML = `<h2 class="h3">${h}</h2><p class="lead" style="margin-top:6px">${p}</p><div class="tiles">${b}</div>`; if ($('toP')) $('toP').onclick = () => setMode('practice'); }; legs(num() || 0);
      if (!CH.vault(s)) return say(`No ${s} vault is open yet.`, 'When it opens, deposits happen here, from your own wallet. Until then you can practice on the same real funding.', '<button class="tile moon" id="toP" type="button">Practice instead</button>');
      if (!W.acc) { say(`The ${s} vault takes USDG.`, `USDG is a digital dollar on ${esc(SI.CFG.chain.name)}. Connect a wallet to see your balance and whether it is on the allowlist.`, '<button class="tile moon" id="cn" type="button">Connect wallet</button>'); $('cn').onclick = connectDialog; return; }
      if (!CH.right()) { say('Wrong network.', `Your wallet is on another chain. The vault is on ${esc(SI.CFG.chain.name)}.`, '<button class="tile moon" id="sw" type="button">Switch network</button>'); $('sw').onclick = doSwitch; return; }
      if (pending[s]) { act.classList.add('aura'); act.innerHTML = `<h2 class="h3">Still on its way.</h2><p class="lead" style="margin-top:6px"><span class="shim">${esc(pending[s])} is waiting for your wallet or the network.</span></p><p class="mute" style="font-size:14px">You don’t need to do it again. This page updates when it lands.</p>`; return; }
      if (!live || live.s !== s || live.who !== W.acc) { act.innerHTML = '<div class="sk" style="height:42px;margin-bottom:16px"></div><div class="sk" style="height:60px;margin-bottom:12px"></div><div class="sk" style="height:110px"></div>'; readLive().then(() => { if (alive && chain() && live) { panel(); mine(); } }); return; }
      if (live.err) { say('The vault did not answer.', esc(live.err), '<button class="tile moon" id="rt" type="button">Try again</button>'); $('rt').onclick = () => { live = null; panel(); }; return; }
      const x = live.st, wait = x.userUnlockAt > x.now, stop = mode === 'dep' ? (x.depositsPaused ? 'Deposits are paused right now.' : !x.userAllowed ? 'This wallet is not on the vault’s allowlist. Early vaults are invite only.' : !x.navFresh ? 'The vault’s value report is out of date or being checked. Deposits open again after the next good one.' : x.room < x.minDeposit ? 'The vault is full.' : '') : x.withdrawalsPaused ? 'Withdrawals are paused right now.' : wait && x.userShares > 0n ? `New shares stay put for a day after a deposit. You can ask from ${local(Number(x.userUnlockAt))}.` : '';
      act.innerHTML = tabs() + (stop ? `<p class="note">${stop}</p>` : '') + field(mode === 'dep' ? `${F(x.userCash)} in your wallet` : `${F(x.userAssets)} in this vault`) + `<div class="kv" id="sum"></div>${mode === 'dep' && !stop ? `<p class="note">Not audited. A program reports what your shares are worth. Withdrawals wait in a queue, and can be paused.</p>${CR.box('ck1', 'I may use this vault where I live, and I can afford to lose all of this. <a href="how.html#risks" target="_blank" rel="noopener">Read the risks</a>.', ack)}` : ''}<p class="say err" id="err" role="alert"></p><button class="tile moon wide" id="go" type="button" ${stop ? 'disabled' : ''}><span id="goL"></span><small id="goS">real money, from your wallet</small></button>`;
      const upd = () => { const A = CH.parse(amtS) ?? 0n, need = mode === 'dep' && x.userAllowance < A; legs(Number(A) / 1e6);
        $('sum').innerHTML = mode === 'dep' ? `<div><span>You get</span><b>${CH.format(x.toShares(A), 12, 4)} ax${s}</b></div><div><span>Vault total, after</span><b>${F(x.totalAssets + A, 0)} of ${F(x.depositCap, 0)} USDG</b></div><div><span>Smallest deposit</span><b>${F(x.minDeposit, 0)} USDG</b></div>` : `<div><span>Joins the queue as</span><b>${CH.format(sharesFor(x, A), 12, 4)} ax${s}</b></div><div><span>Ready in the vault now</span><b>${F(x.idle > x.queuedAssets ? x.idle - x.queuedAssets : 0n)} USDG</b></div><div><span>Price</span><b>set when it is paid</b></div>`;
        CR.swap($('goL'), mode === 'wd' ? 'Request withdrawal' : need ? `Approve ${F(A)} USDG` : 'Deposit'); };
      wireForm(m => { const y = (m || mode) === 'wd' ? x.userAssets : [x.userCash, x.room].sort((a, b) => (a < b ? -1 : 1))[0]; return CH.format(y, 6, 6).replace(/,/g, ''); }, upd); upd();
      if ($('ck1')) $('ck1').onchange = () => { ack = $('ck1').checked; $('err').textContent = ''; }; $('go').onclick = () => submit(x);
    }
    async function submit(x) {
      const A = CH.parse(amtS), from = CH.W.acc, dep = mode === 'dep'; if (A == null) return bad(/\.\d{7,}$/.test(amtS.trim()) ? 'USDG has 6 decimals at most.' : NOT_A_NUMBER); if (A <= 0n) return bad('Enter an amount.');
      if (dep) { if (A > x.userCash) return bad(`Your wallet holds ${F(x.userCash)} USDG.`); if (A < x.minDeposit) return bad(`The smallest deposit is ${F(x.minDeposit, 0)} USDG.`); if (A > x.room) return bad(`The vault has room for ${F(x.room)} USDG.`); if (!ack) { $('err').textContent = 'Tick the box to go on.'; CR.shake(act.querySelector('.ck')); return; } }
      else { if (A > x.userAssets) return bad(`You have ${F(x.userAssets)} USDG in this vault.`); if (A < x.minDeposit && A < x.userAssets) return bad(`Ask for at least ${F(x.minDeposit, 0)} USDG, or all of it.`); }
      const say = t => { const l = alive && $('goS'); if (l) { l.textContent = t; l.classList.add('shim2'); } }; act.querySelectorAll('button,input').forEach(b => { b.disabled = true; }); act.classList.add('aura'); act.setAttribute('aria-busy', 'true');
      busy = true; pending[s] = dep ? `Your ${F(A)} USDG deposit` : 'Your withdrawal request'; let h, err, approved = false;
      const go = async (k, tx) => { say('Waiting for your wallet'); const t = tx().then(y => { say('Confirming on the chain'); return y; }); return track(s, k, A, () => t); };
      try {
        if (dep) { if (x.userAllowance < A) { await go('approve', () => CH.approve(from, s, A)); approved = true; if (alive) CR.swap($('goL'), 'Deposit'); x = await CH.status(s); if (x.who !== from) throw Object.assign(new Error('Your wallet switched to another account, so the deposit was stopped. Only the approval went through.'), { ours: true }); } h = await go('deposit', () => CH.deposit(from, s, A, x.toShares(A) * 995n / 1000n)); }
        else h = await go('redeem', () => CH.redeem(from, s, sharesFor(x, A)));
      } catch (e) { err = CH.explain(e); if (approved && !err.sent && !/approval/i.test(err.text)) err.text = err.text.replace(/ ?Nothing was sent\.$/, '') + ' The approval went through. No USDG moved.'; }
      delete pending[s]; busy = false; if (alive) { act.classList.remove('aura'); act.removeAttribute('aria-busy'); await readLive(); }
      if (!alive || !chain()) { CR.toast(err ? esc(err.text) : dep ? `${F(A)} USDG is in the ${s} vault.` : `Your ${s} withdrawal is in the queue.`, { kind: err ? 'no' : 'ok', ms: 12000 }); if (current && current.wallet) current.wallet(); return; }
      if (err) { panel(); if ($('err')) $('err').textContent = err.text; CR.shake(act); mine(); return; }
      const u = CH.tx(h); act.innerHTML = `${CR.ok()}<h2 class="h3" tabindex="-1" style="margin-top:16px">${dep ? 'You’re in the hammock.' : 'You’re in the queue.'}</h2><p class="lead" style="margin-top:6px">${dep ? `${F(A)} USDG is in the ${s} vault.` : 'The vault brings USDG home from the exchange and pays you at that moment’s price. There is no deadline. You can cancel until it is paid.'}</p><div class="tiles"><button class="tile moon" id="again" type="button">Done</button>${u ? `<a class="tile" href="${esc(u)}" target="_blank" rel="noopener">See it on the explorer</a>` : ''}</div>`;
      $('again').onclick = () => { step = 'form'; amtS = '1000'; panel(); if ($('amt')) $('amt').focus(); }; act.querySelector('.h3').focus({ preventScroll: true }); if (dep) setTimeout(() => alive && $('again') && CR.burst($('again')), 600); mine();
    }
    // ---- what you hold here
    function mine() {
      if (!alive) return; const el = $('mine');
      if (!chain()) { const p = held(s); el.hidden = !p; if (p) el.innerHTML = `<h2 class="h3">Your practice position</h2><p class="lead">Since ${local(p.since, { month: 'short', day: 'numeric' })}</p><div class="kv"><div><span>Worth</span><b>${usd(worth(p), 4)}</b></div><div><span>Funding collected</span><b class="${p.f < 0 ? 'down' : 'up'}">${sgn(p.f, 4)}</b></div><div><span>Estimated costs</span><b>−${usd(p.c, 4)}</b></div></div>`; return; }
      const x = live && live.s === s && live.who === CH.W.acc && live.st; el.hidden = !x || (!x.userShares && !live.reqs.length); if (el.hidden) return;
      const out = x.lighterEquity + x.pendingInbound > 0n;
      el.innerHTML = `<h2 class="h3">Your position</h2><div class="kv" style="margin-top:12px"><div><span>Worth, at the last report</span><b>${F(x.userAssets)} USDG</b></div><div><span>Shares</span><b>${CH.format(x.userShares, 12, 4)}</b></div>${out ? `<div><span>Report from</span><b>${local(Number(x.lastReport))}</b></div>` : ''}</div>${live.old ? '<p class="note" style="margin-top:12px">The network is not answering, so this is the last answer we had. Trying again.</p>' : ''}${x.navFresh ? '' : '<p class="note" style="margin-top:12px">The value report is out of date or being checked, so this number may be wrong. Payouts wait for the next good one.</p>'}${live.reqs.length ? `<h3 class="h4">Withdrawals</h3><ul class="rq">${live.reqs.map(r => `<li><span>${CH.format(r.shares, 12, 4)} ax${s}<small>${local(r.at)}</small></span>${r.state === 0 ? `<button class="pill" type="button" data-cx="${r.id}" ${cancelling.has(s + r.id) ? 'disabled>Waiting' : '>Cancel'}</button>` : `<em>${r.state === 1 ? 'paid' : 'cancelled'}</em>`}</li>`).join('')}</ul>` : ''}`;
      el.querySelectorAll('[data-cx]').forEach(b => b.onclick = async () => { const key = s + b.dataset.cx; cancelling.add(key); b.disabled = true; b.textContent = 'Waiting'; let err; try { await track(s, 'cancel', 0, () => CH.cancel(CH.W.acc, s, BigInt(b.dataset.cx))); } catch (e) { err = CH.explain(e).text; } cancelling.delete(key); CR.toast(err ? esc(err) : 'Cancelled. The shares are back in your wallet.', { kind: err ? 'no' : 'ok' }); if (!alive) return; await readLive(); mine(); if (!busy) panel(); });
    }
    function panel() { if (!alive) return; act.classList.remove('aura'); chain() ? onchain() : practice(); }
    panel(); mine(); data();
    current = { data: () => { data(); if (!busy) mine(); }, wallet: () => { if (busy) return; live = null; step = 'form'; panel(); mine(); } };
    if (chain() && CH.vault(s)) every(async () => { if (busy || pending[s] || document.hidden || !live) return; const bad = live.err; await readLive(); if (!alive || busy) return; mine(); if (bad && live && !live.err) panel(); }, 20000);
  }
  let current = null;

  // ---------- compare ----------
  function compare() {
    view.innerHTML = head('Compare', 'The six side by side, on the same 30 days.') + `<div class="card" style="margin-bottom:10px"><h2 class="h3">$10,000 in each, 30 days ago</h2><p class="lead">What it would have added by now, after estimated costs and the vault’s rules. Tap a stock to pick it out.</p><div class="chart"><svg id="cc" role="group" aria-label="Six lines, one per stock. The same rates are in the table below."></svg></div></div><div class="board rows" id="cb" role="table" aria-label="Funding by stock"></div>`;
    let hot = 'NVDA'; const C = {};
    const draw = () => { const svg = $('cc'), w = svg.clientWidth, h = 300; if (!w) return; SI.SYMS.forEach(s => { C[s] = curve(s, 10000).pts.map(x => x - 10000); });
      const all = Object.values(C).flat(), lo = Math.min(0, ...all), hi = Math.max(...all) * 1.05, R = 104, n = C.NVDA.length - 1, X = i => 44 + i / n * (w - 44 - R), Y = v => 10 + (hi - v) / (hi - lo) * (h - 40), stp = [1, 2, 5, 10, 20, 50, 100].find(x => (hi - lo) / x < 6) || 200, T = []; for (let t = Math.ceil(lo / stp) * stp; t < hi; t += stp) T.push(t);
      const ends = SI.SYMS.map(s => ({ s, v: C[s][C[s].length - 1], y: Y(C[s][C[s].length - 1]) })).sort((a, b) => a.y - b.y); for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 25); const over = ends[5].y - (h - 34); if (over > 0) for (let i = 5; i >= 0; i--) ends[i].y = Math.min(ends[i].y, h - 34 - (5 - i) * 25);
      const path = s => C[s].map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join('');
      svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.innerHTML = T.map(t => `<line x1="44" x2="${w - R}" y1="${Y(t)}" y2="${Y(t)}" stroke="${t ? 'var(--line)' : 'var(--mute)'}"/><text x="36" y="${Y(t) + 4}" text-anchor="end" fill="var(--mute)" font-size="11.5" font-family="var(--mono)">${t < 0 ? '−' : ''}$${Math.abs(t)}</text>`).join('') + [...SI.SYMS.filter(s => s !== hot), hot].map(s => `<path d="${path(s)}" fill="none" stroke="${s === hot ? 'var(--moon2)' : 'var(--faint)'}" stroke-width="${s === hot ? 2.6 : 1.6}" stroke-linejoin="round"/>`).join('')
        + ends.map(e => `<g data-h="${e.s}" tabindex="0" role="button" aria-label="Pick out ${e.s}" style="cursor:pointer"><rect x="${w - R + 4}" y="${e.y - 12}" width="${R - 4}" height="24" fill="transparent"/><text x="${w - R + 10}" y="${e.y + 4}" fill="${e.s === hot ? 'var(--ink)' : 'var(--mute)'}" font-size="12.5" font-family="var(--mono)">${e.s} ${sgn(e.v, 0)}</text></g>`).join('') + `<text x="44" y="${h - 6}" fill="var(--mute)" font-size="12">${local(SI.end - n * 3600, { month: 'short', day: 'numeric' })}</text><text x="${w - R}" y="${h - 6}" text-anchor="end" fill="var(--mute)" font-size="12">${local(SI.end, { month: 'short', day: 'numeric' })}</text>`;
      svg.onpointerdown = e => { if (e.target.closest('[data-h]')) return; const b = svg.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top; if (x < 44 || x > w - R) return; const i = Math.round((x - 44) / (w - 44 - R) * n), near = SI.SYMS.map(s => [s, Math.abs(Y(C[s][Math.min(n, Math.max(0, i))]) - y)]).sort((a, b) => a[1] - b[1])[0]; if (near && near[0] !== hot) { hot = near[0]; draw(); } }; // on a phone the whole chart is the target: the nearest line is picked
      svg.querySelectorAll('[data-h]').forEach(g => { g.onclick = () => { hot = g.dataset.h; draw(); }; g.onpointerenter = e => { if (e.pointerType === 'mouse' && hot !== g.dataset.h) { hot = g.dataset.h; draw(); } }; g.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); hot = g.dataset.h; draw(); svg.querySelector(`[data-h="${hot}"]`).focus(); } }; }); };
    sized($('cc'), draw); offs.push(mountBoard($('cb'))); current = { data: draw }; SI.relabel();
  }

  // ---------- portfolio ----------
  function portfolio() { chain() ? portChain() : portPractice(); }
  function portPractice() {
    const P = open();
    if (!P.length) { view.innerHTML = head('Portfolio', `${usd(st.cash)} of practice money, ready to lie down.`, '') + empty('Nobody in the hammock yet', 'Pick a vault and lie down. The first toll lands at the top of the next hour.', '<a class="tile moon" href="#vaults">Browse vaults</a>'); return; }
    const net = st.f - st.c, w = P.reduce((a, [s, p]) => a + worth(p) * stat(s).net30, 0) / inVaults(), next = P.reduce((a, [s, p]) => a + nextToll(s, worth(p)), 0), days = {};
    st.tolls.forEach(([h, , a, c]) => { const d = new Date(h * 1000); d.setHours(0, 0, 0, 0); days[+d] = (days[+d] || 0) + a - c; }); const D = Object.entries(days).map(([d, a]) => [+d, a]).sort((a, b) => a[0] - b[0]).slice(-30), mx = Math.max(1e-9, ...D.map(d => Math.abs(d[1])));
    view.innerHTML = head('Portfolio', 'Practice money on real tolls. Values move when an hour settles.') + `
      <div class="card" style="margin-bottom:10px"><div class="stats"><div class="stat"><b data-n="${esc(usd(inVaults()))}"></b><span>in vaults</span></div><div class="stat"><b data-n="${esc(usd(st.cash))}"></b><span>free practice money</span></div><div class="stat"><b class="${net < 0 ? 'down' : 'up'}" data-n="${esc(sgn(net, 4))}"></b><span>collected less costs, closed ones too</span></div><div class="stat"><b class="${next < 0 ? 'down' : ''}">${sgn(next, 4)}</b><span>next toll, in <span class="mono" id="ncd"></span></span></div><div class="stat"><b>${pct(w)}</b><span>30-day rate after costs</span></div></div></div>
      <div class="pos rows"><div class="row th"><span>Vault</span><span class="r">Put in</span><span class="r">Worth</span><span class="r">Funding</span><span class="r">Costs</span><span></span></div>${P.map(([s, p]) => `<div class="row"><a href="#${s.toLowerCase()}" class="who2">${lg(s)}<span><b>${s}</b><small>${stat(s).on ? esc(V(s).n) : 'stepped aside'}</small></span></a><span class="r" data-l="Put in">${usd(p.put)}</span><span class="r" data-l="Worth">${usd(worth(p), 4)}</span><span class="r ${p.f < 0 ? 'down' : 'up'}" data-l="Funding">${sgn(p.f, 4)}</span><span class="r" data-l="Costs">−${usd(p.c, 4)}</span><a class="pill" href="#${s.toLowerCase()}">Manage</a></div>`).join('')}</div>
      ${D.length ? `<div class="card" style="margin-top:10px"><h2 class="h3">Day by day</h2><p class="lead">Funding less costs, all vaults.</p><ul class="dbd">${D.slice().reverse().slice(0, 14).map(([d, a]) => `<li><span>${local(d / 1000, { month: 'short', day: 'numeric' })}</span><div><i class="tess ${a < 0 ? 'neg' : ''}" style="width:${Math.max(1, Math.abs(a) / mx * 100).toFixed(1)}%"></i></div><b class="${a < 0 ? 'down' : 'up'}">${sgn(a, 4)}</b></li>`).join('')}</ul></div>` : '<p class="mute fine">The first toll lands at the top of the hour. Keep the tab, or come back: missed hours are added from the real record, up to 30 days back.</p>'}
      <div class="tiles" style="margin-top:14px"><button class="pill" id="cs" type="button">Download history</button></div>`;
    view.querySelectorAll('[data-n]').forEach(b => { const t = b.dataset.n; b.removeAttribute('data-n'); CR.num(b, t); }); $('cs').onclick = csvTolls; const cd = () => { $('ncd').textContent = SI.clock(SI.toNextHour()); }; cd(); every(cd, 1000); current = { data: render }; SI.relabel();
  }
  async function portChain() {
    const W = CH.W, on = SI.SYMS.filter(s => CH.vault(s)), h = head('Portfolio', 'Your wallet’s vault shares.', '');
    current = { wallet: render }; const stop = (t, p, b) => { view.innerHTML = h + empty(t, p, b); if ($('toP')) $('toP').onclick = () => setMode('practice'); if ($('cn')) $('cn').onclick = W.acc ? doSwitch : connectDialog; };
    if (!on.length) return stop('No vault is open yet', 'When the first one opens, what you hold shows up here.', '<button class="tile moon" id="toP" type="button">Practice instead</button>'); if (!W.acc) return stop('Connect to see what you hold', 'Your address is all this page reads.', '<button class="tile moon" id="cn" type="button">Connect wallet</button>'); if (!CH.right()) return stop('Wrong network', `The vaults are on ${esc(SI.CFG.chain.name)}.`, '<button class="tile moon" id="cn" type="button">Switch network</button>');
    view.innerHTML = h + '<div class="card sk" style="height:120px"></div>'; const who = W.acc, R = await Promise.all(on.map(async s => { try { return { s, x: await CH.status(s), q: await CH.requests(s) }; } catch (e) { return { s, e: CH.explain(e).text }; } })); if (route !== 'portfolio' || !chain() || who !== CH.W.acc) return;
    const bad = R.filter(r => r.e), held = R.filter(r => r.x && (r.x.userShares > 0n || r.q.some(z => z.state === 0))), cash = R.find(r => r.x); if (cash) cashUSDG = cash.x.userCash;
    if (!held.length && !bad.length) return stop('Nobody in the hammock yet', `Your wallet has ${cash ? CH.format(cash.x.userCash) : '0'} USDG and no vault shares.`, '<a class="tile moon" href="#vaults">Browse vaults</a>');
    view.innerHTML = h + `<div class="card unveil" style="margin-bottom:10px"><div class="stats"><div class="stat"><b>${CH.format(held.reduce((a, r) => a + r.x.userAssets, 0n))}</b><span>USDG in vaults</span></div><div class="stat"><b>${cash ? CH.format(cash.x.userCash) : '–'}</b><span>USDG in your wallet</span></div></div></div><div class="pos live rows"><div class="row th"><span>Vault</span><span class="r">Shares</span><span class="r">Worth</span><span class="r">In the queue</span><span></span></div>${held.map(({ s, x, q }) => `<div class="row"><a href="#${s.toLowerCase()}" class="who2">${lg(s)}<span><b>${s}</b><small>${esc(V(s).n)}</small></span></a><span class="r" data-l="Shares">${CH.format(x.userShares, 12, 4)}</span><span class="r" data-l="Worth">${CH.format(x.userAssets)}</span><span class="r" data-l="In the queue">${CH.format(x.toAssets(q.filter(z => z.state === 0).reduce((a, z) => a + z.shares, 0n)))}</span><a class="pill" href="#${s.toLowerCase()}">Manage</a></div>`).join('')}</div>${bad.map(r => `<p class="say err">${r.s}: ${esc(r.e)}</p>`).join('')}`;
  }

  // ---------- activity ----------
  let more = 40;
  function activity() {
    current = { data: activity };
    if (chain()) {
      const T = txs(), n = { approve: 'Approval', deposit: 'Deposit', redeem: 'Withdrawal request', cancel: 'Cancelled a request' }, how = { ok: '', sent: 'not confirmed yet', failed: 'failed, nothing moved' }; current = { data: () => {}, wallet: activity };
      view.innerHTML = head('Activity', 'Transactions you sent from this browser.', '') + (T.length ? `<div class="rows">${T.map(t => `<div class="row ev"><span class="mono mute">${local(t.t)}</span><span class="w3">${lg(t.s, 's')}<span>${n[t.k] || 'Transaction'}, ${esc(t.s)}${how[t.st] ? `<small class="${t.st === 'failed' ? 'down' : 'mute'}">${how[t.st]}</small>` : ''}</span></span><span class="r">${/^\d+$/.test(t.a) && t.a !== '0' ? CH.format(BigInt(t.a)) + ' USDG' : ''}${CH.tx(t.h) ? `<small><a href="${esc(CH.tx(t.h))}" target="_blank" rel="noopener">explorer</a></small>` : ''}</span></div>`).join('')}</div>` : empty('Nothing yet', 'Deposits and withdrawal requests you sign show up here.', '<a class="tile moon" href="#vaults">Browse vaults</a>'));
      if (T.some(t => t.st === 'sent')) recheck().then(k => { if (k && route === 'activity' && chain()) activity(); }); return;
    }
    const E = [...st.ev.map(e => ({ t: e.t, s: e.s, k: e.k === 'dep' ? 'Deposit' : 'Withdrawal', a: e.k === 'dep' ? -e.a : e.a, d: 2 })), ...st.tolls.map(([h, s, a, , on]) => ({ t: h, s, k: on ? (a < 0 ? 'Toll, paid out' : 'Toll') : 'Stepped aside', a, d: 4 }))].sort((a, b) => b.t - a.t); let day = '';
    view.innerHTML = head('Activity', 'Practice deposits, withdrawals and every hourly toll, newest first.') + (E.length ? `<div class="rows">${E.slice(0, more).map(e => { const d = local(e.t, { weekday: 'long', month: 'short', day: 'numeric' }), hd = d !== day ? `<h2 class="dayh">${d}</h2>` : ''; day = d; return `${hd}<div class="row ev"><span class="mono mute">${local(e.t, { hour: 'numeric', minute: '2-digit' })}</span><span class="w3">${lg(e.s, 's')}${e.k}, ${e.s}</span><b class="r ${e.a > 0 ? 'up' : e.d === 4 && e.a < 0 ? 'down' : ''}">${sgn(e.a, e.d)}</b></div>`; }).join('')}</div><div class="tiles" style="margin-top:16px">${E.length > more ? '<button class="pill" id="mr" type="button">Show more</button>' : ''}<button class="pill" id="cs" type="button">Download history</button></div>` : empty('Nothing yet', 'Deposits, withdrawals and hourly tolls show up here.', '<a class="tile moon" href="#vaults">Browse vaults</a>'));
    if ($('mr')) $('mr').onclick = () => { more += 60; activity(); }; if ($('cs')) $('cs').onclick = csvTolls; SI.relabel();
  }

  // ---------- router ----------
  function prices() { view.querySelectorAll('[data-px]').forEach(b => { const p = px[b.dataset.px]; if (p) CR.num(b, usd(p.mid)); }); }
  const TITLES = { vaults: 'Vaults', compare: 'Compare', portfolio: 'Portfolio', activity: 'Activity' };
  function render() {
    offs.forEach(f => f()); offs = []; current = null;
    const h = location.hash.slice(1).toLowerCase(), sym = h.toUpperCase(); route = SI.SYMS.includes(sym) ? sym : has(TITLES, h) ? h : 'vaults';
    document.querySelectorAll('[data-route]').forEach(a => { const on = a.dataset.route === (has(TITLES, route) && route !== 'compare' ? route : 'vaults'); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    document.title = `${TITLES[route] || route + ' vault'} · Ataraxa`;
    ({ vaults, compare, portfolio, activity }[route] || (() => detail(route)))();
    view.querySelectorAll('input[type=range]').forEach(r => { fillRange(r); r.addEventListener('input', () => fillRange(r)); }); prices();
  }
  addEventListener('hashchange', () => { render(); scrollTo({ top: 0, behavior: 'instant' }); view.classList.remove('unveil'); void view.offsetWidth; view.classList.add('unveil'); view.querySelector('h1')?.focus({ preventScroll: true }); });
  addEventListener('keydown', e => { if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && !e.metaKey && !e.ctrlKey && $('q')) { e.preventDefault(); $('q').focus(); } });
  addEventListener('storage', e => { if (e.key === UK) { const was = prefs.mode; Object.assign(prefs, clean(store.get(UK, {}))); if (prefs.mode !== was) { if (Object.keys(pending).length) prefs.mode = was; else { acctLabel(); return render(); } } if (route === 'vaults') grid(); return; } if (e.key === TK) { if (route === 'activity' && chain()) activity(); return; } if (e.key === PK) { st = load(); acctLabel(); if (route === 'portfolio' || route === 'activity') render(); else if (current && current.data) current.data(); } });
  SI.onPrices(p => { px = p; prices(); });
  let boot = settle(); // hours the page already knew about when it opened: announced together with the first live answer
  function tolls() { const g = settle(); if (boot) { g.n += boot.n; g.sum += boot.sum; for (const k in boot.got) g.got[k] = (g.got[k] || 0) + boot.got[k]; boot = null; } acctLabel(); runAlerts(g); return g; }
  SI.onFunding(() => { const g = tolls(); if (route === 'vaults') { grid(); } else if (current && current.data) { if (route !== 'activity' && route !== 'portfolio' || g.n) current.data(); } });
  let wk = ''; CH.on(W => { const k = [W.acc, W.chain].join(); acctLabel(); if (k === wk) return; wk = k; cashUSDG = null; if (chain()) { if (current && current.wallet) current.wallet(); if (W.acc && CH.right()) CH.usdg().then(b => { cashUSDG = b; }).catch(() => {}); } });
  Promise.race([SI.ready, new Promise(r => setTimeout(r, 3500))]).then(() => { isReady = true; if (boot) tolls(); if (CH.W.acc) recheck(); if (route === 'vaults') { grid(); $('grid').classList.add('unveil'); } else if (current && current.data) current.data(); });
  CR.goo([{ icon: 'scale', label: 'Compare all six', run: () => { location.hash = 'compare'; } }, { icon: 'bell', label: 'Set alerts', run: alertsDialog }, { icon: 'down', label: 'Download 30 days of funding', run: csvFunding }]); // on phones these live in the account menu instead
  acctLabel(); render();
}

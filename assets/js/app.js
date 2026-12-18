// The Ataraxa app: demo wallet, vaults, deposit and withdraw flow, positions and activity. Nothing here touches real money.
{
  const $ = id => document.getElementById(id), view = $('view'), YEAR = 365 * 24 * 3600e3, KEY = 'ataraxa-demo-v1';
  const fresh = () => ({ on: false, usdc: 25000, pos: {}, ev: [] });
  let st; try { st = JSON.parse(localStorage.getItem(KEY)) || fresh(); } catch (e) { st = fresh(); }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
  let px = {}, timers = [], route = '';
  const V = s => SI.VAULTS.find(v => v.s === s);
  const earned = (s, p, t = Date.now()) => p.acc + p.amt * SI.stats(s).net / 100 * Math.max(0, t - p.t0) / YEAR;
  const value = (s, p, t) => p.amt + earned(s, p, t);
  const num = v => Math.max(0, parseFloat(String(v || '').replace(/[,$\s]/g, '')) || 0);
  const tmr = (f, ms) => { const id = setInterval(f, ms); timers.push(id); };
  const feedChip = '<span class="feed"><i></i><b>price snapshot</b></span>';

  // ---------- wallet ----------
  function walletUI() {
    const b = $('wallet');
    b.textContent = st.on ? `Demo · ${SI.usd(st.usdc, 0)}` : 'Connect demo wallet';
    b.classList.toggle('moon', !st.on);
  }
  function connect(after) {
    const m = $('modal');
    m.innerHTML = `<div class="card" role="dialog" aria-modal="true" aria-labelledby="mt"><h3 id="mt">Connect a demo wallet</h3>
      <p class="lead" style="margin-top:8px">No real wallet and no real money. You get 25,000 demo USDC to try the vaults, and everything stays in this browser.</p>
      <div class="tiles"><button class="tile moon" id="mOk" type="button">Use demo wallet<small>25,000 demo USDC</small></button><button class="tile" id="mNo" type="button">Not now</button></div></div>`;
    m.hidden = false; $('mOk').focus();
    const close = () => { m.hidden = true; m.innerHTML = ''; removeEventListener('keydown', esc); };
    const esc = e => { if (e.key === 'Escape') close(); };
    addEventListener('keydown', esc);
    m.onclick = e => { if (e.target === m) close(); };
    $('mNo').onclick = close;
    $('mOk').onclick = () => { st.on = true; save(); close(); walletUI(); after ? after() : render(); };
  }
  $('wallet').addEventListener('click', e => {
    e.stopPropagation();
    if (!st.on) return connect();
    const m = $('wmenu'); m.hidden = !m.hidden;
    if (!m.hidden) {
      const inV = Object.entries(st.pos).reduce((a, [s, p]) => a + value(s, p), 0);
      m.innerHTML = `<p>Demo wallet<br><b class="mono" style="color:var(--ink);font-size:14px">${SI.usd(st.usdc)} USDC</b> free, ${SI.usd(inV)} in vaults</p>
        <button type="button" id="wPort">Portfolio</button><button type="button" id="wReset">Reset the demo</button><button type="button" id="wOff">Disconnect</button>`;
      $('wPort').onclick = () => { m.hidden = true; location.hash = 'portfolio'; };
      $('wReset').onclick = () => { st = fresh(); st.on = true; save(); m.hidden = true; walletUI(); render(); };
      $('wOff').onclick = () => { st.on = false; save(); m.hidden = true; walletUI(); render(); };
    }
  });
  addEventListener('click', e => { const m = $('wmenu'); if (!m.hidden && !m.contains(e.target)) m.hidden = true; });

  // ---------- pieces ----------
  function spark(s, w = 300, h = 34) {
    const f = SI.funding(s), d = []; for (let i = 0; i < f.length; i += 6) d.push(f.slice(i, i + 6).reduce((a, b) => a + b, 0) / 6);
    const lo = Math.min(0, ...d), hi = Math.max(...d), X = i => i / (d.length - 1) * w, Y = v => h - 2 - (v - lo) / (hi - lo || 1) * (h - 4);
    const p = d.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join('');
    return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><path d="${p}L${w} ${h}L0 ${h}Z" fill="var(--up)" opacity=".12"/><path d="${p}" fill="none" stroke="var(--up)" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>`;
  }
  function chart(svg, s) {
    const w = svg.clientWidth, h = 210; if (!w) return;
    const f = SI.funding(s).map(x => x * 8760 * 100), lo = Math.min(0, ...f), hi = Math.max(...f) * 1.08;
    const L = 38, T = 8, B = 24, ih = h - T - B, iw = w - L - 4, y = v => T + (hi - v) / (hi - lo) * ih, bw = iw / f.length;
    const top = hi >= 10 ? Math.floor(hi / 10) * 10 : Math.floor(hi);
    let o = `<line x1="${L}" x2="${w}" y1="${y(top)}" y2="${y(top)}" stroke="var(--line2)" stroke-dasharray="2 4"/><text x="${L - 8}" y="${y(top) + 4}" text-anchor="end" fill="var(--mute)" font-size="11" font-family="var(--mono)">${top}%</text><text x="${L - 8}" y="${y(0) + 4}" text-anchor="end" fill="var(--mute)" font-size="11" font-family="var(--mono)">0</text>`;
    o += f.map((v, i) => { const x = L + i * bw + .5, a = y(0), b = y(v); return `<rect x="${x.toFixed(1)}" y="${Math.min(a, b).toFixed(1)}" width="${Math.max(1, bw - 1).toFixed(1)}" height="${Math.max(1, Math.abs(b - a)).toFixed(1)}" rx="1" fill="${v < 0 ? 'var(--down)' : 'var(--up)'}" data-i="${i}"/>`; }).join('');
    o += `<line x1="${L}" x2="${w}" y1="${y(0)}" y2="${y(0)}" stroke="var(--mute)" stroke-opacity=".5"/><text x="${L}" y="${h - 4}" fill="var(--mute)" font-size="12">7 days ago</text><text x="${w}" y="${h - 4}" text-anchor="end" fill="var(--mute)" font-size="12">now</text><rect class="hit" x="${L}" y="0" width="${iw}" height="${h - B}" fill="transparent"/>`;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.innerHTML = o;
    const tt = svg.parentNode.querySelector('.tt'), now = Date.now(), hit = svg.querySelector('.hit');
    hit.onpointermove = e => { const r = svg.getBoundingClientRect(), i = Math.min(f.length - 1, Math.max(0, Math.floor((e.clientX - r.left - L) / bw))), d = new Date(now - (f.length - 1 - i) * 3600e3);
      tt.textContent = `${d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric' })} · ${f[i].toFixed(1)}% a year`; tt.style.left = (L + (i + .5) * bw) + 'px'; tt.style.top = Math.min(y(f[i]), y(0)) + 'px'; tt.style.opacity = 1;
      svg.querySelectorAll('rect[data-i]').forEach(b => b.setAttribute('opacity', +b.dataset.i === i ? 1 : .45)); };
    hit.onpointerleave = () => { tt.style.opacity = 0; svg.querySelectorAll('rect[data-i]').forEach(b => b.removeAttribute('opacity')); };
  }
  const ascii = msg => `<div class="empty card"><div><h3>${msg[0]}</h3><p class="mute" style="margin:8px 0 18px">${msg[1]}</p><div class="tiles">${msg[2]}</div></div>
    <div class="ascii" id="asc" tabindex="0" role="img" aria-label="Animated text drawing of a figure swaying in a hammock between two saguaros"><pre aria-hidden="true"></pre><canvas aria-hidden="true"></canvas><span class="ct">01/12</span><span class="tip">hover or tap</span></div></div>`;

  // ---------- views ----------
  let filt = 'all', sortK = 'apr';
  function vaults() {
    const list = SI.VAULTS.filter(v => filt === 'all' || v.t === filt).map(v => ({ ...SI.stats(v.s) }))
      .sort((a, b) => sortK === 'apr' ? b.avg - a.avg : sortK === 'tvl' ? b.tvl - a.tvl : a.s < b.s ? -1 : 1);
    view.innerHTML = `<div class="app-h"><div><h1>Vaults</h1><p class="lede" style="margin-top:8px">Six stock tokens. Each vault holds the token, shorts its perp and keeps the hourly toll.</p></div>${feedChip}</div>
      <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:12px">
        <div class="tiles" role="group" aria-label="Filter">${['all', 'calm', 'steady', 'spicy'].map(t => `<button class="pill" type="button" data-f="${t}" aria-pressed="${t === filt}">${t === 'all' ? 'All six' : t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div>
        <div class="tiles" role="group" aria-label="Sort">${[['apr', 'Highest APR'], ['tvl', 'Most deposits'], ['az', 'A to Z']].map(([k, l]) => `<button class="pill" type="button" data-k="${k}" aria-pressed="${k === sortK}">${l}</button>`).join('')}</div></div>
      <div class="vgrid">${list.map(v => `<a class="vc" href="#${v.s.toLowerCase()}">
        <div class="img"><img src="assets/art/${v.art}.jpg" alt="" loading="lazy"><span class="lg"><img src="${SI.logo(v.s)}" alt=""></span><span class="tag">${v.t}</span></div>
        <div class="bd"><div class="nm"><b>${SI.esc(v.n)}</b><span>${v.s}</span></div>
        <div class="stats" style="grid-template-columns:repeat(3,minmax(0,1fr));gap:10px"><div class="stat"><b data-px="${v.s}" style="font-size:20px">–</b><span>token</span></div><div class="stat"><b style="font-size:20px;color:var(--moon2)">${SI.pct(v.avg)}</b><span>7-day APR</span></div><div class="stat"><b style="font-size:20px">${SI.big(v.tvl)}</b><span>deposits</span></div></div>
        <div class="sp">${spark(v.s)}</div><div class="bar"><i style="width:${(v.tvl / v.cap * 100).toFixed(0)}%"></i></div>
        <div style="display:flex;justify-content:space-between" class="demo"><span>${(v.tvl / v.cap * 100).toFixed(0)}% of ${SI.big(v.cap)} cap</span><span>${st.pos[v.s] ? 'your position: ' + SI.usd(value(v.s, st.pos[v.s]), 0) : ''}</span></div></div></a>`).join('')}</div>
      <p class="demo" style="margin-top:16px">Funding, APR and deposits are demo numbers. Token prices are live.</p>`;
    view.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { filt = b.dataset.f; vaults(); });
    view.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { sortK = b.dataset.k; vaults(); });
    prices();
  }

  function detail(s) {
    const v = SI.stats(s), p = st.pos[s];
    let mode = 'dep', step = 'form', amt = 1000, wx = 'avg';
    view.innerHTML = `<a class="pill" href="#vaults" style="margin:18px 0 12px">← All vaults</a>
      <div class="banner"><img class="bg" src="assets/art/${v.art}.jpg" alt=""><div class="in">
        <div class="who"><span class="lg xl"><img src="${SI.logo(s)}" alt="${SI.esc(v.n)} logo"></span><div><h1>${s}</h1><span>${SI.esc(v.n)} vault · ${v.t}</span></div></div>
        <div class="px"><b data-px="${s}">–</b>${feedChip}</div></div></div>
      <div class="card" style="margin-bottom:10px"><div class="stats">
        <div class="stat"><b style="color:var(--moon2)">${SI.pct(v.avg)}</b><span>7-day APR, demo</span></div><div class="stat"><b>${SI.pct(v.net)}</b><span>after costs</span></div>
        <div class="stat"><b class="${v.now < 0 ? 'down' : ''}">${SI.pct(v.now)}</b><span>funding now, yearly</span></div><div class="stat"><b>${SI.big(v.tvl)}</b><span>deposits of ${SI.big(v.cap)}</span></div>
        <div class="stat"><b data-yours>${p ? SI.usd(value(s, p)) : '–'}</b><span>your position</span></div></div></div>
      <div class="dgrid"><div>
        <div class="card"><h3>Seven days of funding</h3><p class="lead">Each bar is one hour, as a yearly rate. Above the line, shorts got paid.</p><div class="chart"><svg id="fc" role="img" aria-label="Hourly funding for the last seven days"></svg><div class="tt"></div></div></div>
        <div class="card sim"><h3>If you lie down</h3><p class="lead">Pick an amount, how long and the weather.</p>
          <label class="lb" for="simA">Amount <b id="simAV"></b></label><input type="range" id="simA" min="0" max="100" value="67">
          <label class="lb" for="simD" style="margin-top:6px">How long <b id="simDV"></b></label><input type="range" id="simD" min="1" max="365" value="90">
          <div class="tiles" id="simW" role="group" aria-label="Weather" style="margin-top:10px">${[['calm', 'Calm'], ['avg', 'Like last week'], ['hot', 'Hot crowd'], ['storm', 'Storm']].map(([k, l]) => `<button class="pill" type="button" data-w="${k}" aria-pressed="${k === 'avg'}">${l}</button>`).join('')}</div>
          <p class="big" id="simO"></p><p class="demo" id="simN"></p><svg id="simC" aria-hidden="true"></svg></div>
        <div class="card"><h3>The two legs</h3><p class="lead">For the amount in the panel. They move in opposite directions, so price exposure stays near zero.</p><div class="bal" id="bal"></div></div>
      </div><div>
        <div class="card" id="act"></div>
        <div class="card"><h3>Recent tolls</h3><p class="lead">On $1,000. Next toll in <b class="mono" id="ncd" style="color:var(--moon2)">--:--</b></p><ul class="feedl" id="tolls"></ul></div>
      </div></div>`;
    // chart, tolls, countdown
    const fc = $('fc'); const ro = new ResizeObserver(() => chart(fc, s)); ro.observe(fc); timers.push({ ro });
    const f = SI.funding(s), now = new Date(); now.setMinutes(0, 0, 0);
    $('tolls').innerHTML = f.slice(-8).reverse().map((r, i) => `<li><span>${new Date(now - i * 3600e3).toLocaleTimeString('en-US', { hour: 'numeric' })}</span><span>${r >= 0 ? 'longs paid' : 'shorts paid'}</span><b class="${r >= 0 ? 'up' : 'down'}">${r >= 0 ? '+' : '−'}${SI.usd(Math.abs(r * 1000), 4)}</b></li>`).join('');
    const cd = () => { const ms = 3600e3 - (Date.now() % 3600e3); $('ncd').textContent = `${String(Math.floor(ms / 60e3)).padStart(2, '0')}:${String(Math.floor(ms / 1e3) % 60).padStart(2, '0')}`; };
    cd(); tmr(() => { cd(); const y = view.querySelector('[data-yours]'); if (y && st.pos[s]) y.textContent = SI.usd(value(s, st.pos[s])); }, 1000);
    // simulator
    const MULT = { calm: .6, avg: 1, hot: 1.7, storm: -.35 };
    const simAmt = () => Math.round(100 * Math.pow(1000, +$('simA').value / 100) / 100) * 100;
    function sim() {
      const A = simAmt(), D = +$('simD').value, net = v.net / 100; $('simAV').textContent = SI.usd(A, 0); $('simDV').textContent = D + (D === 1 ? ' day' : ' days');
      const pts = [0]; let t = 0; for (let d = 1; d <= D; d++) { t += A * (wx === 'storm' ? (d <= 7 ? net * MULT.storm : 0) : net * MULT[wx]) / 365 * (1 + .25 * Math.sin(d * 1.7)); pts.push(t); }
      $('simO').textContent = (t >= 0 ? '+' : '−') + SI.usd(Math.abs(t), 0); $('simO').className = 'big ' + (t >= 0 ? 'up' : 'down');
      $('simN').textContent = wx === 'storm' ? 'The toll runs backwards for a week, the 7-day rate drops under the floor, and the vault unwinds to USDC.' : `At ${SI.pct(v.net * MULT[wx])} a year after costs, on demo rates.`;
      const svg = $('simC'), w = svg.clientWidth, h = 150; if (!w) return;
      const lo = Math.min(0, ...pts), hi = Math.max(.01, ...pts), n = pts.length - 1, X = i => 4 + i / Math.max(1, n) * (w - 8), Y = q => 8 + (hi - q) / (hi - lo || 1) * (h - 26);
      const line = pts.map((q, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(q).toFixed(1)}`).join(''), col = t >= 0 ? 'var(--up)' : 'var(--down)';
      svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
      svg.innerHTML = `<line x1="0" x2="${w}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--line2)"/><path d="${line}L${X(n)} ${Y(0)}L${X(0)} ${Y(0)}Z" fill="${col}" opacity=".12"/><path d="${line}" fill="none" stroke="${col}" stroke-width="2"/><text x="4" y="${h - 3}" fill="var(--mute)" font-size="12">today</text><text x="${w - 4}" y="${h - 3}" text-anchor="end" fill="var(--mute)" font-size="12">day ${n}</text>`;
    }
    ['simA', 'simD'].forEach(id => $(id).addEventListener('input', sim));
    view.querySelectorAll('#simW button').forEach(b => b.onclick = () => { wx = b.dataset.w; view.querySelectorAll('#simW button').forEach(x => x.setAttribute('aria-pressed', x === b)); sim(); });
    const sro = new ResizeObserver(sim); sro.observe($('simC')); timers.push({ ro: sro });
    // legs
    function legs(A) {
      const spot = A * .8, margin = A * .2, mx = Math.max(spot, 1);
      $('bal').innerHTML = [['Stock token', spot, '#e6d6b8', SI.usd(spot, 0)], ['Perp short', spot, '#7fa6d6', '−' + SI.usd(spot, 0)], ['Margin', margin, '#ec7a40', SI.usd(margin, 0)], ['Price exposure', 0, '#a9bd78', '≈ $0']]
        .map(([l, q, c, t]) => `<div class="br"><span>${l}</span><div class="t"><i style="width:${Math.max(q ? 2 : .6, q / mx * 100)}%;background:${c}"></i></div><span class="r">${t}</span></div>`).join('');
    }
    // the deposit and withdraw panel
    const act = $('act');
    function panel() {
      const pos = st.pos[s], posV = pos ? value(s, pos) : 0, max = mode === 'dep' ? st.usdc : posV;
      if (step === 'form') {
        act.innerHTML = `<div class="tabs" role="tablist" aria-label="Deposit or withdraw"><button type="button" role="tab" data-m="dep" aria-selected="${mode === 'dep'}">Deposit</button><button type="button" role="tab" data-m="wd" aria-selected="${mode === 'wd'}">Withdraw</button></div>
          <label class="lb" for="amt">Amount <span>${st.on ? (mode === 'dep' ? 'wallet ' + SI.usd(st.usdc, 0) : 'position ' + SI.usd(posV, 2)) : 'demo wallet not connected'}</span></label>
          <div class="field"><input id="amt" inputmode="decimal" autocomplete="off" value="${amt}"><span>USDC</span></div>
          <div class="chips">${[100, 1000, 10000].map(q => `<button type="button" data-v="${q}">${q.toLocaleString()}</button>`).join('')}<button type="button" data-v="max">Max</button></div>
          <div class="kv" id="sum"></div><p class="say" id="err" role="alert" style="color:var(--down)"></p>
          <button class="tile moon" id="go" type="button" style="width:100%;margin-top:6px"></button>`;
        const upd = () => {
          amt = num($('amt').value); const p2 = px[s], A = amt;
          $('sum').innerHTML = mode === 'dep'
            ? `<div><span>Buys the token</span><b>${SI.usd(A * .8)}</b></div><div><span>Tokens at the ask</span><b>${p2 ? (A * .8 / p2.k).toFixed(4) + ' ' + s : '–'}</b></div><div><span>Perp margin</span><b>${SI.usd(A * .2)}</b></div><div><span>A year at the 7-day rate</span><b class="up">+${SI.usd(A * v.net / 100)}</b></div>`
            : `<div><span>Closes token</span><b>${SI.usd(A * .8)}</b></div><div><span>Closes short</span><b>${SI.usd(A * .8)}</b></div><div><span>You receive</span><b>${SI.usd(A)}</b></div>`;
          const bad = !st.on ? '' : A <= 0 ? 'Enter an amount.' : A > max + 1e-6 ? (mode === 'dep' ? 'More than your demo wallet holds.' : 'More than your position.') : '';
          $('err').textContent = bad;
          $('go').innerHTML = !st.on ? 'Connect demo wallet<small>to try a deposit</small>' : `Review ${mode === 'dep' ? 'deposit' : 'withdrawal'}<small>${SI.usd(A, 0)}</small>`;
          $('go').disabled = st.on && !!bad; legs(mode === 'dep' ? A : posV || A);
        };
        $('amt').addEventListener('input', upd);
        act.querySelectorAll('.chips button').forEach(b => b.onclick = () => { $('amt').value = b.dataset.v === 'max' ? Math.floor(max * 100) / 100 : b.dataset.v; upd(); });
        act.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { mode = b.dataset.m; amt = mode === 'wd' ? Math.floor(posV * 100) / 100 : 1000; panel(); });
        $('go').onclick = () => { if (!st.on) return connect(() => { walletUI(); panel(); }); step = 'review'; panel(); };
        upd();
      } else if (step === 'review') {
        const p2 = px[s];
        act.innerHTML = `<h3>Review ${mode === 'dep' ? 'deposit' : 'withdrawal'}</h3><p class="lead">${SI.esc(v.n)} vault</p>
          <div class="kv">${mode === 'dep' ? `<div><span>You deposit</span><b>${SI.usd(amt)}</b></div><div><span>Vault buys</span><b>${p2 ? (amt * .8 / p2.k).toFixed(4) : '–'} ${s}</b></div><div><span>Vault shorts</span><b>${SI.usd(amt * .8)} of ${s} perp</b></div><div><span>Margin posted</span><b>${SI.usd(amt * .2)}</b></div><div><span>7-day APR after costs</span><b class="up">${SI.pct(v.net)}</b></div>`
            : `<div><span>You withdraw</span><b>${SI.usd(amt)}</b></div><div><span>Vault sells</span><b>${p2 ? (amt * .8 / p2.b).toFixed(4) : '–'} ${s}</b></div><div><span>Vault closes</span><b>${SI.usd(amt * .8)} short</b></div>`}</div>
          <p class="demo" style="margin:14px 0">Demo: nothing leaves a real wallet.</p>
          <div class="tiles"><button class="tile" id="back" type="button">Back</button><button class="tile moon" id="ok" type="button">Confirm<small>demo</small></button></div>`;
        $('back').onclick = () => { step = 'form'; panel(); };
        $('ok').onclick = () => { step = 'work'; panel(); };
        $('ok').focus();
      } else if (step === 'work') {
        const L = mode === 'dep' ? [`Buying the ${s} token`, 'Opening the perp short', 'Tying the rope'] : ['Closing the perp short', `Selling the ${s} token`, 'Sending USDC to your wallet'];
        act.innerHTML = `<h3>${mode === 'dep' ? 'Lying down' : 'Getting up'}</h3><div class="steps3">${L.map(l => `<div><i></i>${l}</div>`).join('')}</div>`;
        const rows = [...act.querySelectorAll('.steps3 div')]; let k = 0;
        const go = () => { rows.forEach((r, i) => r.className = i < k ? 'ok' : i === k ? 'on' : ''); if (k < rows.length) { k++; setTimeout(go, SI.reduced ? 0 : 750); } else { apply(); step = 'done'; setTimeout(panel, SI.reduced ? 0 : 400); } };
        go();
      } else {
        act.innerHTML = `<h3>${mode === 'dep' ? 'You’re in the hammock.' : 'Back on your feet.'}</h3><p class="lead" style="margin-top:6px">${mode === 'dep' ? `${SI.usd(amt)} deposited into the ${s} vault. Funding starts with the next toll.` : `${SI.usd(amt)} sent to your demo wallet.`}</p>
          <div class="tiles"><a class="tile moon" href="#portfolio">See portfolio</a><button class="tile" id="again" type="button">Do another</button></div>`;
        $('again').onclick = () => { step = 'form'; amt = 1000; mode = 'dep'; panel(); };
      }
    }
    function apply() {
      const t = Date.now(), old = st.pos[s];
      if (mode === 'dep') { st.usdc -= amt; st.pos[s] = old ? { amt: value(s, old, t) + amt, acc: 0, t0: t } : { amt, acc: 0, t0: t }; }
      else { const left = value(s, old, t) - amt; st.usdc += amt; if (left < .01) delete st.pos[s]; else st.pos[s] = { amt: left, acc: 0, t0: t }; }
      st.ev.push({ t, k: mode, s, a: amt }); save(); walletUI();
    }
    panel(); prices();
  }

  function portfolio() {
    if (!st.on) { view.innerHTML = `<div class="app-h"><h1>Portfolio</h1></div>` + ascii(['Connect to see positions', 'The demo wallet starts with 25,000 demo USDC. Nothing real moves.', '<button class="tile moon" id="c1" type="button">Connect demo wallet</button>']); $('c1').onclick = () => connect(); mountAscii($('asc')); return; }
    const P = Object.entries(st.pos);
    if (!P.length) { view.innerHTML = `<div class="app-h"><h1>Portfolio</h1></div>` + ascii(['Nobody in the hammock yet', 'Pick a vault and lie down. Funding starts with the next hourly toll.', '<a class="tile moon" href="#vaults">Browse vaults</a>']); mountAscii($('asc')); return; }
    view.innerHTML = `<div class="app-h"><div><h1>Portfolio</h1><p class="lede" style="margin-top:8px">Demo positions. Funding accrues every second at each vault’s 7-day rate after costs.</p></div>${feedChip}</div>
      <div class="card" style="margin-bottom:10px"><div class="stats"><div class="stat"><b>${SI.usd(st.usdc)}</b><span>free in demo wallet</span></div><div class="stat"><b data-tot>–</b><span>in vaults</span></div><div class="stat"><b class="up" data-earn>–</b><span>earned so far</span></div><div class="stat"><b data-apr>–</b><span>blended APR</span></div></div></div>
      <div class="pos rows"><div class="row th"><span>Vault</span><span class="r">Deposited</span><span class="r">Value</span><span class="r">Earned</span><span class="r">APR</span><span></span></div>
      ${P.map(([s, p]) => `<div class="row"><a href="#${s.toLowerCase()}" style="display:flex;align-items:center;gap:12px;text-decoration:none"><span class="lg"><img src="${SI.logo(s)}" alt=""></span><span><b style="font-weight:500">${s}</b><br><span class="mute" style="font-size:13px">${SI.esc(V(s).n)}</span></span></a>
        <span class="r">${SI.usd(p.amt)}</span><span class="r" data-v="${s}">–</span><span class="r up" data-e="${s}">–</span><span class="r">${SI.pct(SI.stats(s).net)}</span><a class="pill" href="#${s.toLowerCase()}">Manage</a></div>`).join('')}</div>`;
    const tick = () => { let tot = 0, e = 0, w = 0; P.forEach(([s, p]) => { const val = value(s, p), er = earned(s, p); tot += val; e += er; w += val * SI.stats(s).net;
      const a = view.querySelector(`[data-v="${s}"]`), b = view.querySelector(`[data-e="${s}"]`); if (a) a.textContent = SI.usd(val, 4); if (b) b.textContent = '+' + SI.usd(er, 4); });
      const T = view.querySelector('[data-tot]'); if (!T) return; T.textContent = SI.usd(tot); view.querySelector('[data-earn]').textContent = '+' + SI.usd(e, 4); view.querySelector('[data-apr]').textContent = SI.pct(w / (tot || 1)); };
    tick(); tmr(tick, 1000);
  }

  function activity() {
    const ev = st.ev.map(e => ({ t: e.t, s: e.s, k: e.k === 'dep' ? 'Deposit' : 'Withdrawal', a: e.k === 'dep' ? -e.a : e.a }));
    Object.entries(st.pos).forEach(([s, p]) => { const f = SI.funding(s); let h = Math.ceil(p.t0 / 3600e3) * 3600e3; let i = 0;
      while (h <= Date.now() && i < 48) { ev.push({ t: h, s, k: 'Hourly toll', a: p.amt * f[(f.length - 1 - i % f.length)] , toll: 1 }); h += 3600e3; i++; } });
    ev.sort((a, b) => b.t - a.t);
    view.innerHTML = `<div class="app-h"><div><h1>Activity</h1><p class="lede" style="margin-top:8px">Deposits, withdrawals and every hourly toll, newest first.</p></div></div>` + (ev.length
      ? `<div class="rows">${ev.slice(0, 60).map(e => `<div class="row" style="grid-template-columns:150px minmax(0,1fr) auto"><span class="mono mute" style="font-size:13px">${new Date(e.t).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span><span style="display:flex;align-items:center;gap:10px"><span class="lg" style="width:30px;height:30px;border-radius:8px"><img src="${SI.logo(e.s)}" alt=""></span>${e.k} · ${e.s}</span><b class="r ${e.a >= 0 ? 'up' : ''}">${e.a >= 0 ? '+' : '−'}${SI.usd(Math.abs(e.a), e.toll ? 4 : 2)}</b></div>`).join('')}</div><p class="demo" style="margin-top:14px">Hourly tolls use demo funding rates.</p>`
      : ascii(['Nothing yet', 'Deposits, withdrawals and hourly tolls show up here.', '<a class="tile moon" href="#vaults">Browse vaults</a>']));
    if ($('asc')) mountAscii($('asc'));
  }

  // ---------- router ----------
  function prices() { view.querySelectorAll('[data-px]').forEach(b => { const p = px[b.dataset.px]; if (p) b.textContent = SI.usd(p.mid); });
    document.querySelectorAll('.feed').forEach(el => { el.classList.toggle('live', SI.live); const b = el.querySelector('b'); if (b) b.textContent = SI.live ? 'live prices' : 'price snapshot, ' + new Date(SI.SNAP.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' }) + ' UTC'; }); }
  function render() {
    timers.forEach(t => t.ro ? t.ro.disconnect() : clearInterval(t)); timers = [];
    const h = location.hash.slice(1).toLowerCase(), sym = h.toUpperCase();
    route = SI.VAULTS.some(v => v.s === sym) ? sym : ['portfolio', 'activity'].includes(h) ? h : 'vaults';
    document.querySelectorAll('[data-route]').forEach(a => a.toggleAttribute('aria-current', a.dataset.route === (route.length <= 4 && route === route.toUpperCase() ? 'vaults' : route)));
    document.title = route === 'vaults' ? 'Ataraxa app · vaults' : route === 'portfolio' ? 'Ataraxa app · portfolio' : route === 'activity' ? 'Ataraxa app · activity' : `Ataraxa app · ${route} vault`;
    if (route === 'vaults') vaults(); else if (route === 'portfolio') portfolio(); else if (route === 'activity') activity(); else detail(route);
    view.querySelectorAll('input[type=range]').forEach(r => window.fillRange && fillRange(r) || r.addEventListener('input', () => window.fillRange && fillRange(r)));
  }
  addEventListener('hashchange', () => { render(); scrollTo({ top: 0, behavior: SI.reduced ? 'auto' : 'smooth' }); });
  SI.onPrices(p => { px = p; prices(); });
  walletUI(); render();
}

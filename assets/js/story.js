// The story: one desert stage, six chapters. Each chapter sets the stage and wires its own controls.
{
  const $ = id => document.getElementById(id);
  const svg = $('stage'), R = SI.reduced;
  const lerp = (a, b, t) => a + (b - a) * t;
  const S = {
    ch: 0, view: [0, 0, 800, 600], viewT: [],
    crowd: 64, move: 0, margin: 2000, spot: 8000, ff: null, storm: 0, coinMode: 'none', coinDir: 1,
    yl: 352, yr: 352, ylT: 352, yrT: 352, rig: 0, rigT: 0, tags: 0, tagsT: 0, stormO: 0, stormT: 0,
    orb: [400, 300], orbT: [400, 300], sky: 0, skyT: 0, drop: 0, sit: 0, sitT: 0, usdc: 0, usdcT: 0, ham: 1, hamT: 1,
  };
  const figs = [...svg.querySelectorAll('.fig')], coins = [...svg.querySelectorAll('.coin')];
  coins.forEach(c => c.setAttribute('opacity', 0));
  const ph = coins.map((_, i) => i / coins.length);
  const px = () => (SI.pxNow && SI.pxNow.NVDA) || null;

  // an invented toll, labelled as such in the chapter: the quiet 3.5% a year at 50/50, about 70% at 90% long
  const toll = c => { const x = (c - 50) / 40; return 3.5 + Math.sign(x) * x * x * 60 + x * 6; };

  // ---- chapter one: visiting the towns
  const VIEWS = {};
  function fit() {
    const r = svg.getBoundingClientRect(), a = r.width / Math.max(1, r.height), wasAll = S.viewT === VIEWS.all;
    const box = (cx, cy, w, h) => { let W = w, H = W / a; if (H < h) { H = h; W = H * a; } return [cx - W / 2, cy - H / 2, W, H]; };
    const all = box(400, 300, r.width < 600 ? 700 : 800, 600); if (all[3] > 600) all[1] = 600 + (all[3] - 600) * 0.26 - all[3];
    if (r.width > 900) {  // leave the left third for the chapter panel: the whole scene sits in the right two thirds
      let Wv = 840 / 0.64, Hv = Wv / a; if (Hv < 600) { Hv = 600; Wv = Hv * a; }
      all[0] = 830 - Wv; all[2] = Wv; all[3] = Hv; all[1] = 600 + (Hv - 600) * 0.26 - Hv;
    }
    all[0] = Math.max(-398, Math.min(all[0], 1198 - all[2])); // never past the edge of the painting
    VIEWS.all = all; VIEWS.spot = box(118, 348, 400, 340); VIEWS.perps = box(668, 348, 400, 340); if (r.width > 900) for (const v of [VIEWS.spot, VIEWS.perps]) v[0] = Math.max(-398, v[0] - v[2] * .16); // keep the town clear of the panel
    if (wasAll || !S.viewT.length || S.ch !== 1) { S.viewT = VIEWS.all; }
  }
  S.viewT = []; fit(); S.view = VIEWS.all.slice();
  const fro = new ResizeObserver(fit); fro.observe(svg);
  function visit(w) {
    S.viewT = VIEWS[w];
    document.querySelectorAll('[data-visit]').forEach(b => b.setAttribute('aria-pressed', b.dataset.visit === w));
    const p = px(), mark = SI.stats('NVDA').mark, when = SI.live ? 'right now' : 'at ' + SI.utc(SI.end);
    $('visitOut').textContent = w === 'spot' ? `Spot: people hold the NVDA stock token. Price ${p ? SI.usd(p.mid) : '–'}.`
      : w === 'perps' ? `Perps: people bet on NVDA with borrowed money and own nothing. Mark price ${SI.usd(mark)}${p ? `, ${SI.usd(Math.abs(mark - p.mid))} ${mark < p.mid ? 'under' : 'over'} Spot ${when}` : ''}.`
      : 'Tap a town on the map, or use the buttons.';
  }
  document.querySelectorAll('[data-visit]').forEach(b => b.addEventListener('click', () => visit(b.getAttribute('aria-pressed') === 'true' ? 'all' : b.dataset.visit)));
  ['spot', 'perps'].forEach(t => { const g = $(t); const go = () => { if (S.ch <= 1) visit(S.viewT === VIEWS[t] ? 'all' : t); };
    g.addEventListener('click', go); g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } }); });

  // ---- chapter two: the toll
  function crowd() {
    S.crowd = +$('crowd').value; const y = toll(S.crowd);
    $('crowdV').textContent = S.crowd + '% long';
    $('tollY').textContent = SI.pct(Math.abs(y)) ;
    $('tollH').textContent = (Math.abs(y) / 8760).toFixed(4) + '%';
    $('tollW').textContent = y > 0.05 ? 'longs pay shorts' : y < -0.05 ? 'shorts pay longs' : 'nobody pays';
    const nl = Math.round(figs.length * S.crowd / 100);
    figs.forEach((f, i) => f.style.setProperty('--w', i >= figs.length - nl ? '#f3b35f' : '#8fb4e0'));
    S.coinDir = y >= 0 ? 1 : -1; S.coinSpeed = Math.min(1.4, Math.abs(y) / 30 + 0.08);
  }
  $('crowd').addEventListener('input', crowd);

  // ---- chapter three: the rope
  function rope() {
    S.move = +$('move').value / 100;
    const tok = S.spot * (1 + S.move), short = -S.spot * S.move, mg = S.margin + short;
    $('moveV').textContent = (S.move > 0 ? '+' : '') + Math.round(S.move * 100) + '%';
    $('legT').textContent = SI.usd(tok, 0);
    $('legS').textContent = (short >= 0 ? '+' : '−') + SI.usd(Math.abs(short), 0);
    $('legV').textContent = SI.usd(tok + mg, 0);
    const health = Math.max(0, Math.min(1, mg / (S.spot * (1 + S.move) * 0.25)));
    $('mh').style.width = (health * 100).toFixed(0) + '%';
    $('mh').style.setProperty('--c', health < .35 ? 'var(--down)' : health < .6 ? 'var(--moon)' : 'var(--up)');
    $('mhV').textContent = mg <= 0 ? 'Margin gone. On these numbers the exchange would have closed the short at a loss.' : health < .35 ? 'Almost out of margin.' : health < .6 ? 'Margin is getting thin.' : 'Plenty of margin left.';
    $('rebal').hidden = health >= .6;
    const d = Math.max(-1, Math.min(1, S.move / .4)) * 52;
    S.ylT = 352 - d; S.yrT = 352 + d;
  }
  $('move').addEventListener('input', () => { $('rbn').textContent = ''; rope(); });
  $('rebal').addEventListener('click', () => {
    // move token gains over to the short side as margin, then re-centre both legs at today's price
    const tok = S.spot * (1 + S.move), mg = S.margin - S.spot * S.move, tot = tok + mg;
    S.spot = tot * 0.8; S.margin = tot * 0.2; $('move').value = 0; window.fillRange && fillRange($('move'));
    $('rbn').textContent = `Rebalanced at the new price: ${SI.usd(S.spot, 0)} in the token, ${SI.usd(S.margin, 0)} as margin. Level again.`;
    rope();
  });

  // ---- chapter four: the nap
  function tick() {
    const ms = 3600e3 - (SI.now() % 3600e3), m = Math.floor(ms / 60e3), s = Math.floor(ms / 1e3) % 60;
    $('cd').textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  setInterval(tick, 1000); tick();
  const strip = $('ffN');
  strip.innerHTML = Array.from({ length: 168 }, () => '<i></i>').join('');
  $('ff').addEventListener('click', () => {
    if (S.ff) return;
    const dep = SI.num($('dep').value); if (!(dep > 0)) { $('ffT').textContent = 'Write an amount like 1,000.'; CR.shake($('dep').parentElement); return; }
    const day = document.querySelector('[data-day]'); if (day && day.dataset.href) { day.setAttribute('href', day.dataset.href); delete day.dataset.href; } // the daytime sky is only needed here
    const f = SI.funding('NVDA'), bars = [...strip.children], peak = Math.max(...f.map(Math.abs)); let i = 0, sum = 0;
    bars.forEach(b => { b.style.height = ''; b.className = ''; });
    $('ff').disabled = true; $('ff').textContent = 'Sleeping…';
    const step = () => {
      const v = f[i] * dep * SI.HEDGE; sum += v; // funding lands on the hedged 80%
      bars[i].style.height = Math.min(100, 10 + Math.sqrt(Math.abs(f[i]) / peak) * 90) + '%'; bars[i].className = f[i] < 0 ? 'neg' : 'pos';
      $('ffE').textContent = (sum >= 0 ? '+' : '−') + SI.usd(Math.abs(sum));
      $('ffT').textContent = `Day ${Math.floor(i / 24) + 1}, ${String(i % 24).padStart(2, '0')}:00`;
      const a = ((i % 24) / 24) * Math.PI * 2 - Math.PI / 2;   // noon at the top of the arc
      S.orbT = [400 - Math.cos(a) * 330, 470 - Math.sin(a) * 300];
      S.skyT = Math.max(0, Math.sin(a)) * 0.85;
      if (v > 0) S.drop = 1;
      i++;
      if (i < f.length) S.ff = setTimeout(step, R ? 0 : 42);
      else { S.ff = null; $('ff').disabled = false; $('ff').textContent = 'Sleep through it again'; S.orbT = [400, 300]; S.skyT = 0;
        $('ffT').textContent = `${f.filter(x => x > 0).length} of 168 tolls paid in, ${SI.stats('NVDA').fresh ? 'real funding from Lighter' : 'real funding, to ' + SI.utc(SI.stats('NVDA').end)}. Before about ${SI.usd(dep * SI.COST / 100 * 7 / 365)} in costs.`; }
    };
    step();
  });

  // ---- chapter five: weather
  let wxT = [];
  function weather(on) {
    wxT.forEach(clearTimeout); wxT = [];
    const li = [...document.querySelectorAll('#wx li')];
    li.forEach(l => l.classList.remove('on'));
    $('wxbtn').textContent = on ? 'Clear the skies' : 'Bring the weather';
    $('wxbtn').setAttribute('aria-pressed', on);
    if (!on) { S.stormT = 0; S.coinDir = 1; S.sitT = 0; S.hamT = 1; S.usdcT = 0; S.coinMode = S.ch === 5 ? 'hat' : S.coinMode; return; }
    S.stormT = 1;
    const go = (k, fn) => wxT.push(setTimeout(() => { li[k].classList.add('on'); fn && fn(); }, R ? 0 : k * 1300));
    go(0, () => { S.coinDir = -1; S.coinMode = 'hat'; });
    go(1, () => { S.sitT = 1; });
    go(2, () => { S.hamT = 0.12; S.coinMode = 'none'; });
    go(3, () => { S.usdcT = 1; });
  }
  $('wxbtn').addEventListener('click', () => weather($('wxbtn').getAttribute('aria-pressed') !== 'true'));
  const RISK = {
    drift: 'Around opens, closes and big news, the token and the perp can trade a little apart. The legs stop cancelling perfectly until they meet again.',
    squeeze: 'A sharp rally eats the short’s margin faster than the vault can move token gains across. That’s the rebalance from chapter three, under pressure.',
    code: 'The stock token, the perp venue and the vault all run on smart contracts. A bug in any one of them can cost money.',
  };
  document.querySelectorAll('#rk button').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('#rk button').forEach(x => x.setAttribute('aria-pressed', x === b));
    $('rkOut').textContent = RISK[b.dataset.k];
  }));

  // ---- which chapter is on screen sets the stage
  const CH = [
    { view: 'all', tags: 0, rig: 0, coins: 'none' },   // prologue
    { view: null, tags: 1, rig: 0, coins: 'none' },    // two towns
    { view: 'all', tags: 1, rig: 0, coins: 'crowd' },  // the toll
    { view: 'all', tags: 0, rig: 1, coins: 'none' },   // the rope
    { view: 'all', tags: 0, rig: 1, coins: 'hat' },    // the nap
    { view: 'all', tags: 0, rig: 1, coins: 'hat' },    // weather
    { view: 'all', tags: 1, rig: 1, coins: 'hat' },    // your hammock
  ];
  const chaps = [...document.querySelectorAll('.chap')], NAMES = ['Prologue', 'Chapter one · Two towns', 'Chapter two · The toll', 'Chapter three · The rope', 'Chapter four · The nap', 'Chapter five · Weather', 'Chapter six · Room in the hammock'];
  function setCh(i) {
    if (i === S.ch) return;
    if (S.ch === 5 && i !== 5) weather(false);
    S.ch = i; const c = CH[i];
    if (c.view) S.viewT = VIEWS[c.view];
    S.tagsT = c.tags; S.rigT = c.rig; S.coinMode = c.coins;
    if (i !== 3) { S.ylT = S.yrT = 352; } else rope();
    if (i === 2) crowd();
    $('chname').textContent = NAMES[i];
    svg.dataset.ch = i;
    $('pooltag').style.opacity = i === 6 ? 1 : 0;
  }
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) setCh(chaps.indexOf(e.target)); }), { rootMargin: '-45% 0px -45% 0px' });
  chaps.forEach(c => io.observe(c));
  const story = $('story'), nav = $('chnav');
  const sio = new IntersectionObserver(es => nav.classList.toggle('on', es[0].isIntersecting), { rootMargin: '-55% 0px -45% 0px' }); sio.observe(story);
  const prog = () => { const r = story.getBoundingClientRect(); $('chprog').style.width = (Math.min(1, Math.max(0, -r.top / (r.height - innerHeight))) * 100).toFixed(1) + '%'; };
  addEventListener('scroll', prog, { passive: true }); prog();

  // ---- draw loop
  const hamPath = (yl, yr) => `M300 ${yl.toFixed(1)}Q400 ${((yl + yr) / 2 + 62).toFixed(1)} 500 ${yr.toFixed(1)}`;
  const E = Object.fromEntries(['rig', 'ham', 'ham2', 'kl', 'kr', 'drifter', 'dbody', 'tags', 'storm', 'flash', 'orb', 'skyday', 'usdc', 'hat', 'rain', 'stars'].map(k => [k, $(k)]));
  let t0 = performance.now(), vis = true, last = 0;
  const vio = new IntersectionObserver(es => { vis = es[0].isIntersecting; }); vio.observe(svg);
  const hatPos = () => [400 - 47, (S.yl + S.yr) / 2 + 8];
  function bez(a, c, b, t) { const u = 1 - t; return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]; }
  function frame(now) {
    requestAnimationFrame(frame);
    if (!vis) return;
    const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
    const k = R ? 1 : 1 - Math.pow(0.0015, dt);
    S.view = S.view.map((v, i) => lerp(v, S.viewT[i], k)); svg.setAttribute('viewBox', S.view.map(v => v.toFixed(1)).join(' '));
    S.yl = lerp(S.yl, S.ylT, k); S.yr = lerp(S.yr, S.yrT, k);
    for (const p of ['rig', 'tags', 'stormO', 'sky', 'sit', 'usdc', 'ham']) S[p] = lerp(S[p], S[p === 'stormO' ? 'stormT' : p + 'T'], k);
    S.orb = S.orb.map((v, i) => lerp(v, S.orbT[i], R ? 1 : 0.25));
    E.rig.setAttribute('opacity', S.rig.toFixed(3)); E.tags.setAttribute('opacity', S.tags.toFixed(3)); E.storm.setAttribute('opacity', S.stormO.toFixed(3));
    const d = hamPath(S.yl, S.yr); E.ham.setAttribute('d', d); E.ham2.setAttribute('d', d);
    E.ham.setAttribute('opacity', S.ham.toFixed(3)); E.ham2.setAttribute('opacity', S.ham.toFixed(3));
    E.kl.setAttribute('cx', 300); E.kl.setAttribute('cy', S.yl.toFixed(1)); E.kr.setAttribute('cx', 500); E.kr.setAttribute('cy', S.yr.toFixed(1));
    const my = (S.yl + S.yr) / 2 + 31, gy = 450;
    E.drifter.setAttribute('transform', `translate(400 ${lerp(my, gy, Math.min(1, (1 - S.ham) / 0.88)).toFixed(1)}) rotate(${(-S.sit * 16).toFixed(1)})`);
    E.hat.setAttribute('transform', `translate(${(S.sit * 6).toFixed(1)} ${(-S.sit * 8 - S.drop * 5).toFixed(1)})`);
    S.drop = Math.max(0, S.drop - dt * 6);
    E.orb.setAttribute('transform', `translate(${(S.orb[0] - 400).toFixed(1)} ${(S.orb[1] - 300).toFixed(1)})`);
    const day = S.sky; E.skyday.setAttribute('opacity', day.toFixed(3));
    E.stars.setAttribute('opacity', (1 - day).toFixed(2));
    E.usdc.setAttribute('opacity', S.usdc.toFixed(3));
    const t = (now - t0) / 1000;
    if (S.stormO > .05 && !R) {
      E.rain.setAttribute('transform', `translate(${(-(t * 60) % 26).toFixed(1)} ${((t * 260) % 68).toFixed(1)})`);
      E.flash.setAttribute('opacity', (Math.random() < 0.006 ? .35 : Math.max(0, +E.flash.getAttribute('opacity') - dt * 2)).toFixed(2));
    }
    // coins
    const speed = (S.coinSpeed || .3) * (R ? 0 : 1);
    coins.forEach((c, i) => {
      if (S.coinMode === 'none' || (S.coinMode === 'crowd' && Math.abs(toll(S.crowd)) < .05)) { c.setAttribute('opacity', 0); return; }
      ph[i] = (ph[i] + dt * speed * (S.coinMode === 'hat' ? .5 : 1)) % 1;
      let p, a, b, ctl;
      if (S.coinMode === 'crowd') {
        const nl = Math.round(figs.length * S.crowd / 100), L = Math.max(1, nl), Sh = Math.max(1, figs.length - nl);
        const from = 590 + 9.4 * (figs.length - 1 - (i % L)), to = 590 + 9.4 * (i % Sh);
        a = [from, 440]; b = [to, 440]; if (S.coinDir < 0) [a, b] = [b, a];
        ctl = [(a[0] + b[0]) / 2, 380];
      } else {
        const h = hatPos(); a = [650 + (i % 6) * 14, 440]; b = h; if (S.coinDir < 0) [a, b] = [b, a]; ctl = [530, 210];
      }
      p = bez(a, ctl, b, ph[i]);
      c.setAttribute('cx', p[0].toFixed(1)); c.setAttribute('cy', p[1].toFixed(1));
      c.setAttribute('opacity', Math.min(1, Math.sin(ph[i] * Math.PI) * 2).toFixed(2));
    });
  }
  function mix(a, b, t) { const h = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)); const A = h(a), B = h(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); }

  SI.onPrices(p => {
    SI.pxNow = p; const n = p.NVDA; if (!n) return;
    $('tagL').textContent = SI.usd(n.mid);
    $('tagR').textContent = SI.usd(SI.stats('NVDA').mark);
  });
  // chapter six: the hammock becomes a vault, split by share
  function share() {
    const r = $('share'), A = Math.round(100 * Math.pow(1000, +r.value / 100) / 100) * 100, st = SI.stats('NVDA');
    const POOL = 1e6, pool = POOL + A, hr = st.last; // an example pool, said so in the chapter
    $('shareV').textContent = SI.usd(A, 0); r.setAttribute('aria-valuetext', SI.usd(A, 0));
    $('shP').textContent = (A / pool * 100 < 0.01 ? '<0.01' : (A / pool * 100).toFixed(2)) + '%';
    $('shT').textContent = SI.sgn(hr * A * SI.HEDGE, 3);
    $('shY').textContent = SI.sgn(A * st.net30 / 100, 0); $('shY').title = `On the last 7 days alone: ${SI.sgn(A * st.net7 / 100, 0)}`; const s7 = document.getElementById('sh7'); if (s7) s7.textContent = `On the last 7 days alone it would be ${SI.sgn(A * st.net7 / 100, 0)}. Not a forecast.`;
    $('poolT').textContent = `example $1M + you ${SI.big(A)}`;
  }
  $('share').addEventListener('input', share); share(); SI.onFunding(share);
  crowd(); rope(); visit('all');
  requestAnimationFrame(frame);
}

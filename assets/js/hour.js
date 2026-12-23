// The painted hour: a linen canvas bent like a wall, and a brush that paints one ring an hour. When the ring closes, the toll lands.
{
  const sec = document.getElementById('hour'), cv = sec.querySelector('canvas'), out = document.getElementById('hourN'), list = document.getElementById('hourL');
  const g = cv.getContext('2d'), flat = document.createElement('canvas'), f = flat.getContext('2d'), ring = document.createElement('canvas'), k = ring.getContext('2d'), wall = document.createElement('canvas'), w2 = wall.getContext('2d');
  const TAU = Math.PI * 2, lin = new Image(); let W = 0, H = 0, S = 1, cx, cy, RAD, B = [], at = 0, want = 0, hour = Math.floor(SI.now() / 3600e3), vis = false, shown = false, px = 0, pxT = 0, font = false, dirty = true;
  const rnd = (() => { let a = 91; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; })();
  const frac = () => (SI.now() % 3600e3) / 3600e3;
  function fit() {
    W = sec.clientWidth; const st = cv.parentElement; H = st.clientHeight; if (!W || !H) return; S = Math.min(devicePixelRatio || 1, 1.5);
    for (const c of [cv, flat, wall]) { c.width = Math.round(W * S); c.height = Math.round(H * S); }
    const r = out.parentElement.getBoundingClientRect(), b = st.getBoundingClientRect(); cx = r.left + r.width / 2 - b.left; cy = r.top + r.height / 2 - b.top; RAD = Math.min(W * .36, H * .27, 250);
    const q = Math.ceil(RAD * 2.9 * S); ring.width = ring.height = q; k.setTransform(S, 0, 0, S, q / 2, q / 2);
    B = Array.from({ length: 74 }, () => { const e = rnd() + rnd() - 1; return { r: RAD * (1 + e * .17), w: 1.5 + rnd() * RAD * .038 * (1 - Math.abs(e) * .5), c: ['#b8532a', '#ec7a40', '#d2652f', '#f39a5e', '#8f3d1e', '#e08a4a'][Math.floor(rnd() * 6)], o: .4 + rnd() * .55, lag: rnd() * .10 * (.3 + Math.abs(e)), sd: rnd() * 99, st: rnd() * .07 * (.2 + Math.abs(e) * 1.6), ph: rnd() * 5, dry: .1 + Math.abs(e) * .85 }; });
    at = 0; paintWall(); dirty = true;
  }
  function paintWall() {
    w2.setTransform(S, 0, 0, S, 0, 0); w2.fillStyle = '#e6d6b8'; w2.fillRect(0, 0, W, H);
    if (lin.naturalWidth) { const s = Math.max(W / lin.naturalWidth, H / lin.naturalHeight), w = lin.naturalWidth * s, h = lin.naturalHeight * s; w2.drawImage(lin, (W - w) / 2, (H - h) / 2, w, h); }
    if (font) { // the word behind the ring, painted straight on the linen
      let z = 200; w2.font = `400 ${z}px "Faculty Glyphic"`; z = Math.min(z * W * 1.04 / w2.measureText('every hour').width, H * .62); w2.font = `400 ${z}px "Faculty Glyphic"`; w2.textAlign = 'center'; w2.textBaseline = 'middle';
      w2.globalCompositeOperation = 'multiply'; w2.fillStyle = '#f3e7cc'; w2.fillText('every hour', W / 2, cy + z * .02); w2.globalCompositeOperation = 'source-over';
    }
  }
  const ns = (x, s) => { const v = Math.sin(x * 12.9898 + s * 78.233) * 43758.5453; return v - Math.floor(v); };
  function strokeTo(to) {  // add only what is new since the last call
    const STEP = .028; k.lineCap = 'butt';
    for (const b of B) { const a0 = Math.max(b.st, at - b.lag), a1 = Math.max(0, to - b.lag * (to < TAU ? 1 : 0)); let a = a0;
      while (a < a1 - 1e-4) { const e = Math.min(a1, a + STEP), press = Math.sin(Math.min(1, a / .5) * 1.57), i = Math.floor(a / STEP / 2.6 + b.ph), dry = ns(i, b.sd) < b.dry * (.18 + .5 * (a / TAU)); if (!dry) { k.globalAlpha = b.o; k.strokeStyle = b.c; k.lineWidth = b.w * (.55 + .45 * press) * (.8 + .4 * ns(i, b.sd + 7)); k.beginPath(); k.arc(0, 0, b.r + Math.sin(a * 2 + b.sd) * RAD * .008, a - 1.5708, e - 1.5708 + .006); k.stroke(); } a = e; } }
    k.globalAlpha = 1; at = to;
  }
  function render() {
    f.setTransform(1, 0, 0, 1, 0, 0); f.drawImage(wall, 0, 0); f.save(); f.globalCompositeOperation = 'multiply'; f.globalAlpha = .28; f.drawImage(ring, cx * S - ring.width / 2 + 5 * S, cy * S - ring.height / 2 + 8 * S); f.restore(); f.drawImage(ring, cx * S - ring.width / 2, cy * S - ring.height / 2);
    // bend: the sides of the canvas come toward you
    const w = cv.width, h = cv.height, N = Math.ceil(w / 2), st = w / N, amt = W < 700 ? .05 : .13; g.clearRect(0, 0, w, h);
    for (let i = 0; i < N; i++) { const x = i * st, t = ((i + .5) / N - .5) * 2 - px * .16, sc = 1 - amt * (1 - Math.min(1, t * t)), dh = h * sc; g.drawImage(flat, x, 0, st, h, x, (h - dh) / 2, st + 1, dh); }
    const sh = g.createLinearGradient(0, 0, w, 0), o = px * .1; for (const [p, a] of [[0, .62], [.16, .2], [.36, .02], [.5, 0], [.64, .02], [.84, .22], [1, .66]]) sh.addColorStop(Math.min(1, Math.max(0, p + (p > 0 && p < 1 ? o : 0))), `rgba(38,20,10,${a})`);
    g.globalCompositeOperation = 'source-atop'; g.fillStyle = sh; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over';
  }
  function clock() {
    out.textContent = SI.clock(SI.toNextHour()); const h = Math.floor(SI.now() / 3600e3);
    if (h !== hour) { hour = h; k.save(); k.setTransform(1, 0, 0, 1, 0, 0); k.globalCompositeOperation = 'destination-in'; k.fillStyle = 'rgba(0,0,0,.14)'; k.fillRect(0, 0, ring.width, ring.height); k.restore(); at = 0; sec.classList.add('rang'); setTimeout(() => sec.classList.remove('rang'), 2400); }
    want = frac() * TAU; dirty = true;
  }
  function tolls() {
    list.innerHTML = SI.VAULTS.map(v => { const s = SI.stats(v.s), on = s.on ? 10000 * SI.HEDGE : 0, a = s.last * on, d = SI.settledSince(v.s, s.end - 86400).reduce((x, y) => x + (y.on ? y.r : 0), 0) * 10000 * SI.HEDGE, c = x => (x < 0 ? ' class="neg"' : ''); return `<li><img src="${SI.logo(v.s)}" alt=""><span>${v.s}</span><b${c(a)}>${SI.sgn(a, 3)}</b><b${c(d)}>${SI.sgn(d, 2)}</b></li>`; }).join('');
    const f = SI.stats('NVDA').fresh; document.getElementById('hourT').textContent = `On a $10,000 deposit: the ${SI.utc(SI.end, f ? { month: undefined, day: undefined } : {})} toll, and the 24 hours to it`;
  }
  lin.onload = () => { if (W) { paintWall(); dirty = true; } }; new IntersectionObserver((e, o) => { if (e[0].isIntersecting) { o.disconnect(); lin.src = 'assets/art/linen.jpg'; } }, { rootMargin: '1200px' }).observe(document.getElementById('hour'));
  document.fonts && document.fonts.load('400 80px "Faculty Glyphic"', 'every hour').then(() => { font = true; if (W) { paintWall(); dirty = true; } });
  new ResizeObserver(fit).observe(cv.parentElement); fit();
  new IntersectionObserver(es => { vis = es[0].isIntersecting; if (es[0].intersectionRatio > .3) shown = true; }, { threshold: [0, .3, .6] }).observe(sec);
  if (!SI.reduced) { sec.addEventListener('pointermove', e => { pxT = (e.clientX / innerWidth - .5) * 2; }); sec.addEventListener('pointerleave', () => { pxT = 0; }); }
  setInterval(clock, 1000); clock(); SI.onFunding(tolls); tolls();
  (function loop() {
    requestAnimationFrame(loop); if (!vis || !W || document.hidden) return;
    if (Math.abs(pxT - px) > .003) { px += (pxT - px) * .07; dirty = true; }
    if (shown && at < want) { strokeTo(SI.reduced ? want : Math.min(want, at + Math.max(.0004, (want - at) * .055 + .004))); dirty = true; }
    if (dirty) { dirty = false; render(); }
  })();
}

// The docs open on the painted moon. Scroll, and it comes apart into its own palette-knife tiles, which settle as the last
// seven days of real NVDA funding: take the price away, and the rate is what's left.
{
  const sec = document.querySelector('.dith'), st = sec.querySelector('.st'), cv = st.querySelector('canvas'), g = cv.getContext('2d'), src = new Image();
  let W = 0, H = 0, S = 1, T = [], q = 0, shown = -1, vis = true, R = 0, cx = 0, cy = 0, base = 0, lab = '';
  const rnd = (() => { let a = 77; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; })(), cl = x => Math.min(1, Math.max(0, x)), ease = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
  function build() {
    W = st.clientWidth; H = st.clientHeight; if (!W || !H || !src.naturalWidth) return; S = Math.min(devicePixelRatio || 1, 1.6); cv.width = W * S; cv.height = H * S; g.setTransform(S, 0, 0, S, 0, 0);
    const small = W < 760; R = small ? Math.min(W * .4, H * .24) : Math.min(W * .24, H * .36); cx = small ? W * .5 : W * .66; cy = small ? H * .36 : H * .46;
    const n = small ? 24 : 34, t = R * 2 / n, sc = src.naturalWidth / 2 * .73 / R; T = [];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const dx = (x + .5) * t - R, dy = (y + .5) * t - R; if (Math.hypot(dx, dy) > R - t * .2) continue; T.push({ x: cx + dx, y: cy + dy, sx: src.naturalWidth / 2 + (dx - t / 2) * sc, sy: src.naturalHeight / 2 + (dy - t / 2) * sc, ss: t * sc, t, r: rnd(), a: (rnd() - .5) * 5, d: Math.hypot(dx, dy) / R }); }
    // where the tiles go: one column per stretch of hours, as tall as its rate (square-root scale)
    const B = small ? 42 : 84, f = SI.rates('NVDA').slice(-168), k = f.length / B, v = Array.from({ length: B }, (_, i) => { const p = f.slice(Math.floor(i * k), Math.floor((i + 1) * k)).filter(z => z != null); return p.length ? p.reduce((a, b) => a + b, 0) / p.length : 0; });
    const x0 = W * .06, aw = W * .88, bw = aw / B, max = Math.max(...v.map(z => Math.sqrt(Math.abs(z)))), up = H * (small ? .30 : .40), hgt = Math.max(3, bw * .52), full = Math.floor(up / (hgt + 1.5)), cp = st.querySelector('.cp.two'); base = H * (small ? .50 : .56); const slots = [];
    // a deep negative hour must stop above the words: shrink the whole scale, never one bar
    const room = (cp.offsetTop - 26 - base) / (hgt + 1.5), deep = Math.max(0, ...v.map((z, i) => (z < 0 && x0 + i * bw < cp.offsetLeft + cp.offsetWidth ? Math.sqrt(-z) / max : 0))), rows = Math.max(6, Math.min(full, deep ? Math.floor(room / deep) : full));
    v.forEach((z, i) => { const m = Math.max(1, Math.round(Math.sqrt(Math.abs(z)) / max * rows)); for (let j = 0; j < m; j++) slots.push({ x: x0 + (i + .5) * bw, y: base + (z < 0 ? 1 : -1) * (j + .5) * (hgt + 1.5), w: bw * .8, h: hgt, neg: z < 0, j }); });
    slots.sort((a, b) => a.j - b.j); const order = T.map((_, i) => i).sort((a, b) => T[a].r - T[b].r); order.forEach((i, m) => { T[i].to = slots[m] || null; }); if (slots.length > T.length) for (let m = T.length; m < slots.length; m++) T.push({ ...T[m % order.length], r: rnd(), a: (rnd() - .5) * 5, to: slots[m] });
    lab = `NVDA funding, the 7 days to ${SI.utc(SI.stats('NVDA').end, { hour: undefined, minute: undefined }).replace(' UTC', '')}`; shown = -1;
  }
  function draw() {
    g.clearRect(0, 0, W, H); const gl = g.createRadialGradient(cx, cy, R * .8, cx, cy, R * 1.9), a0 = 1 - cl(q * 2); gl.addColorStop(0, `rgba(236,122,64,${.2 * a0})`); gl.addColorStop(1, 'rgba(236,122,64,0)'); g.fillStyle = gl; g.fillRect(0, 0, W, H);
    const late = cl((q - .72) / .2);
    if (late > 0) { g.globalAlpha = late; g.strokeStyle = 'rgba(242,233,214,.4)'; g.lineWidth = 1; g.beginPath(); g.moveTo(W * .05, base); g.lineTo(W * .95, base); g.stroke(); g.fillStyle = '#a99c8d'; g.font = '12.5px "Geist Mono", monospace'; g.textAlign = 'left'; g.fillText(lab, W * .06, base - H * (W < 760 ? .30 : .40) - 22); g.globalAlpha = 1; }
    for (const p of T) {
      const t = ease(cl((q * 1.35 - .04 - p.r * .32) / .72)), to = p.to, gap = cl(q * 14) * .9;
      if (!to) { const o = 1 - cl(t * 1.7); if (o <= 0) continue; g.globalAlpha = o; } else g.globalAlpha = 1;
      const ex = to ? to.x : p.x + (p.x - cx) * 1.6, ey = to ? to.y : p.y + (p.y - cy) * 1.6 + 120, arc = Math.sin(t * Math.PI), x = p.x + (ex - p.x) * t + arc * p.a * 14, y = p.y + (ey - p.y) * t - arc * (40 + p.d * 60), w = p.t + ((to ? to.w : p.t) - p.t) * t, h = p.t + ((to ? to.h : p.t) - p.t) * t;
      g.setTransform(S, 0, 0, S, x * S, y * S); if (arc > .01) g.rotate(arc * p.a * .5); g.drawImage(src, p.sx, p.sy, p.ss, p.ss, -w / 2 + gap / 2, -h / 2 + gap / 2, w - gap + (gap ? 0 : .6), h - gap + (gap ? 0 : .6));
      if (to && to.neg && t > .5) { g.globalAlpha *= (t - .5) * 1.5; g.fillStyle = '#5b86c0'; g.fillRect(-w / 2 + gap / 2, -h / 2 + gap / 2, w - gap, h - gap); }
      g.setTransform(S, 0, 0, S, 0, 0);
    }
    g.globalAlpha = 1;
  }
  function scroll() { const r = sec.getBoundingClientRect(), span = r.height - innerHeight; q = SI.reduced ? (r.top < -span * .5 ? 1 : 0) : cl(-r.top / span * 1.12); st.style.setProperty('--q', q.toFixed(3)); }
  addEventListener('scroll', scroll, { passive: true }); addEventListener('resize', scroll); scroll();
  src.onload = build; src.src = cv.dataset.src; new ResizeObserver(build).observe(st); SI.onFunding(build);
  new IntersectionObserver(e => { vis = e[0].isIntersecting; }).observe(sec);
  (function loop() { requestAnimationFrame(loop); if (!vis || !T.length || Math.abs(q - shown) < .0004) return; shown = q; draw(); })();
}

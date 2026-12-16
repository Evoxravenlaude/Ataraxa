// Dither burst: the moon painting drawn as dots, pushed away by the cursor and blown into streaks on scroll.
{
  const sec = document.querySelector('.dith'), st = sec.querySelector('.st'), cv = st.querySelector('canvas');
  const g = cv.getContext('2d');
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  let pts = [], W = 0, H = 0, dpr = 1, q = 0, p = 0, mx = -1e4, my = -1e4, vis = true, img;
  const ease = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  function scroll() {
    const r = sec.getBoundingClientRect();
    q = Math.min(1, Math.max(0, -r.top / (r.height - innerHeight)));
    p = SI.reduced ? 0 : ease(0.04, 0.92, q);
    st.style.setProperty('--q', ease(0.55, 0.85, q).toFixed(3));
  }
  function build() {
    if (!img) return;
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = st.clientWidth; H = st.clientHeight; cv.width = W * dpr; cv.height = H * dpr;
    const size = Math.min(H * 0.86, W * (W < 700 ? 1.05 : 0.6));
    const cx = W < 700 ? W * 0.5 : W * 0.64, cy = H * (W < 700 ? 0.38 : 0.46);
    const step = W < 700 ? 3.2 : 3.6, n = Math.floor(size / step);
    const oc = document.createElement('canvas'); oc.width = oc.height = n;
    const o = oc.getContext('2d', { willReadFrequently: true }); o.drawImage(img, 0, 0, n, n);
    const d = o.getImageData(0, 0, n, n).data;
    pts = [];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4, r = d[i], gg = d[i + 1], b = d[i + 2];
      const lum = (0.3 * r + 0.59 * gg + 0.11 * b) / 255;
      if (lum * 1.35 - 0.06 <= (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16) continue;
      const hx = cx + (x - n / 2) * step, hy = cy + (y - n / 2) * step;
      const a = Math.atan2(hy - cy, hx - cx) + (Math.random() - 0.5) * 0.5;
      pts.push({ hx, hy, ox: 0, oy: 0, dx: Math.cos(a), dy: Math.sin(a) * 0.85 - 0.15, v: 0.35 + Math.random() * 1.6, c: Math.min(5, (lum * 6) | 0) });
    }
  }
  const COLS = ['#5a3a2a', '#8a4a2c', '#b8532a', '#ec7a40', '#f39a5e', '#f6d6b0'];
  function draw() {
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const R = 90, far = Math.max(W, H) * 1.1, tail = 0.07;
    const dots = COLS.map(() => new Path2D()), lines = COLS.map(() => new Path2D());
    const pp = p * p, p0 = Math.max(0, p - tail), pp0 = p0 * p0;
    for (const t of pts) {
      if (!SI.reduced) {
        const ddx = t.hx - mx, ddy = t.hy - my, dd = Math.hypot(ddx, ddy);
        let tx = 0, ty = 0;
        if (dd < R && dd > 0.01) { const k = (R - dd) / R * 34; tx = ddx / dd * k; ty = ddy / dd * k; }
        t.ox += (tx - t.ox) * 0.12; t.oy += (ty - t.oy) * 0.12;
      }
      const s1 = pp * far * t.v, s0 = pp0 * far * t.v;
      const x1 = t.hx + t.ox + t.dx * s1, y1 = t.hy + t.oy + t.dy * s1;
      if (s1 - s0 < 1.5) dots[t.c].rect(x1 - 1.1, y1 - 1.1, 2.2, 2.2);
      else { const P = lines[t.c]; P.moveTo(t.hx + t.ox + t.dx * s0, t.hy + t.oy + t.dy * s0); P.lineTo(x1, y1); }
    }
    g.lineWidth = 1.4; g.lineCap = 'round';
    g.globalAlpha = 1 - p * 0.72;
    COLS.forEach((c, i) => { g.fillStyle = g.strokeStyle = c; g.fill(dots[i]); g.stroke(lines[i]); });
    g.globalAlpha = 1;
  }
  st.addEventListener('pointermove', e => { const r = st.getBoundingClientRect(); mx = e.clientX - r.left; my = e.clientY - r.top; });
  st.addEventListener('pointerleave', () => { mx = my = -1e4; });
  addEventListener('scroll', scroll, { passive: true });
  const io = new IntersectionObserver(es => { vis = es[0].isIntersecting; }); io.observe(sec);
  const ro = new ResizeObserver(() => { build(); draw(); }); ro.observe(st);
  img = new Image(); img.onload = () => { build(); scroll(); draw(); (function loop() { requestAnimationFrame(loop); if (vis && !SI.reduced) draw(); })(); };
  img.src = cv.dataset.src;
  scroll();
}

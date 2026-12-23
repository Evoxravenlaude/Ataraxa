// The footer is a long exposure: six lights circle the hammock, one per stock. Each runs at the speed of that stock's
// 30-day funding rate, and backwards while its last hour was negative.
{
  const el = document.querySelector('.foot'), sc = el.querySelector('.foot-sc');
  const mk = document.querySelector('[data-markets-x]'); if (mk && SI.CFG.markets_x) { mk.href = SI.CFG.markets_x; mk.hidden = false; }
  document.querySelectorAll('[data-labs-x]').forEach(a => { a.href = SI.CFG.labs_x; });
  if (sc) {
    const [bg, back, front, over] = ['bg', 'back', 'front', 'over'].map(c => { const x = document.createElement('canvas'); x.className = c; x.setAttribute('aria-hidden', 'true'); sc.append(x); return x; });
    const load = s => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = s; });
    const BOX = [.355, .42, .645, .73], COL = ['#ffb46b', '#f3e2bd', '#a9d0ff', '#c9e08c', '#ff8a5c', '#e9b8ff'];
    const O = SI.VAULTS.map((v, i) => ({ s: v.s, c: COL[i], rx: .145 + i * .031, ry: .032 + i * .0098, cy: .640 + (i % 2 ? -.012 : .010) - i * .003, tilt: [-.05, .06, -.02, .045, -.035, .02][i], a: i * 1.21 + .4, sp: .2, dir: 1 }));
    const speeds = () => O.forEach(o => { const s = SI.stats(o.s); o.on = s.on; o.sp = .09 + Math.max(0, s.fund30) * .038; o.dir = s.last < 0 ? -1 : 1; o.rate = s.fund30; }); speeds(); SI.onFunding(speeds);
    let W = 0, H = 0, S = 1, k = 1, ox = 0, oy = 0, IW = 2400, IH = 1457, vis = false, ims = null, last = 0;
    function fit() {
      W = sc.clientWidth; H = sc.clientHeight; if (!W || !H || !ims) return; S = Math.min(devicePixelRatio || 1, 1.5);
      for (const c of [bg, back, front, over]) { c.width = Math.round(W * S); c.height = Math.round(H * S); c.getContext('2d').setTransform(S, 0, 0, S, 0, 0); }
      IW = ims[0].naturalWidth; IH = ims[0].naturalHeight; k = Math.max(W / IW, H / IH, W < 700 ? H / IH : 0); ox = (W - IW * k) / 2; oy = H - IH * k > 0 ? 0 : (H - IH * k) * .72;
      bg.getContext('2d').drawImage(ims[0], ox, oy, IW * k, IH * k);
      if (ims[1]) front.getContext('2d').drawImage(ims[1], ox + BOX[0] * IW * k, oy + BOX[1] * IH * k, (BOX[2] - BOX[0]) * IW * k, (BOX[3] - BOX[1]) * IH * k);
      draw(0);
    }
    const lim = () => (W > 760 ? Math.min(1, Math.max(.3, (W / 2 - 225) / (O[O.length - 1].rx * IW * k))) : 1); // the lights stay clear of the links on both sides
    const pt = (o, a) => { const x = Math.cos(a) * o.rx * IW * lim(), y = Math.sin(a) * o.ry * IH, c = Math.cos(o.tilt), s = Math.sin(o.tilt); return [ox + (IW / 2 + x * c - y * s) * k, oy + (IH * o.cy + x * s + y * c) * k]; };
    function draw(dt) {
      const cs = [back, over].map(c => { const g = c.getContext('2d'); g.clearRect(0, 0, W, H); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round'; return g; });
      const u = Math.max(.55, k * 2.0), tags = [];
      for (const o of O) { o.a += o.dir * o.sp * dt; const N = 84, LEN = 4.7;
        for (let i = 0; i < N; i++) { const f = 1 - i / N, a = o.a - o.dir * i / N * LEN, b = o.a - o.dir * (i + 1.15) / N * LEN, g = Math.sin(a) < 0 ? cs[0] : cs[1], [x1, y1] = pt(o, a), [x2, y2] = pt(o, b), al = Math.pow(f, 1.7);
          g.strokeStyle = o.c; g.globalAlpha = al * .10; g.lineWidth = u * 9; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
          g.lineCap = 'butt'; g.globalAlpha = al * (.22 + .6 * ((i * 7 + 3) % 5) / 5); g.lineWidth = u * (.9 + 2.6 * f * (((i * 13) % 7) / 7)); g.stroke(); g.lineCap = 'round';
          if (i % 9 === 4) { g.globalAlpha = al * .06; g.lineWidth = u * 3; g.beginPath(); g.moveTo(x1, y1 + IH * k * .045); g.lineTo(x2, y2 + IH * k * .045); g.stroke(); } }
        const [hx, hy] = pt(o, o.a), g = Math.sin(o.a) < 0 ? cs[0] : cs[1]; g.globalAlpha = 1; const r = g.createRadialGradient(hx, hy, 0, hx, hy, u * 15); r.addColorStop(0, '#fff6e0'); r.addColorStop(.16, o.c); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.beginPath(); g.arc(hx, hy, u * 15, 0, 6.3); g.fill();
        if (Math.sin(o.a) > -.12 && hx > W * .16 && hx < W * .8 && !tags.some(t => Math.abs(t[0] - hx) < 96 && Math.abs(t[1] - hy) < 18)) { tags.push([hx, hy]); g.globalCompositeOperation = 'source-over'; g.globalAlpha = Math.min(1, (Math.sin(o.a) + .12) * 5) * .95; g.font = '500 11.5px "Geist Mono", monospace'; g.fillStyle = '#f2e9d6'; g.fillText(`${o.s} ${SI.pct(o.rate)}`, hx + u * 9 + 3, hy - u * 5 - 3); g.globalCompositeOperation = 'lighter'; }
      }
    }
    new IntersectionObserver(es => { vis = es[0].isIntersecting; }).observe(sc);
    new IntersectionObserver(es => { if (es[0].isIntersecting && !ims) { ims = []; Promise.all([load('assets/art/foot.jpg'), load('assets/art/foot_front.webp')]).then(r => { if (!r[0]) return; ims = r; fit(); sc.classList.add('in'); }); } }, { rootMargin: '500px' }).observe(sc);
    new ResizeObserver(fit).observe(sc);
    if (!SI.reduced) requestAnimationFrame(function loop(now) { requestAnimationFrame(loop); if (!vis || !W || !ims || !ims[0] || document.hidden) { last = now; return; } if (now - last < 31) return; const dt = Math.min(.06, (now - last) / 1000); last = now; draw(dt); }); // thirty frames a second is plenty for a long exposure
  }
}

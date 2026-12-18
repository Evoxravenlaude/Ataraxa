// Loading hero: the mark draws itself while the page's painting assembles as mosaic tiles behind it
// and the token prices load. Then the tiles fall away and the headline rises. Once per visit.
{
  const root = document.documentElement, body = document.body;
  let seen = false; try { seen = sessionStorage.getItem('ataraxa-intro') === '1'; } catch (e) {}
  const ready = () => body.classList.add('ready');
  // split headlines into words that rise in once the page is ready
  document.querySelectorAll('[data-split]').forEach(el => {
    const words = el.textContent.trim().split(/\s+/);
    el.setAttribute('aria-label', el.textContent.trim());
    el.innerHTML = words.map((w, i) => `<span class="w" aria-hidden="true"><span style="--i:${i}">${w}</span></span>`).join(' ');
  });
  if (seen || SI.reduced) { ready(); }
  else {
    try { sessionStorage.setItem('ataraxa-intro', '1'); } catch (e) {}
    const src = body.dataset.intro || 'assets/art/hero.jpg';
    const el = document.createElement('div'); el.id = 'intro'; el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `<canvas></canvas><div class="in">
      <svg class="mk" viewBox="0 0 100 100"><path d="M24 24L50 80L76 24" pathLength="1"/><path class="bar" d="M30.5 38C41 53 59 53 69.5 38" pathLength="1"/><circle class="d1" cx="24" cy="24" r="8.5"/><circle class="d2" cx="76" cy="24" r="8.5"/><circle class="d3" cx="50" cy="41.5" r="6"/></svg>
      <div class="wd">${'Ataraxa'.split('').map((c, i) => `<span style="--i:${i}">${c}</span>`).join('')}</div>
      <div class="ct"><b id="introN">0</b> of 6 stock tokens priced</div></div>`;
    body.append(el); root.classList.add('intro-on');
    const cv = el.querySelector('canvas'), g = cv.getContext('2d');
    const dpr = Math.min(devicePixelRatio || 1, 2), Wd = innerWidth, Hd = innerHeight;
    cv.width = Wd * dpr; cv.height = Hd * dpr; g.scale(dpr, dpr);
    const T = Math.max(28, Math.round(Math.min(Wd, Hd) / 14)), cols = Math.ceil(Wd / T), rows = Math.ceil(Hd / T);
    const tiles = []; for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) tiles.push({ x, y, r: Math.random(), on: 0, off: 0 });
    let img = null, t0 = performance.now(), priced = 0, done = false, leaving = 0, small;
    const im = new Image(); im.onload = () => {
      img = im;
      small = document.createElement('canvas'); small.width = cols; small.height = rows;  // one colour per tile, the mosaic
      const s = small.getContext('2d'), ar = im.width / im.height, vr = Wd / Hd;
      let sw = im.width, sh = im.height, sx = 0, sy = 0; if (ar > vr) { sw = im.height * vr; sx = (im.width - sw) / 2; } else { sh = im.width / vr; sy = (im.height - sh) / 2; }
      s.drawImage(im, sx, sy, sw, sh, 0, 0, cols, rows); img.crop = [sx, sy, sw, sh]; img.sd = s.getImageData(0, 0, cols, rows).data;
    }; im.src = src;
    const finish = () => {
      if (done) return; done = true; leaving = performance.now();
      setTimeout(() => { el.classList.add('out'); ready(); root.classList.remove('intro-on'); }, 520);
      setTimeout(() => el.remove(), 1400);
    };
    SI.onPrices((px, live) => { const n = SI.VAULTS.filter(v => px[v.s]).length; const N = el.querySelector('#introN');
      let k = priced; const step = () => { if (k < n) { k++; N.textContent = k; setTimeout(step, 90); } }; step(); priced = n; });
    (function frame(now) {
      if (!el.isConnected) return;
      requestAnimationFrame(frame);
      const t = (now - t0) / 1000; g.clearRect(0, 0, Wd, Hd);
      if (!img || !small) return;
      const sd = img.sd;
      for (const tl of tiles) {
        const appear = Math.min(1, Math.max(0, (t - 0.15 - tl.r * 1.0) / 0.35));
        tl.on = appear;
        let k = appear;
        if (leaving) { const lt = (now - leaving) / 1000 - ((tl.x + tl.y) / (cols + rows)) * 0.55; k *= 1 - Math.min(1, Math.max(0, lt / 0.3)); }
        if (k <= 0) continue;
        const i = (tl.y * cols + tl.x) * 4, s = T * (0.55 + 0.45 * k);
        g.globalAlpha = k;
        const cx = tl.x * T + T / 2, cy = tl.y * T + T / 2;
        if (t > 1.0 + tl.r * 0.4) {  // the real painting shows through each tile
          const [sx, sy, sw, sh] = img.crop;
          g.drawImage(img, sx + tl.x * sw / cols, sy + tl.y * sh / rows, sw / cols, sh / rows, cx - s / 2, cy - s / 2, s, s);
        } else { g.fillStyle = `rgb(${sd[i]},${sd[i + 1]},${sd[i + 2]})`; g.fillRect(cx - s / 2 + 1, cy - s / 2 + 1, s - 2, s - 2); }
      }
      g.globalAlpha = 1;
      if (!done && t > 1.9 && priced) finish();
      if (!done && t > 4) finish();
    })(t0);
  }
}

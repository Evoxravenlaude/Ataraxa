// ASCII hammock: a twelve-frame sway drawn in characters. Hover shows the solid frame underneath.
window.mountAscii = (box) => {
  const pre = box.querySelector('pre'), cv = box.querySelector('canvas'), ct = box.querySelector('.ct');
  const N = 12, RAMP = ' .,:;-=+*#%@';
  let frames = [], cols = 0, rows = 0, f = 0, vis = false;

  // one scene, drawn either as grey levels (for the characters) or in colour (the solid frame)
  function scene(g, w, h, k, solid) {
    const ph = k / N * Math.PI * 2, sway = Math.sin(ph) * 0.035, lift = Math.cos(ph * 2) * 0.006;
    const X = x => x * w, Y = y => y * h, S = s => s * Math.min(w, h * 1.6);
    const col = (lum, c) => solid ? c : `rgb(${lum * 255 | 0},${lum * 255 | 0},${lum * 255 | 0})`;
    g.fillStyle = solid ? '#0b0908' : '#000'; g.fillRect(0, 0, w, h);
    // moon
    if (solid) { g.fillStyle = '#ec7a40'; g.beginPath(); g.arc(X(.66), Y(.36), S(.2), 0, 7); g.fill(); }
    else { const rg = g.createRadialGradient(X(.62), Y(.3), 0, X(.66), Y(.36), S(.2)); rg.addColorStop(0, '#6a6a6a'); rg.addColorStop(1, '#3a3a3a'); g.fillStyle = rg; g.beginPath(); g.arc(X(.66), Y(.36), S(.2), 0, 7); g.fill(); }
    // ground
    g.fillStyle = col(.42, '#2a1d17'); g.beginPath(); g.moveTo(0, Y(.9));
    for (let i = 0; i <= 20; i++) g.lineTo(X(i / 20), Y(.9 - Math.sin(i * 1.3) * .012));
    g.lineTo(w, h); g.lineTo(0, h); g.fill();
    // saguaros
    const ink = col(1, '#f2e9d6');
    g.strokeStyle = ink; g.lineCap = 'round'; g.lineJoin = 'round';
    function cactus(x, flip) {
      g.lineWidth = S(.05); g.beginPath(); g.moveTo(X(x), Y(.92)); g.lineTo(X(x), Y(.2)); g.stroke();
      g.lineWidth = S(.034); g.beginPath(); g.moveTo(X(x), Y(.58)); g.lineTo(X(x - .06 * flip), Y(.58)); g.lineTo(X(x - .06 * flip), Y(.36)); g.stroke();
      g.beginPath(); g.moveTo(X(x), Y(.5)); g.lineTo(X(x + .045 * flip), Y(.5)); g.lineTo(X(x + .045 * flip), Y(.32)); g.stroke();
    }
    cactus(.14, 1); cactus(.86, -1);
    // hammock: ropes to the ends, then the sagging bed
    const L = [.165, .44], Rr = [.835, .44], a = [.27, .6 + lift], b = [.73, .6 - lift], c = [.5 + sway, .86 + lift];
    g.lineWidth = S(.006); g.strokeStyle = col(.62, '#cdb791');
    g.beginPath(); g.moveTo(X(L[0]), Y(L[1])); g.lineTo(X(a[0]), Y(a[1])); g.moveTo(X(Rr[0]), Y(Rr[1])); g.lineTo(X(b[0]), Y(b[1])); g.stroke();
    const q = (t) => { const u = 1 - t; return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]; };
    g.lineWidth = S(.03); g.strokeStyle = col(.82, '#e6d6b8');
    g.beginPath(); for (let i = 0; i <= 30; i++) { const p = q(i / 30); i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1])); } g.stroke();
    // the napper: body along the bed, knees up, hat over the face, one arm hanging
    g.strokeStyle = ink; g.fillStyle = ink;
    g.lineWidth = S(.042); g.beginPath();
    for (let i = 0; i <= 20; i++) { const t = .2 + i / 20 * .5, p = q(t); i ? g.lineTo(X(p[0]), Y(p[1] - .045)) : g.moveTo(X(p[0]), Y(p[1] - .045)); }
    g.stroke();
    const k1 = q(.62), k2 = q(.76);
    g.lineWidth = S(.03); g.beginPath(); g.moveTo(X(k1[0]), Y(k1[1] - .05)); g.lineTo(X((k1[0] + k2[0]) / 2), Y(k1[1] - .16)); g.lineTo(X(k2[0] + .02), Y(k2[1] - .06)); g.stroke();
    const hd = q(.2);
    g.beginPath(); g.arc(X(hd[0] - .005), Y(hd[1] - .06), S(.028), 0, 7); g.fill();
    g.save(); g.translate(X(hd[0] + .005), Y(hd[1] - .095)); g.rotate(-.35 + sway * 2);
    g.beginPath(); g.ellipse(0, 0, S(.075), S(.016), 0, 0, 7); g.fill();
    g.beginPath(); g.ellipse(0, -S(.022), S(.036), S(.028), 0, Math.PI, 0); g.fill();
    g.restore();
    const sh = q(.36), ang = Math.sin(ph - .9) * .28;
    g.lineWidth = S(.018); g.beginPath(); g.moveTo(X(sh[0]), Y(sh[1] - .03));
    g.lineTo(X(sh[0]) + Math.sin(ang) * S(.15), Y(sh[1] - .03) + Math.cos(ang) * S(.15)); g.stroke();
  }

  function build() {
    const W = box.clientWidth, H = box.clientHeight; if (!W) return;
    cols = Math.max(46, Math.min(118, Math.round(W / 8)));
    const fs = W / (cols * 0.6); rows = Math.floor(H / fs);
    pre.style.setProperty('--fs', fs + 'px');
    const sx = 3, sy = 5, w = cols * sx, h = rows * sy;
    const oc = document.createElement('canvas'); oc.width = w; oc.height = h;
    const g = oc.getContext('2d', { willReadFrequently: true });
    frames = [];
    for (let k = 0; k < N; k++) {
      scene(g, w, h, k, false);
      const d = g.getImageData(0, 0, w, h).data; let out = '';
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          let s = 0;
          for (let y = 0; y < sy; y++) for (let x = 0; x < sx; x++) s += d[((r * sy + y) * w + c * sx + x) * 4];
          const lum = s / (sx * sy * 255);
          out += RAMP[Math.min(RAMP.length - 1, Math.round(lum * (RAMP.length - 1) + (lum > .02 ? .25 : 0)))];
        }
        out += '\n';
      }
      frames.push(out);
    }
    const dpr = Math.min(devicePixelRatio || 1, 2); cv.width = W * dpr; cv.height = H * dpr;
    show();
  }
  function show() {
    if (!frames.length) return;
    pre.textContent = frames[f];
    ct.textContent = String(f + 1).padStart(2, '0') + '/' + N;
    scene(cv.getContext('2d'), cv.width, cv.height, f, true);
  }
  box.addEventListener('click', () => box.classList.toggle('solid'));
  box.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); box.classList.toggle('solid'); } });
  const ro = new ResizeObserver(build); ro.observe(box);
  const io = new IntersectionObserver(es => { vis = es[0].isIntersecting; }); io.observe(box);
  if (!SI.reduced) setInterval(() => { if (vis && frames.length) { f = (f + 1) % N; show(); } }, 125);
};

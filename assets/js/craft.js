// Ataraxa craft: helpers behind craft.css. Twenty small interactions, each used where it tells you something.
window.CR = (() => {
  const R = SI.reduced, PAL = ['#ec7a40', '#f39a5e', '#e6d6b8', '#a9bd78', '#7fa6d6', '#b8532a', '#f2e9d6'];
  const rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.floor(Math.random() * a.length)];
  const svg = (d, extra = '') => `<svg class="ln" viewBox="0 0 24 24" aria-hidden="true" ${extra}>${d}</svg>`;
  const I = {
    plus: svg('<path d="M12 5v14M5 12h14"/>'), check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'), copy: svg('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 012-2h8"/>'),
    star: svg('<path d="M12 4l2.4 5 5.6.7-4.1 3.8 1 5.5L12 16.300l-4.900 2.700 1-5.500L4 9.700 9.600 9z"/>'), starF: svg('<path fill="currentColor" d="M12 4l2.4 5 5.6.7-4.1 3.8 1 5.5L12 16.300l-4.900 2.700 1-5.500L4 9.700 9.600 9z"/>'),
    bell: svg('<path d="M6 16V11a6 6 0 0112 0v5l1.500 2h-15zM10 20.500a2.200 2.200 0 004 0"/>'), scale: svg('<path d="M5 20V10M12 20V4M19 20v-7"/>'), down: svg('<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>'), x: svg('<path d="M6 6l12 12M18 6L6 18"/>'), search: svg('<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.500-4.500"/>'),
  };
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;

  // 1. tilt
  function tilt(el, max = 7) {
    if (R || !fine || el.dataset.tilted) return; el.dataset.tilted = 1;
    const g = document.createElement('span'); g.className = 'glare'; g.setAttribute('aria-hidden', 'true'); el.append(g);
    el.addEventListener('pointermove', e => { const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      el.classList.add('live'); el.style.setProperty('--ry', ((x - .5) * 2 * max).toFixed(2) + 'deg'); el.style.setProperty('--rx', ((.5 - y) * 2 * max).toFixed(2) + 'deg');
      el.style.setProperty('--gx', (x * 100).toFixed(1) + '%'); el.style.setProperty('--gy', (y * 100).toFixed(1) + '%'); el.style.setProperty('--gl', 1); });
    el.addEventListener('pointerleave', () => { el.classList.remove('live'); ['--rx', '--ry'].forEach(k => el.style.setProperty(k, '0deg')); el.style.setProperty('--gl', 0); });
  }
  // 2. digits: only the characters that changed move
  function num(el, text) {
    text = String(text); const old = el.dataset.n || ''; if (old === text) return; el.dataset.n = text;
    if (R) { el.textContent = text; return; }
    const same = old.length === text.length; let k = 0;
    el.innerHTML = `<span class="sr">${SI.esc(text)}</span><span class="dg" aria-hidden="true">${[...text].map((c, i) => { const ch = !same || old[i] !== c; return `<i${ch ? ` class="n" style="--i:${k++}"` : ''}>${SI.esc(c)}</i>`; }).join('')}</span>`;
  }
  // 3. swap words or markup
  function swap(el, html) {
    if (el.dataset.sw === html) return; const first = el.dataset.sw === undefined; el.dataset.sw = html;
    if (R || first) { el.innerHTML = `<span class="sw"><span>${html}</span></span>`; return; }
    let w = el.querySelector(':scope>.sw'); if (!w) { el.innerHTML = '<span class="sw"></span>'; w = el.firstChild; }
    [...w.children].forEach(c => { c.classList.add('out'); c.classList.remove('in'); c.setAttribute('aria-hidden', 'true'); setTimeout(() => c.remove(), 280); });
    const n = document.createElement('span'); n.className = 'in'; n.innerHTML = html; w.append(n);
  }
  // 4. tesserae burst up and settle along the top of the button
  function burst(target, n = 46) {
    if (R || !target) return; const r = target.getBoundingClientRect(), cv = document.createElement('canvas'), d = Math.min(2, devicePixelRatio || 1);
    cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:84'; cv.width = innerWidth * d; cv.height = innerHeight * d; document.body.append(cv);
    const g = cv.getContext('2d'); g.scale(d, d);
    const P = Array.from({ length: n }, (_, i) => { const land = i < n * .6, T = rnd(.75, 1.15), G = 1500, x0 = r.left + r.width / 2 + rnd(-10, 10), y0 = r.top + r.height / 2, tx = land ? rnd(r.left + 8, r.right - 8) : x0 + rnd(-260, 260), ty = land ? r.top - 1 : innerHeight + 40;
      return { x0, y0, vx: (tx - x0) / T, vy: (ty - y0 - .5 * G * T * T) / T, T, G, land, w: rnd(5, 11), h: rnd(4, 8), c: pick(PAL), a: rnd(0, 6), va: rnd(-9, 9) }; });
    const t0 = performance.now(); (function f(now) { const t = (now - t0) / 1000; g.clearRect(0, 0, innerWidth, innerHeight); if (t > 2.3) return cv.remove(); requestAnimationFrame(f);
      for (const p of P) { const k = Math.min(t, p.T), x = p.x0 + p.vx * k, y = p.y0 + p.vy * k + .5 * p.G * k * k, done = t > p.T; if (done && !p.land) continue;
        g.globalAlpha = done ? Math.max(0, 1 - (t - 1.6) / .6) : 1; if (g.globalAlpha <= 0) continue; g.save(); g.translate(x, y - (done ? p.h / 2 : 0)); g.rotate(done ? Math.round(p.a) * .08 : p.a + p.va * k); g.fillStyle = p.c; g.beginPath(); g.moveTo(-p.w / 2, -p.h / 2); g.lineTo(p.w / 2, -p.h / 2 + 1); g.lineTo(p.w / 2 - 1, p.h / 2); g.lineTo(-p.w / 2 + 1, p.h / 2 - .5); g.closePath(); g.fill(); g.restore(); }
    })(t0);
  }
  // 18. flecks fly off a small button
  function flecks(el, n = 11) {
    if (R) return; const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    for (let i = 0; i < n; i++) { const a = i / n * 6.283 + rnd(-.25, .25), d = rnd(24, 46), s = document.createElement('i'); s.className = 'fleck';
      s.style.cssText = `--x:${x}px;--y:${y}px;--dx:${(Math.cos(a) * d).toFixed(1)}px;--dy:${(Math.sin(a) * d).toFixed(1)}px;--r:${rnd(-160, 160).toFixed(0)}deg;--w:${rnd(4, 8).toFixed(1)}px;--h:${rnd(3, 6).toFixed(1)}px;--c:${pick(PAL)}`; document.body.append(s); setTimeout(() => s.remove(), 760); }
  }
  // 5. gooey quick actions: items = [{ icon, label, run }]
  function goo(items) {
    document.querySelector('.goo')?.remove();
    if (!document.getElementById('goo')) document.body.insertAdjacentHTML('beforeend', '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="goo" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur in="SourceGraphic" stdDeviation="9" result="b"/><feColorMatrix in="b" values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 22 -9"/></filter></svg>');
    const el = document.createElement('div'); el.className = 'goo';
    el.innerHTML = `<div class="blob" aria-hidden="true"><i></i>${items.map((_, i) => `<i style="--k:${i + 1}"></i>`).join('')}</div>${items.map((it, i) => `<button type="button" class="act" style="--k:${i + 1}" data-i="${i}" aria-label="${SI.esc(it.label)}">${I[it.icon]}<span aria-hidden="true">${SI.esc(it.label)}</span></button>`).join('')}<button type="button" class="main" aria-expanded="false" aria-label="Quick actions">${I.plus}</button>`;
    document.body.append(el); const m = el.querySelector('.main'), set = v => { el.classList.toggle('on', v); m.setAttribute('aria-expanded', v); };
    m.onclick = () => set(!el.classList.contains('on'));
    el.querySelectorAll('.act').forEach(b => b.onclick = () => { set(false); items[+b.dataset.i].run(b); });
    addEventListener('click', e => { if (!el.contains(e.target)) set(false); });
    el.addEventListener('keydown', e => { if (e.key === 'Escape') { set(false); m.focus(); } });
    return el;
  }
  // 10 and 11
  const shake = el => { if (!el) return; el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); setTimeout(() => el.classList.remove('shake'), 450); };
  function dissolve(inp) {
    if (!R && inp.value) { const s = document.createElement('span'), c = getComputedStyle(inp), p = inp.parentElement; if (getComputedStyle(p).position === 'static') p.style.position = 'relative'; s.className = 'dis'; s.setAttribute('aria-hidden', 'true'); s.textContent = inp.value; s.style.font = c.font; s.style.letterSpacing = c.letterSpacing; s.style.left = inp.offsetLeft + parseFloat(c.paddingLeft) + 'px'; s.style.top = inp.offsetTop + inp.offsetHeight / 2 + 'px'; s.style.marginTop = '-.65em'; p.append(s); setTimeout(() => s.remove(), 430); }
    inp.value = ''; inp.dispatchEvent(new Event('input', { bubbles: true }));
  }
  // 13. lines
  const lio = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); lio.unobserve(e.target); } }), { rootMargin: '0px 0px -10% 0px' }) : null;
  function lines(el) { if (el.dataset.done) return; el.dataset.done = 1; el.innerHTML = el.innerHTML.split(/<br\s*\/?>/i).map((l, i) => `<span class="l" style="--i:${i}">${l.trim()} </span>`).join(''); lio ? lio.observe(el) : el.classList.add('in'); }
  // 16. menus. Items are buttons or links; arrow keys move, Escape closes and gives focus back.
  function menu(btn, el, { onOpen } = {}) {
    btn.setAttribute('aria-haspopup', 'true'); btn.setAttribute('aria-expanded', 'false');
    const its = () => [...el.querySelectorAll('button,a')], close = f => { if (!el.classList.contains('on')) return; el.classList.remove('on'); btn.setAttribute('aria-expanded', 'false'); if (f) btn.focus(); };
    const open = () => { onOpen && onOpen(el); el.classList.add('on'); btn.setAttribute('aria-expanded', 'true'); };
    btn.addEventListener('click', e => { e.stopPropagation(); el.classList.contains('on') ? close() : open(); });
    btn.addEventListener('keydown', e => { if (e.key === 'Escape') close(); if (e.key === 'ArrowDown') { e.preventDefault(); open(); setTimeout(() => its()[0]?.focus(), 30); } });
    el.addEventListener('keydown', e => { const a = its(), i = a.indexOf(document.activeElement); if (e.key === 'Escape') { e.stopPropagation(); close(true); } else if (e.key === 'ArrowDown') { e.preventDefault(); a[(i + 1) % a.length]?.focus(); } else if (e.key === 'ArrowUp') { e.preventDefault(); a[(i - 1 + a.length) % a.length]?.focus(); } });
    document.addEventListener('click', function away(e) { if (!el.isConnected) return document.removeEventListener('click', away); if (!el.contains(e.target) && !btn.contains(e.target)) close(); });
    el.addEventListener('focusout', e => { if (e.relatedTarget && !el.contains(e.relatedTarget) && e.relatedTarget !== btn) close(); });
    return { close, open };
  }
  /** Change a grid's contents with the browser's own view transition, where there is one: cards slide to their new places. */
  const next = new WeakMap(); // the browser runs a transition's change a moment later: by then only the newest contents may go in
  function shift(el, f) {
    if (next.has(el)) return next.set(el, f); if (R || !document.startViewTransition || !el.childElementCount || document.hidden) return f();
    const each = g => el.querySelectorAll(':scope>[data-s]').forEach(g), tag = () => each(c => { c.style.viewTransitionName = 'v-' + c.dataset.s; }), untag = () => each(c => { c.style.viewTransitionName = ''; }), run = () => { const h = next.get(el); next.delete(el); if (h) h(); };
    next.set(el, f); tag(); try { const t = document.startViewTransition(() => { run(); tag(); }); t.ready.catch(() => {}); t.finished.then(untag, () => { run(); untag(); }); } catch (e) { run(); }
  }
  // 17. toasts
  function toast(html, { kind = '', ms = 4600 } = {}) {
    let w = document.getElementById('toasts'); if (!w) { w = document.createElement('div'); w.id = 'toasts'; w.setAttribute('role', 'status'); w.setAttribute('aria-live', 'polite'); document.body.append(w); }
    while (w.children.length > 2) (w.querySelector('.toast:not(.keep)') || w.firstChild).remove();
    const t = document.createElement('div'); t.className = 'toast ' + kind + (ms ? '' : ' keep'); t.innerHTML = `<i aria-hidden="true"></i><span>${html}</span>${ms ? '' : `<button type="button" class="xb" aria-label="Dismiss">${I.x}</button>`}`; w.append(t);
    let id; const bye = () => { t.classList.add('bye'); setTimeout(() => t.remove(), R ? 0 : 180); }, arm = () => { if (ms) id = setTimeout(bye, ms); }; arm(); if (!ms) t.querySelector('button').onclick = bye; t.addEventListener('pointerenter', () => clearTimeout(id)); t.addEventListener('pointerleave', arm); return bye;
  }
  // 8. stock group
  function avatars(el) {
    el.classList.add('avs'); el.innerHTML = SI.VAULTS.map(v => `<a href="app.html#${v.s.toLowerCase()}" aria-label="${SI.esc(v.n)} vault"><img src="${SI.logo(v.s)}" alt=""><span aria-hidden="true">${v.s}</span></a>`).join('');
    const a = [...el.children], set = k => a.forEach((x, i) => x.style.setProperty('--l', k < 0 ? 0 : Math.max(0, 1 - Math.abs(i - k) * .45).toFixed(2)));
    a.forEach((x, i) => { x.addEventListener('pointerenter', () => set(i)); x.addEventListener('focus', () => set(i)); }); el.addEventListener('pointerleave', () => set(-1)); el.addEventListener('focusout', () => set(-1));
  }
  // 9. cards fan out once they are on screen
  function fan(el) { if (R) { el.classList.add('open', 'done'); return; } new IntersectionObserver((es, o) => es.forEach(e => { if (e.isIntersecting) { o.disconnect(); el.classList.add('open'); setTimeout(() => el.classList.add('done'), 1200); } }), { threshold: .25 }).observe(el); }
  const ok = () => `<span class="okc" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.500l4.500 4.500L19 7.500" pathLength="1"/></svg></span>`;
  const icon2 = (a, b) => `<span class="ic" aria-hidden="true">${I[a]}${I[b]}</span>`;
  const arrow = '<svg viewBox="0 0 26 14" aria-hidden="true"><path class="sh" d="M2 7H23"/><path class="hd" d="M18 2L23.500 7L18 12"/></svg>';
  const box = (id, html, on) => `<label class="ck"><input type="checkbox" id="${id}"${on ? ' checked' : ''}><span class="bx" aria-hidden="true"><svg viewBox="0 0 16 16"><path d="M3 8.500l3.500 3.500L13 4.500" pathLength="1"/></svg></span><span>${html}</span></label>`;

  document.querySelectorAll('[data-lines]').forEach(lines);
  document.querySelectorAll('.arr').forEach(a => a.insertAdjacentHTML('beforeend', arrow));
  document.querySelectorAll('.fan').forEach(fan);
  document.querySelectorAll('[data-avs]').forEach(avatars);
  document.querySelectorAll('[data-tilt]').forEach(e => tilt(e));
  return { I, tilt, num, swap, burst, flecks, goo, shake, shift, dissolve, lines, menu, toast, avatars, fan, ok, icon2, arrow, box, PAL };
})();

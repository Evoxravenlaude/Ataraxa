// Site-wide feel: magnetic buttons, scroll reveals, the live ticker and soft page changes.
{
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;

  // magnetic buttons
  if (fine && !SI.reduced) document.querySelectorAll('.btn').forEach(b => {
    b.addEventListener('pointermove', e => { const r = b.getBoundingClientRect(); b.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * .22}px,${(e.clientY - r.top - r.height / 2) * .3}px)`; });
    b.addEventListener('pointerleave', () => { b.style.transform = ''; });
  });

  // reveal on scroll
  const rio = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); rio.unobserve(e.target); } }), { rootMargin: '0px 0px -12% 0px' });
  document.querySelectorAll('[data-r]').forEach(el => rio.observe(el));

  // live ticker: every vault, price and demo APR, click through to the vault
  document.querySelectorAll('.ticker').forEach(tk => {
    const row = () => SI.VAULTS.map(v => `<a href="app.html#${v.s.toLowerCase()}"><img src="${SI.logo(v.s)}" alt="" width="22" height="22"><b>${v.s}</b> <span data-p="${v.s}">–</span> <em>${SI.pct(SI.stats(v.s).avg)} APR</em></a>`).join('');
    tk.innerHTML = `<div class="tk-in">${row()}${row()}${row()}${row()}</div>`;
    SI.onPrices(px => tk.querySelectorAll('[data-p]').forEach(s => { const p = px[s.dataset.p]; if (!p) return;
      const old = s.textContent, nu = SI.usd(p.mid); if (old !== '–' && old !== nu) { s.classList.remove('up', 'down'); void s.offsetWidth; s.classList.add(parseFloat(old.slice(1).replace(/,/g, '')) < p.mid ? 'up' : 'down'); }
      s.textContent = nu; }));
  });

  // soft page change between the site's own pages
  addEventListener('click', e => {
    const a = e.target.closest('a[href]'); if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || a.target) return;
    const u = new URL(a.href, location.href);
    if (u.origin !== location.origin || u.pathname === location.pathname || !/\.html$/.test(u.pathname)) return;
    if (SI.reduced) return;
    e.preventDefault(); document.body.classList.add('leaving'); setTimeout(() => { location.href = a.href; }, 220);
  });
  addEventListener('pageshow', () => document.body.classList.remove('leaving'));
}

// range sliders: keep the filled part of the track in step with the thumb
{
  const fill = r => r.style.setProperty('--f', ((r.value - r.min) / (r.max - r.min) * 100) + '%');
  document.querySelectorAll('input[type=range]').forEach(r => { fill(r); r.addEventListener('input', () => fill(r)); });
  addEventListener('reset', () => setTimeout(() => document.querySelectorAll('input[type=range]').forEach(fill)));
  window.fillRange = fill;
}

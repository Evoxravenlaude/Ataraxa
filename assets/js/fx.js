// Site-wide feel: scroll reveals, the live ticker and soft page changes.
{
  // reveal on scroll
  const rio = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); rio.unobserve(e.target); } }), { rootMargin: '0px 0px -12% 0px' });
  document.querySelectorAll('[data-r]').forEach(el => rio.observe(el));

  // live ticker: every vault, price and APR, click through to the vault
  document.querySelectorAll('.ticker').forEach(tk => {
    const row = k => SI.VAULTS.map(v => `<a ${k ? 'tabindex="-1" aria-hidden="true" ' : ''}href="app.html#${v.s.toLowerCase()}"><img src="${SI.logo(v.s)}" alt="" width="22" height="22"><b>${v.s}</b> <span data-p="${v.s}">–</span> <em data-apr="${v.s}">${SI.pct(SI.stats(v.s).fund30)} funding</em></a>`).join('');
    tk.innerHTML = `<div class="tk-in">${row(0)}${row(1)}${row(1)}${row(1)}</div>`;
    const pb = document.createElement('button'); pb.className = 'tkp'; pb.type = 'button'; const face = () => { const on = !tk.classList.contains('still'); pb.setAttribute('aria-label', on ? 'Pause the ticker' : 'Play the ticker'); pb.innerHTML = on ? '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M3 2h3v10H3zM8 2h3v10H8z" fill="currentColor"/></svg>' : '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M3 1.500L12 7L3 12.500z" fill="currentColor"/></svg>'; }; pb.onclick = () => { tk.classList.toggle('still'); face(); }; face(); if (!SI.reduced) tk.append(pb);
    SI.onFunding(() => tk.querySelectorAll('em[data-apr]').forEach(e => { e.textContent = SI.pct(SI.stats(e.dataset.apr).fund30) + ' funding'; }));
    SI.onPrices(px => tk.querySelectorAll('[data-p]').forEach(s => { const p = px[s.dataset.p]; if (!p) return;
      const old = s.textContent, nu = SI.usd(p.mid); if (old !== '–' && old !== nu) { s.classList.remove('up', 'down'); void s.offsetWidth; s.classList.add(parseFloat(old.slice(1).replace(/,/g, '')) < p.mid ? 'up' : 'down'); }
      s.textContent = nu; }));
  });

  // the header steps aside on the way down and comes back on the way up
  const hdr = document.querySelector('.hdr'); let lastY = scrollY;
  addEventListener('scroll', () => { const y = scrollY, d = y - lastY; if (Math.abs(d) < 8) return; lastY = y; const away = d > 0 && y > 260 && !document.querySelector('.hdr .mn.on'); hdr && hdr.classList.toggle('up', away); document.documentElement.classList.toggle('down', away); }, { passive: true });
  const nb = document.getElementById('navB'), nm = document.getElementById('navM');
  if (nb && window.CR) { nm.innerHTML = [...document.querySelectorAll('.nav .lk')].map(a => `<a role="menuitem" href="${a.getAttribute('href')}">${a.textContent}</a>`).join('') + '<a role="menuitem" href="app.html">Open app</a>'; const m = CR.menu(nb, nm); nm.addEventListener('click', () => m.close()); }

  // links: "#main" is for the keyboard, not for the router. Links to this same page scroll. Other pages fade across.
  const file = p => p.replace(/\/$/, '/index.html');
  addEventListener('click', e => {
    const a = e.target.closest('a[href]'); if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button || a.target) return;
    if (a.classList.contains('skip')) { e.preventDefault(); const m = document.getElementById('main'); m.tabIndex = -1; m.focus(); return; }
    const u = new URL(a.href, location.href); if (u.origin !== location.origin) return;
    if (file(u.pathname) === file(location.pathname)) {
      if (/app\.html$/.test(u.pathname)) return; const t = u.hash && document.querySelector(u.hash); e.preventDefault(); (t || document.body).scrollIntoView({ behavior: SI.reduced ? 'auto' : 'smooth' }); history.pushState(null, '', u.hash || location.pathname); if (t) { t.tabIndex = -1; t.focus({ preventScroll: true }); } return;
    }
    if (!/\.html$/.test(u.pathname) || SI.reduced) return;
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

// copy that depends on whether a vault is open: data-open holds the words for that day
if (SI.anyVault) {
  const say = (q, t) => document.querySelectorAll(q).forEach(e => { e.textContent = t; });
  say('[data-vaultstate]', 'Vault deposits are real money and can lose value. The contract has not been audited. Practice mode is not real money.');
  say('[data-vaultline]', `${SI.SYMS.filter(x => SI.CFG.vaults[x]).join(' and ')} only, invite only, not audited. Everything else is practice.`);
  document.querySelectorAll('[data-open]').forEach(e => { e.textContent = e.dataset.open; });
}

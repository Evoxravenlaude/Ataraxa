// Image accordion: six painted strips spell siesta. The one under the cursor opens; its letter grows.
window.mountAccordion = (el) => {
  const W = 'siesta';
  el.innerHTML = SI.VAULTS.map((v, i) => `
    <a href="app.html#${v.s.toLowerCase()}" data-s="${v.s}" aria-label="${SI.esc(v.n)} vault">
      <img src="assets/art/${v.art}.jpg" alt="" ${i > 1 ? 'loading="lazy"' : ''}>
      <span class="L" aria-hidden="true">${W[i]}</span>
      <span class="lg big"><img src="${SI.logo(v.s)}" alt=""></span>
      <span class="vl">${v.s}<span data-f="apr"></span></span>
      <div class="ov">
        <div class="ovh"><span class="lg"><img src="${SI.logo(v.s)}" alt=""></span><h3>${SI.esc(v.n)}</h3></div>
        <div class="k">
          <div><b data-f="px">–</b><span>stock token</span></div>
          <div><b data-f="apr2"></b><span>7-day APR, demo</span></div>
          <div><b data-f="tvl"></b><span>deposits, demo</span></div>
        </div>
        <span class="open">open the vault →</span>
      </div>
    </a>`).join('');
  const strips = [...el.children];
  const set = a => strips.forEach(s => s.classList.toggle('on', s === a));
  const touch = matchMedia('(hover: none)');
  strips.forEach(a => {
    a.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') set(a); });
    a.addEventListener('focus', () => set(a));
    a.addEventListener('click', e => { if (touch.matches && !a.classList.contains('on')) { e.preventDefault(); set(a); } });
  });
  el.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') set(null); });
  if (innerWidth <= 760) set(strips[0]);
  el.filter = t => strips.forEach(a => { const v = SI.VAULTS.find(x => x.s === a.dataset.s); a.classList.toggle('dim', t !== 'all' && v.t !== t); });
  SI.onPrices(px => strips.forEach(a => {
    const st = SI.stats(a.dataset.s), p = px[a.dataset.s];
    a.querySelector('[data-f=px]').textContent = p ? SI.usd(p.mid) : '–';
    a.querySelector('[data-f=apr]').textContent = SI.pct(st.avg);
    a.querySelector('[data-f=apr2]').textContent = SI.pct(st.avg);
    a.querySelector('[data-f=tvl]').textContent = SI.big(st.tvl);
  }));
};

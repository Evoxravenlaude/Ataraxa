// Image accordion: six painted strips spell Ataraxa (the last strip carries xa). The one under the cursor opens; its letter grows.
window.mountAccordion = (el) => {
  const W = ['A', 't', 'a', 'r', 'a', 'xa'], MARK = '<svg viewBox="14 14 72 74" style="display:block;width:.66em;height:.68em"><path d="M24 24L50 80L76 24" fill="none" stroke="currentColor" stroke-width="8.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M30.5 38C41 53 59 53 69.5 38" fill="none" stroke="currentColor" stroke-width="5.5" stroke-linecap="round"/><g fill="currentColor"><circle cx="24" cy="24" r="8.5"/><circle cx="76" cy="24" r="8.5"/><circle cx="50" cy="41.5" r="6"/></g></svg>';
  el.innerHTML = SI.VAULTS.map((v, i) => `
    <a href="app.html#${v.s.toLowerCase()}" data-s="${v.s}" aria-label="${SI.esc(v.n)} vault">
      <img src="assets/art/${v.art}.jpg" alt="" loading="lazy">
      <span class="L" aria-hidden="true">${W[i] || MARK}</span>
      <span class="lg big"><img src="${SI.logo(v.s)}" alt=""></span>
      <span class="vl">${v.s}<span data-f="apr"></span></span>
      <div class="ov">
        <div class="ovh"><span class="lg"><img src="${SI.logo(v.s)}" alt=""></span><h3>${SI.esc(v.n)}</h3></div>
        <div class="k">
          <div><b data-f="px">–</b><span>stock token</span></div>
          <div><b data-f="f30"></b><span>30-day funding, a year</span></div>
          <div><b data-f="net"></b><span>after costs, on a deposit</span></div>
        </div>
        <span class="open arr">See the numbers${CR.arrow}</span>
      </div>
    </a>`).join('');
  const strips = [...el.children];
  const set = a => strips.forEach(s => s.classList.toggle('on', s === a));
  const touch = matchMedia('(hover: none)');
  strips.forEach(a => {
    let was = false; // was it open before this touch? The first tap opens a strip, the second follows it
    a.addEventListener('pointerdown', () => { was = a.classList.contains('on'); });
    a.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && !a.classList.contains('on')) set(a); }); // on real movement, not when the page scrolls under a resting cursor
    a.addEventListener('focus', () => { if (a.matches(':focus-visible')) set(a); });
    a.addEventListener('click', e => { if (touch.matches && !was) { e.preventDefault(); set(a); } });
  });
  el.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && innerWidth > 760) set(null); });
  if (innerWidth <= 760) set(strips[0]);
  el.filter = t => strips.forEach(a => a.classList.toggle('dim', t !== 'all' && SI.stats(a.dataset.s).t !== t));
  SI.onPrices(px => strips.forEach(a => {
    const st = SI.stats(a.dataset.s), p = px[a.dataset.s];
    CR.num(a.querySelector('[data-f=px]'), p ? SI.usd(p.mid) : '–');
    a.querySelector('[data-f=apr]').textContent = SI.pct(st.fund30);
    CR.num(a.querySelector('[data-f=f30]'), SI.pct(st.fund30)); CR.num(a.querySelector('[data-f=net]'), SI.pct(st.net30));
  }));
};

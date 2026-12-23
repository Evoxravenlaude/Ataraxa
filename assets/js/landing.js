// Wires the landing page: vault strips, board, filters, hero prices and the one number in the risk cards.
{
  const acc = document.getElementById('acc'), brd = document.getElementById('brd');
  mountAccordion(acc); mountBoard(brd);
  document.querySelectorAll('.filterbar button').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('.filterbar button').forEach(x => x.setAttribute('aria-pressed', x === b));
    acc.filter(b.dataset.t); brd.filter(b.dataset.t);
  }));
  const hl = document.getElementById('heroLive');
  hl.innerHTML = SI.VAULTS.slice(0, 4).map(v => `<a href="app.html#${v.s.toLowerCase()}"><img src="${SI.logo(v.s)}" alt=""><span>${v.s}</span><b data-p="${v.s}">–</b></a>`).join('');
  SI.onPrices(px => hl.querySelectorAll('[data-p]').forEach(b => { const p = px[b.dataset.p]; if (p) CR.num(b, SI.usd(p.mid)); }));
  const flip = () => { const w = SI.VAULTS.map(v => SI.stats(v.s)).sort((a, b) => b.neg - a.neg)[0]; document.getElementById('flipN').textContent = `Over the last 30 days that was ${Math.round(w.neg)}% of hours on ${w.s}, the most of the six.`; };
  flip(); SI.onFunding(flip);
}

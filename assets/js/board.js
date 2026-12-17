// The vault board: one row per vault, live price, demo funding, sortable.
window.mountBoard = (el) => {
  const COLS = [['s', 'Vault'], ['px', 'Price'], ['now', 'Funding now'], ['avg', '7-day APR'], ['tvl', 'Deposits']];
  let key = 'avg', dir = -1, px = {}, only = 'all';
  el.filter = t => { only = t; render(); };
  function rows() {
    return SI.VAULTS.filter(v => only === 'all' || v.t === only).map(v => ({ ...SI.stats(v.s), px: px[v.s] ? px[v.s].mid : null }))
      .sort((a, b) => key === 's' ? dir * (a.s < b.s ? -1 : 1) : dir * ((a[key] ?? 0) - (b[key] ?? 0)));
  }
  function render() {
    const th = '<div class="th row" role="row">' + COLS.map(([k, l], i) =>
      `<div class="${i ? 'r' : ''}" role="columnheader"><button type="button" data-k="${k}"${k === key ? ` aria-sort="${dir < 0 ? 'descending' : 'ascending'}"` : ''}>${l}</button></div>`).join('') + '<div></div></div>';
    el.innerHTML = th + rows().map(r => `
      <a class="row" href="app.html#${r.s.toLowerCase()}" role="row">
        <div class="nm"><span class="lg"><img src="${SI.logo(r.s)}" alt="" loading="lazy"></span><div><b>${SI.esc(r.s)}</b><span>${SI.esc(r.n)}</span></div></div>
        <div class="r c-px">${r.px ? SI.usd(r.px) : '–'}<small>stock token</small></div>
        <div class="r c-now ${r.now < 0 ? 'down' : ''}">${SI.pct(r.now)}<small>last 8h, yearly</small></div>
        <div class="r c-apr"><span class="apr">${SI.pct(r.avg)}</span><small>${SI.pct(r.net)} after costs</small></div>
        <div class="r c-tvl">${SI.big(r.tvl)}<small>of ${SI.big(r.cap)} cap</small></div>
        <span class="go" aria-hidden="true">→</span>
      </a>`).join('');
  }
  el.addEventListener('click', e => {
    const b = e.target.closest('button[data-k]'); if (!b) return;
    const k = b.dataset.k; dir = k === key ? -dir : (k === 's' ? 1 : -1); key = k; render();
    el.querySelector(`button[data-k="${k}"]`).focus();
  });
  SI.onPrices(p => { px = p; render(); });
};

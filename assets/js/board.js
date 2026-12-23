// The funding board: one row per stock, real rates, sortable by any column.
window.mountBoard = (el) => {
  const COLS = [['s', 'Stock'], ['px', 'Price'], ['fund7', '7 days'], ['fund30', '30 days'], ['net30', 'After costs'], ['paid', 'Hours paid']];
  let key = 'fund30', dir = -1, px = {}, only = 'all', focus = null;
  el.filter = t => { only = t; render(); };
  const rows = () => SI.VAULTS.map(v => ({ ...SI.stats(v.s), px: px[v.s] ? px[v.s].mid : null })).filter(v => only === 'all' || v.t === only)
    .sort((a, b) => key === 's' ? dir * (a.s < b.s ? -1 : 1) : dir * ((a[key] ?? 0) - (b[key] ?? 0)));
  const c = x => x < 0 ? ' down' : '';
  function render() {
    if (!el.dataset.built) { el.dataset.built = 1; el.innerHTML = '<div class="th row" role="row"></div><div role="rowgroup"></div>'; }
    el.firstChild.innerHTML = COLS.map(([k, l], i) => `<div class="${i ? 'r' : ''}" role="columnheader"${k === key ? ` aria-sort="${dir < 0 ? 'descending' : 'ascending'}"` : ''}><button type="button" data-k="${k}"${k === key ? ` data-dir="${dir < 0 ? 'd' : 'a'}"` : ''}>${l}</button></div>`).join('') + '<div role="columnheader" aria-hidden="true"></div>';
    el.lastChild.innerHTML = rows().map(r => `
      <div class="row" role="row" data-href="app.html#${r.s.toLowerCase()}">
        <div class="nm" role="cell"><span class="lg"><img src="${SI.logo(r.s)}" alt="" loading="lazy"></span><div><a href="app.html#${r.s.toLowerCase()}"><b>${r.s}</b></a><span>${SI.esc(r.n)}<i> · ${r.t}</i></span></div></div>
        <div class="r c-px" role="cell">${r.px ? SI.usd(r.px) : '–'}<small>stock token</small></div>
        <div class="r c-7${c(r.fund7)}" role="cell">${SI.pct(r.fund7)}<small>a year, short</small></div>
        <div class="r c-30" role="cell"><span class="apr${c(r.fund30)}">${SI.pct(r.fund30)}</span><small>a year, short</small></div>
        <div class="r c-net${c(r.net30)}" role="cell">${SI.pct(r.net30)}<small>on a deposit</small></div>
        <div class="r c-paid" role="cell">${Math.round(r.paid)}%<small>of ${r.hours} hours</small></div>
        <div class="go" role="cell" aria-hidden="true">→</div>
      </div>`).join('');
    if (focus) { el.querySelector(`button[data-k="${focus}"]`)?.focus(); focus = null; }
  }
  el.addEventListener('click', e => {
    const b = e.target.closest('button[data-k]'); if (b) { const k = b.dataset.k; dir = k === key ? -dir : (k === 's' ? 1 : -1); key = focus = k; return render(); }
    const r = e.target.closest('[data-href]'); if (r && !e.target.closest('a') && !String(getSelection())) r.querySelector('a').click();
  });
  const offP = SI.onPrices(p => { px = p; if (!el.contains(document.activeElement)) render(); else el.querySelectorAll('[role=row][data-href]').forEach(r => { const s = r.dataset.href.split('#')[1].toUpperCase(); r.querySelector('.c-px').firstChild.data = px[s] ? SI.usd(px[s].mid) : '–'; }); });
  const offF = SI.onFunding(render);
  return () => { offP(); offF(); };
};

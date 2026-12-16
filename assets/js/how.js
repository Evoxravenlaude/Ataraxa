// Worked example: $10,000 in the NVDA vault, as bars.
{
  const st = SI.stats('NVDA'), D = 10000, yr = D * st.avg / 100;
  const rows = [
    ['Your deposit', D, 'var(--sand)', SI.usd(D, 0)],
    ['Stock token held', D * .8, '#e6d6b8', SI.usd(D * .8, 0)],
    ['Perp margin', D * .2, '#ec7a40', SI.usd(D * .2, 0)],
    ['Short size', D * .8, '#7fa6d6', '−' + SI.usd(D * .8, 0)],
    ['Price exposure', 0, '#a9bd78', '≈ $0'],
    ['Funding, one year', yr, '#a9bd78', '+' + SI.usd(yr, 0)],
  ];
  document.getElementById('ex').innerHTML = rows.map(([l, v, c, t]) =>
    `<div class="row"><span>${l}</span><div><div class="bar" style="width:${Math.max(v ? 3 : 0.8, v / D * 100)}%;background:${c}"></div></div><span class="r">${t}</span></div>`).join('');
  document.getElementById('exn').textContent =
    `Uses NVDA’s demo 7-day rate of ${SI.pct(st.avg)} on the deposit. About ${SI.pct(1.1)} a year goes to spreads, perp fees and rebalancing, which leaves ${SI.usd(D * st.net / 100, 0)}.`;
}

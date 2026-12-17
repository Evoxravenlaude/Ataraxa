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
    `<div class="row"><span>${l}</span><div><div class="bar2" style="width:${Math.max(v ? 3 : 0.8, v / D * 100)}%;background:${c}"></div></div><span class="r">${t}</span></div>`).join('');
  document.getElementById('exn').textContent =
    `Uses NVDA’s demo 7-day rate of ${SI.pct(st.avg)} on the deposit. About ${SI.pct(1.1)} a year goes to spreads, perp fees and rebalancing, which leaves ${SI.usd(D * st.net / 100, 0)}.`;
}

// Follow one dollar: a stepper that sends a coin along each move of the trade
{
  const steps = [...document.querySelectorAll('.steps > div')], svg = document.getElementById('flow');
  const coin = svg.querySelector('#fcoin'), cap = document.getElementById('flowCap');
  const CAP = ['You send USDC to the vault and get shares back.', 'Most of it buys the stock token in Spot.', 'The rest posts margin for an equal short in Perps.',
    'Every hour the crowd in Perps pays the toll into the vault.', 'When price moves, gains on one side top up the other.', 'You redeem shares for USDC: both legs plus every toll collected.'];
  let cur = -1, raf, auto = null;
  function go(i) {
    cur = i;
    steps.forEach((s, k) => { s.classList.toggle('on', k === i); s.setAttribute('aria-current', k === i ? 'step' : 'false'); });
    svg.querySelectorAll('.fp').forEach((p, k) => p.classList.toggle('on', k === i));
    svg.querySelectorAll('.fn').forEach(n => n.classList.toggle('on', (n.dataset.s || '').split(',').includes(String(i))));
    cap.textContent = CAP[i];
    const path = svg.querySelector('#fp' + i), L = path.getTotalLength(); let t0 = performance.now();
    cancelAnimationFrame(raf);
    const run = now => { const t = SI.reduced ? 1 : ((now - t0) / 1400) % 1, p = path.getPointAtLength(L * t); coin.setAttribute('cx', p.x); coin.setAttribute('cy', p.y); if (!SI.reduced) raf = requestAnimationFrame(run); };
    raf = requestAnimationFrame(run);
  }
  steps.forEach((s, k) => { s.tabIndex = 0; s.setAttribute('role', 'button');
    s.addEventListener('click', () => { stop(); go(k); });
    s.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); stop(); go(k); } }); });
  const btn = document.getElementById('flowPlay');
  function stop() { clearInterval(auto); auto = null; btn.textContent = 'Play all six'; btn.setAttribute('aria-pressed', 'false'); }
  btn.addEventListener('click', () => { if (auto) return stop(); btn.textContent = 'Pause'; btn.setAttribute('aria-pressed', 'true'); go((cur + 1) % 6); auto = setInterval(() => go((cur + 1) % 6), 2600); });
  document.getElementById('flowPrev').addEventListener('click', () => { stop(); go((cur + 5) % 6); });
  document.getElementById('flowNext').addEventListener('click', () => { stop(); go((cur + 1) % 6); });
  go(0);
}

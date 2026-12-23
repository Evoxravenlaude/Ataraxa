// The worked example and the 30-day table, both on real funding. Redrawn when live funding loads.
function workedExample() {
  const st = SI.stats('NVDA'), D = 10000, S = D * SI.HEDGE, f = S * st.fund30 / 100, c = D * SI.COST / 100, left = f - c, m = Math.max(D, Math.abs(f));
  const rows = [['Your deposit', D, 'var(--sand)', SI.usd(D, 0)], ['Stock token held', S, '#e6d6b8', SI.usd(S, 0)], ['Short, same size', S, '#7fa6d6', '−' + SI.usd(S, 0)], ['Margin for the short', D - S, '#ec7a40', SI.usd(D - S, 0)],
    ['Funding on the short', f, f < 0 ? 'var(--down)' : '#a9bd78', SI.sgn(f, 0)], ['Estimated costs', c, 'var(--down)', '−' + SI.usd(c, 0)], ['What’s left', left, left < 0 ? 'var(--down)' : '#a9bd78', SI.sgn(left, 0)]];
  document.getElementById('ex').innerHTML = rows.map(([l, v, c2, t]) => `<div class="row"><span>${l}</span><div><div class="bar2 tess" style="width:${Math.max(.8, Math.abs(v) / m * 100)}%;--c:${c2}"></div></div><span class="r">${t}</span></div>`).join('');
  document.getElementById('exn').textContent = `NVDA longs paid shorts ${SI.pct(st.fund30)} a year over the last 30 days. The short covers 80% of a deposit, so that is ${SI.pct(st.fund30 * SI.HEDGE)} on the whole of it, and ${SI.pct(st.net30)} after an estimated ${SI.COST}% in costs. On the last 7 days alone it would be ${SI.pct(st.net7)}.`;
  const T = SI.VAULTS.map(v => { const r = SI.rates(v.s).filter(x => x != null); return { ...SI.stats(v.s), hi: Math.max(...r) / 1e4, lo: Math.min(...r) / 1e4 }; }).sort((a, b) => b.fund30 - a.fund30), n = x => `<td class="${x < 0 ? 'down' : ''}">`;
  document.getElementById('numT').innerHTML = `<caption class="sr">Funding on the short, yearly, with hourly extremes</caption><thead><tr><th scope="col">Stock</th><th scope="col">30 days</th><th scope="col">7 days</th><th scope="col">After costs</th><th scope="col">Hours paid</th><th scope="col">Best hour</th><th scope="col">Worst hour</th><th scope="col">Stepped aside</th></tr></thead><tbody>${T.map(t => `<tr><th scope="row"><img src="${SI.logo(t.s)}" alt="" width="18" height="18">${t.s}</th>${n(t.fund30)}${SI.pct(t.fund30)}</td>${n(t.fund7)}${SI.pct(t.fund7)}</td>${n(t.net30)}${SI.pct(t.net30)}</td><td>${Math.round(t.paid)}%</td>${n(t.hi)}${SI.pct(t.hi, 4)}</td>${n(t.lo)}${SI.pct(t.lo, 4)}</td><td>${t.aside ? t.aside + ' hours' : 'never'}</td></tr>`).join('')}</tbody>`;
  const good = T.filter(t => t.net30 >= 4), names = good.map(t => t.s), rest = T.filter(t => t.net30 < 4).map(t => t.net30);
  document.getElementById('numN').textContent = `The first two columns are yearly rates on the short. After costs is on a deposit. Best and worst are single hours. ${names.length ? `Over these 30 days ${names.join(' and ')} would have cleared 4% a year after costs. ` : 'Over these 30 days none of the six would have cleared 4% a year after costs. '}${rest.length ? `The ${rest.length === 6 ? 'six' : 'other ' + ['', 'one', 'two', 'three', 'four', 'five'][rest.length]} came out between ${SI.pct(Math.min(...rest))} and ${SI.pct(Math.max(...rest))}.` : ''}`;
}
workedExample(); SI.onFunding(workedExample);

// Follow one dollar: a stepper that sends a coin along each move of the trade
{
  const steps = [...document.querySelectorAll('.steps > div')], svg = document.getElementById('flow');
  const coin = svg.querySelector('#fcoin'), cap = document.getElementById('flowCap');
  const CAP = ['You send USDG to the vault and get shares back.', 'Most of it buys the stock token.', 'The rest is margin for an equal short on the perp.',
    'Every hour the crowd pays the toll into the vault. Some hours the vault pays.', 'When price moves, gains on one side top up the other.', 'You ask, wait in the queue, and get USDG: your part of both legs, and the tolls.'];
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

// The page nav follows the section on screen
{
  const L = [...document.querySelectorAll('.docs>nav a[href^="#"]')], io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) L.forEach(a => a.classList.toggle('on', a.hash === '#' + e.target.id)); }), { rootMargin: '-20% 0px -70% 0px' });
  L.forEach(a => { const t = document.querySelector(a.hash); if (t) io.observe(t); });
}

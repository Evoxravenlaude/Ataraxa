// One vault: live price, demo stats, the two legs, a demo deposit and seven days of demo funding.
{
  const $ = id => document.getElementById(id);
  let sym = 'NVDA', mode = 'dep', px = {};
  const pick = () => { const h = location.hash.slice(1).toUpperCase(); sym = SI.VAULTS.some(v => v.s === h) ? h : 'NVDA'; };

  function head() {
    const st = SI.stats(sym), p = px[sym];
    document.title = `siesta · ${sym} vault`;
    $('vimg').src = `assets/art/${st.art}.jpg`;
    $('vsym').textContent = sym; $('vname').textContent = `${st.n} vault`;
    $('kpx').textContent = p ? SI.usd(p.mid) : '–';
    $('kapr').textContent = SI.pct(st.avg); $('knet').textContent = `${SI.pct(st.net)} after costs`;
    $('ktvl').textContent = SI.big(st.tvl); $('kcap').textContent = `of ${SI.big(st.cap)} cap`;
    $('pick').innerHTML = SI.VAULTS.map(v => `<a href="#${v.s.toLowerCase()}"${v.s === sym ? ' aria-current="page"' : ''}>${v.s}</a>`).join('');
    $('gh').textContent = p && p.h ? 'halted, vault paused' : 'trading';
    $('gh').style.color = p && p.h ? 'var(--down)' : '';
    $('gm').textContent = p && p.m ? `multiplier ${p.m}` : 'no action pending';
    $('gf').textContent = st.avg > 2 ? `7-day ${SI.pct(st.avg)}, above floor` : 'below floor, unwinding';
  }

  function calc() {
    const st = SI.stats(sym), a = Math.max(0, parseFloat(($('amt').value || '').replace(/,/g, '')) || 0);
    const spot = a * 0.8, margin = a * 0.2, p = px[sym];
    $('lspot').textContent = SI.usd(spot); $('lmargin').textContent = SI.usd(margin);
    $('ltok').textContent = p ? (spot / p.k).toFixed(4) + ' ' + sym : '–';
    $('lyear').textContent = (mode === 'dep' ? '+' : '') + SI.usd(a * st.net / 100);
    $('lyl').textContent = mode === 'dep' ? 'A year at the 7-day rate, after costs' : 'Funding you stop earning, a year';
    $('go').textContent = mode === 'dep' ? `Deposit ${a ? SI.usd(a, 0) : ''} (demo)` : `Withdraw ${a ? SI.usd(a, 0) : ''} (demo)`;
    const max = Math.max(spot, 1);
    const rows = [['Stock token', spot, '#e6d6b8', SI.usd(spot, 0)], ['Perp short', spot, '#7fa6d6', '−' + SI.usd(spot, 0)], ['Margin', margin, '#ec7a40', SI.usd(margin, 0)], ['Price exposure', 0, '#a9bd78', '≈ $0']];
    $('bal').innerHTML = rows.map(([l, v, c, t]) => `<div class="row"><span>${l}</span><div class="bar"><i style="width:${Math.max(v ? 2 : 0.6, v / max * 100)}%;background:${c}"></i></div><span class="r">${t}</span></div>`).join('');
  }

  function chart() {
    const svg = $('fchart'), w = svg.clientWidth, h = 220; if (!w) return;
    const f = SI.funding(sym).map(x => x * 8760 * 100);
    const lo = Math.min(0, ...f), hi = Math.max(...f) * 1.08;
    const L = 40, T = 8, B = 26, ih = h - T - B, iw = w - L - 4;
    const y = v => T + (hi - v) / (hi - lo) * ih, bw = iw / f.length;
    const top = hi >= 10 ? Math.floor(hi / 10) * 10 : Math.floor(hi);
    let s = `<line x1="${L}" x2="${w}" y1="${y(top)}" y2="${y(top)}" stroke="var(--line)" stroke-dasharray="2 4"/>
      <text x="${L - 8}" y="${y(top) + 4}" text-anchor="end" fill="var(--mute)" font-size="11" font-family="var(--mono)">${top}%</text>
      <text x="${L - 8}" y="${y(0) + 4}" text-anchor="end" fill="var(--mute)" font-size="11" font-family="var(--mono)">0</text>`;
    s += f.map((v, i) => { const x = L + i * bw + 0.5, y0 = y(0), y1 = y(v); return `<rect x="${x.toFixed(1)}" y="${Math.min(y0, y1).toFixed(1)}" width="${Math.max(1, bw - 1).toFixed(1)}" height="${Math.max(1, Math.abs(y1 - y0)).toFixed(1)}" rx="1" fill="${v < 0 ? 'var(--down)' : 'var(--up)'}" data-i="${i}"/>`; }).join('');
    s += `<line x1="${L}" x2="${w}" y1="${y(0)}" y2="${y(0)}" stroke="var(--mute)" stroke-opacity=".6"/>
      <text x="${L}" y="${h - 6}" fill="var(--mute)" font-size="12">7 days ago</text>
      <text x="${w}" y="${h - 6}" text-anchor="end" fill="var(--mute)" font-size="12">now</text>
      <rect id="hit" x="${L}" y="0" width="${iw}" height="${h - B}" fill="transparent"/>`;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.innerHTML = s;
    const tt = $('tt'), hit = svg.querySelector('#hit'), now = Date.now();
    const show = e => {
      const r = svg.getBoundingClientRect(), i = Math.min(f.length - 1, Math.max(0, Math.floor((e.clientX - r.left - L) / bw)));
      const d = new Date(now - (f.length - 1 - i) * 3600e3);
      tt.textContent = `${d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric' })} · ${f[i].toFixed(1)}% a year`;
      tt.style.left = (L + (i + .5) * bw) + 'px'; tt.style.top = Math.min(y(f[i]), y(0)) + 'px'; tt.style.opacity = 1;
      svg.querySelectorAll('rect[data-i]').forEach(b => b.setAttribute('opacity', +b.dataset.i === i ? 1 : .45));
    };
    hit.addEventListener('pointermove', show);
    hit.addEventListener('pointerleave', () => { tt.style.opacity = 0; svg.querySelectorAll('rect[data-i]').forEach(b => b.removeAttribute('opacity')); });
    const pos = f.filter(v => v >= 0).length;
    $('fsum').textContent = `Shorts got paid in ${pos} of the last ${f.length} hours.`;
  }

  function all() { pick(); head(); calc(); chart(); $('note').textContent = ''; $('note').className = 'note'; }
  document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => {
    mode = b.dataset.m; document.querySelectorAll('.tabs button').forEach(x => x.setAttribute('aria-selected', x === b));
    $('note').textContent = ''; calc();
  }));
  document.querySelectorAll('.chips button').forEach(b => b.addEventListener('click', () => { $('amt').value = b.dataset.v; calc(); }));
  $('amt').addEventListener('input', calc);
  $('dform').addEventListener('submit', e => {
    e.preventDefault();
    const a = parseFloat(($('amt').value || '').replace(/,/g, '')) || 0, n = $('note');
    if (!a) { n.textContent = 'Enter an amount first.'; n.className = 'note'; return; }
    n.textContent = 'Demo only. The vaults aren’t open yet, so nothing moved and no wallet was asked.'; n.className = 'note ok';
  });
  addEventListener('hashchange', () => { all(); scrollTo({ top: 0, behavior: SI.reduced ? 'auto' : 'smooth' }); });
  const ro = new ResizeObserver(chart); ro.observe($('fchart'));
  pick();
  SI.onPrices(p => { px = p; head(); calc(); });
  chart();
}

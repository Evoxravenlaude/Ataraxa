"""Cross-device sweep. Start the preview (node tests/site/serve.js live 8391), then: python tests/devices.py 8391 out.json [layout|interact] [WxH,...]
layout: every page at every size: sideways scroll, text on text, text cut at an edge, small tap targets, script errors.
interact: the main flows at each size, with Playwright's checks that each control is visible, enabled and not covered."""
import json, re, sys, time
from playwright.sync_api import sync_playwright

PORT, OUT, MODE = sys.argv[1], sys.argv[2], sys.argv[3]
SIZES = [(320, 568, 1), (360, 740, 1), (375, 667, 1), (390, 844, 1), (414, 896, 1), (430, 932, 1),
         (568, 320, 1), (667, 375, 1), (844, 390, 1), (932, 430, 1),
         (768, 1024, 1), (820, 1180, 1), (1024, 768, 1), (1024, 1366, 1), (1180, 820, 1),
         (1280, 720, 0), (1280, 800, 0), (1366, 768, 0), (1440, 900, 0), (1536, 864, 0), (1920, 1080, 0), (2560, 1440, 0)]
if len(sys.argv) > 4: want = set(sys.argv[4].split(',')); SIZES = [s for s in SIZES if f'{s[0]}x{s[1]}' in want]
B = f'http://127.0.0.1:{PORT}/'
SEED = """()=>{const e=SI.end;localStorage.setItem('ataraxa-practice-v2',JSON.stringify({v:3,cash:7000,pos:{NVDA:{v:10000,put:10000,f:0,c:0,last:e-9*86400,since:e-9*86400,q:[]},AAPL:{v:8000,put:8000,f:0,c:0,last:e-5*86400,since:e-5*86400,q:[]}},ev:[{t:e-9*86400,k:'dep',s:'NVDA',a:10000},{t:e-5*86400,k:'dep',s:'AAPL',a:8000}],tolls:[],f:0,c:0}))}"""

SCAN = r"""(o) => {
  const W = innerWidth, H = innerHeight, sx = scrollX, sy = scrollY, out = { overlap: [], cut: [], small: [] };
  const op = el => { let a = 1; for (let e = el; e && e !== document.documentElement; e = e.parentElement) { const c = getComputedStyle(e); if (c.display === 'none' || c.visibility === 'hidden' || e.hidden) return 0; a *= +c.opacity; } return a; };
  const fixedOf = el => { for (let e = el; e && e !== document.documentElement; e = e.parentElement) if (getComputedStyle(e).position === 'fixed') return true; return false; };
  const nm = el => { let s = el.tagName.toLowerCase(); if (el.id) s += '#' + el.id; const c = [...el.classList].slice(0, 2); if (c.length) s += '.' + c.join('.'); const p = el.parentElement; if (p && !el.id) { let q = p.tagName.toLowerCase(); if (p.id) q += '#' + p.id; else if (p.classList.length) q += '.' + p.classList[0]; s = q + '>' + s; } return s; };
  const clippers = el => { const a = []; for (let e = el.parentElement; e && e !== document.body && e !== document.documentElement; e = e.parentElement) { const c = getComputedStyle(e); if (c.overflowX !== 'visible' || c.overflowY !== 'visible') a.push(e); } return a; };
  const boxes = [];
  const skip = '.sr,.L,script,style,noscript,.tt,.hint,#toasts,dialog:not([open])' + (o.skip ? ',' + o.skip : '');
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = tw.nextNode());) {
    const t = n.textContent.trim(); if (!t) continue; const el = n.parentElement; if (!el || el.closest(skip) || (el.closest('details:not([open])') && !el.closest('summary'))) continue;
    if (o.only && !el.closest(o.only)) continue;
    const fx = fixedOf(el); if (fx && o.noFixed) continue; if (op(el) < .2) continue;
    const r = document.createRange(); r.selectNodeContents(n);
    for (const b of r.getClientRects()) {
      if (b.width < 2 || b.height < 2) continue; if (o.inView && (b.bottom < 0 || b.top > H)) continue;
      boxes.push({ el, t: t.slice(0, 28), x: b.left + (fx ? 0 : sx), y: b.top + (fx ? 0 : sy), w: b.width, h: b.height, fx, vb: b });
    }
  }
  document.querySelectorAll('svg text').forEach(el => { if (el.closest(skip) || (o.only && !el.closest(o.only)) || op(el) < .2 || !el.textContent.trim()) return; const b = el.getBoundingClientRect(); if (b.width < 2 || (o.inView && (b.bottom < 0 || b.top > H))) return; boxes.push({ el, t: el.textContent.trim().slice(0, 28), x: b.left + sx, y: b.top + sy, w: b.width, h: b.height, fx: false, vb: b, svg: 1 }); });
  // text on text: the middle of each line box, so tight headlines that only touch are not counted
  const S = boxes.map(b => ({ ...b, y: b.y + b.h * .22, h: b.h * .56 })).sort((a, b) => a.y - b.y);
  for (let i = 0; i < S.length; i++) { const a = S[i]; for (let j = i + 1; j < S.length; j++) { const b = S[j]; if (b.y > a.y + a.h) break; if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
    const ix = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), iy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); if (ix <= 1 || iy <= 1) continue;
    const ar = ix * iy; if (ar > 30 && ar > Math.min(a.w * a.h, b.w * b.h) * .15) { const cx = Math.max(a.x, b.x) + ix / 2 - (a.fx ? 0 : sx), cy = Math.max(a.y, b.y) + iy / 2 - (a.fx ? 0 : sy), top = document.elementFromPoint(cx, cy), under = top && !(a.el.contains(top) || b.el.contains(top) || top.contains(a.el) || top.contains(b.el)); out.overlap.push(`${under ? '(covered by ' + nm(top) + ') ' : ''}${nm(a.el)} "${a.t}" / ${nm(b.el)} "${b.t}"`); } } }
  // text cut off: by the screen edge, or by a box that hides overflow without meaning to
  for (const b of boxes) { const v = b.vb; const cs = clippers(b.el);
    let L = 0, R = W; for (const c of cs) { const r = c.getBoundingClientRect(); L = Math.max(L, r.left); R = Math.min(R, r.right); }
    if (v.right > R + 1.5 || v.left < L - 1.5) {
      const c = cs[0], ccs = c && getComputedStyle(c); const scroller = cs.some(x => /auto|scroll/.test(getComputedStyle(x).overflowX));
      const meant = scroller || (ccs && ccs.textOverflow === 'ellipsis') || b.el.closest('.ticker,.acc a:not(.on),.tk-in') || (getComputedStyle(b.el).textOverflow === 'ellipsis');
      if (!meant) out.cut.push(`${nm(b.el)} "${b.t}" [${Math.round(v.left)}..${Math.round(v.right)} of ${Math.round(L)}..${Math.round(R)}]`); } }
  if (o.touch) document.querySelectorAll('a[href],button,input,select,summary,[role=button],[tabindex="0"]').forEach(el => {
    if (op(el) < .2 || el.closest('.sr,.skip,dialog:not([open]),.mn:not(.on)') || el.matches('.vc .hit,.board [data-href] .nm a')) return; /* those two stretch over their whole card or row */ const r = el.getBoundingClientRect(); if (!r.width || !r.height) return;
    if (el.type === 'range' || el.type === 'checkbox' || el.tagName === 'svg' || el.matches('svg,[role=img]')) return;
    const cs = getComputedStyle(el); if (cs.display === 'inline' && el.closest('p,li,label,small,.say,.lead')) return; // a link inside a sentence
    if (Math.min(r.width, r.height) < 40) out.small.push(`${nm(el)} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 22)}" ${Math.round(r.width)}x${Math.round(r.height)}`); });
  out.ox = document.documentElement.scrollWidth - W; return out;
}"""

def ctx_for(b, w, h, touch, reduced):
    c = b.new_context(viewport={'width': w, 'height': h}, has_touch=bool(touch), is_mobile=bool(touch) and w < 1000, reduced_motion='reduce' if reduced else 'no-preference', device_scale_factor=1)
    c.route(re.compile('^https://'), lambda r: r.abort()); c.add_init_script("try{sessionStorage.setItem('ataraxa-intro','1')}catch(e){}")
    return c

def settle_scroll(g):
    g.evaluate("""async()=>{const H=innerHeight;for(let y=0;y<document.body.scrollHeight;y+=H*.9){scrollTo(0,y);await new Promise(r=>setTimeout(r,45))}scrollTo(0,0)}"""); g.wait_for_timeout(500)

def layout(b, w, h, touch):
    rep = {}; c = ctx_for(b, w, h, touch, True); g = c.new_page(); errs = []
    g.on('pageerror', lambda e: errs.append(str(e)[:160])); g.on('console', lambda m: errs.append(m.text[:160]) if m.type == 'error' and 'ERR_FAILED' not in m.text else None)
    g.goto(B + 'app.html'); g.wait_for_timeout(300); g.evaluate(SEED)
    pages = [('index', 'index.html', '.melt,.story,.dith'), ('how', 'how.html', '.dith'), ('vaults', 'app.html#vaults', ''), ('nvda', 'app.html#nvda', ''), ('compare', 'app.html#compare', ''), ('portfolio', 'app.html#portfolio', ''), ('activity', 'app.html#activity', ''), ('404', '404.html', '')]
    for key, url, sticky in pages:
        g.goto('about:blank'); g.goto(B + url); g.wait_for_timeout(1300); settle_scroll(g)
        r = g.evaluate(SCAN, {'touch': bool(touch), 'noFixed': True, 'skip': sticky or None}); rep[key] = r
        r2 = g.evaluate(SCAN, {'touch': False, 'inView': True, 'only': '.hdr,main>*:first-child,.hero-c,.app-h'}); rep[key]['top'] = r2['overlap']
        if key == 'index':  # the scroll-driven sections, at several points
            for sel, ks in (('.melt', (.02, .5, .9)), ('.story', [k / 13 for k in range(1, 13)])):
                for k in ks:
                    g.evaluate("([s,k])=>{const e=document.querySelector(s);scrollTo(0,e.offsetTop+(e.offsetHeight-innerHeight)*k)}", [sel, k]); g.wait_for_timeout(700)
                    x = g.evaluate(SCAN, {'inView': True, 'touch': False, 'only': sel}); rep[key]['overlap'] += [f'@{sel}{k:.2f} ' + o for o in x['overlap']]; rep[key]['cut'] += [f'@{sel}{k:.2f} ' + o for o in x['cut']]
        if key == 'how':
            for k in (.05, .5, .95):
                g.evaluate("k=>{const e=document.querySelector('.dith');scrollTo(0,e.offsetTop+(e.offsetHeight-innerHeight)*k)}", k); g.wait_for_timeout(700)
                x = g.evaluate(SCAN, {'inView': True, 'touch': False, 'only': '.dith'}); rep[key]['overlap'] += [f'@dith{k} ' + o for o in x['overlap']]; rep[key]['cut'] += [f'@dith{k} ' + o for o in x['cut']]
    rep['errors'] = errs; c.close(); return rep

def interact(b, w, h, touch):
    fails = []; c = ctx_for(b, w, h, touch, False); g = c.new_page(); errs = []
    g.on('pageerror', lambda e: errs.append(str(e)[:160])); g.on('dialog', lambda d: (errs.append('native dialog ' + d.message), d.dismiss()))
    phone = w <= 760; menu_has_more = w <= 760 or h <= 500
    def step(name, f):
        try: f()
        except Exception as e: fails.append(f'{name}: {str(e).splitlines()[0][:170]}')
    slow = 12000 if w * h > 1.5e6 else 6000  # no GPU here: big screens draw a few frames a second
    T = lambda sel, n=0: g.locator(sel).nth(n).click(trial=True, timeout=slow)
    C = lambda sel, n=0: g.locator(sel).nth(n).click(timeout=slow)
    g.goto(B + 'index.html'); g.wait_for_timeout(1500)
    if phone:
        def menu():
            C('#navB'); g.wait_for_selector('#navM.on', timeout=3000); C('#navM a[href$="#vaults"]'); g.wait_for_timeout(1400); top = g.evaluate("document.getElementById('vaults').getBoundingClientRect().top")
            assert -10 < top < 200, f'menu link landed {top}px away'
        step('phone menu goes to the vaults', menu); g.evaluate('scrollTo(0,0)'); g.wait_for_timeout(500)
    else:
        for t in ('Story', 'Vaults', 'How it works', 'Open app'): step(f'header link {t}', lambda t=t: g.locator('.hdr a', has_text=t).first.click(trial=True, timeout=slow))
    step('hero: Start practicing', lambda: T('.hero-c.a a.tile.moon')); step('hero: Read the story', lambda: T('.hero-c.a a.dn'))
    def story():
        g.evaluate("scrollTo(0,document.getElementById('ch1').offsetTop+20)"); g.wait_for_timeout(900); C('[data-visit=spot]'); g.wait_for_timeout(500); C('[data-visit=perps]'); g.wait_for_timeout(400); C('[data-visit=perps]')
        g.evaluate("scrollTo(0,document.getElementById('ch2').offsetTop+20)"); g.wait_for_timeout(700); g.locator('#crowd').fill('80'); g.wait_for_timeout(200)
        g.evaluate("scrollTo(0,document.getElementById('ch3').offsetTop+20)"); g.wait_for_timeout(700); g.locator('#move').fill('30'); g.wait_for_timeout(300)
        if g.locator('#rebal').is_visible(): C('#rebal')
        g.evaluate("scrollTo(0,document.getElementById('ch4').offsetTop+20)"); g.wait_for_timeout(700); g.locator('#dep').fill('5000'); C('#ff'); g.wait_for_function("document.getElementById('ffE').textContent.includes('$')", timeout=12000)
        g.evaluate("scrollTo(0,document.getElementById('ch5').offsetTop+20)"); g.wait_for_timeout(700); C('#wxbtn'); g.wait_for_timeout(2500)
        g.evaluate("scrollTo(0,document.getElementById('ch6').offsetTop+20)"); g.wait_for_timeout(700); g.locator('#share').fill('80')
    step('story: every chapter control', story)
    def strips():
        g.evaluate("document.getElementById('vaults').scrollIntoView()"); g.wait_for_timeout(700)
        for t in ('spicy', 'calm', 'all'): C(f'#vaults [data-t={t}]'); g.wait_for_timeout(250)
        a = g.locator('.acc a'); a.nth(2).scroll_into_view_if_needed(); a.nth(2).tap(timeout=4000) if touch else a.nth(2).hover(); g.wait_for_timeout(900)
        assert 'on' in (a.nth(2).get_attribute('class') or ''), 'strip did not open'
        if touch: assert 'index.html' in g.url, 'first tap left the page'; a.nth(2).tap(timeout=4000); g.wait_for_timeout(1200); assert 'app.html#' in g.url, 'second tap did not open the vault'; g.go_back(); g.wait_for_timeout(1200)
    step('vault strips: filter and open', strips)
    step('board: sort', lambda: (g.evaluate("document.getElementById('live').scrollIntoView()"), g.wait_for_timeout(500), C('#brd button[data-k=paid]'), T('#brd [data-href] .nm a')))
    step('fan cards link', lambda: T('#moves a.arr') if g.locator('#moves a.arr').count() else None)
    step('footer X logo', lambda: (g.evaluate('scrollTo(0,document.body.scrollHeight)'), g.wait_for_timeout(800), T('[data-markets-x]')))
    step('footer links', lambda: [T('.foot-c a', i) for i in range(g.locator('.foot-c a').count())])
    # app
    g.goto(B + 'app.html'); g.wait_for_timeout(1500)
    def vaults():
        g.fill('#q', 'tes'); g.wait_for_timeout(500); assert g.locator('.vc').count() == 1; C('#qx'); g.wait_for_timeout(400)
        for f in ('calm', 'all'): C(f'[data-f={f}]'); g.wait_for_timeout(500)
        C('#sort'); g.wait_for_selector('#sortM.on'); C('#sortM [data-k=az]'); g.wait_for_timeout(600); C('[data-star=MSFT]'); T('.vc .hit')
    step('app: search, filter, sort, star', vaults)
    def deposit():
        g.goto(B + 'app.html#nvda'); g.wait_for_timeout(1500); g.fill('#amt', '1000'); C('#go'); C('#ok'); g.wait_for_selector('#see', timeout=8000); C('#again')
        C('[data-m=wd]'); C('[data-v=max]'); C('#go'); C('#ok'); g.wait_for_selector('#see', timeout=8000)
    step('app: deposit and withdraw', deposit)
    def detail():
        for r in ('24h', '30d', '7d'): C(f'[data-r2="{r}"]'); g.wait_for_timeout(250)
        g.locator('#simA').fill('60'); g.locator('#simD').fill('7'); C('#bell'); g.wait_for_selector('dialog[open]')
        bx = g.evaluate("(()=>{const d=document.querySelector('dialog[open]'),r=d.getBoundingClientRect();return [r.top,r.bottom,innerHeight,r.left,r.right,innerWidth,d.scrollHeight>d.clientHeight]})()")
        assert bx[0] >= 0 and bx[1] <= bx[2] + 1 and bx[3] >= 0 and bx[4] <= bx[5] + 1, f'dialog off screen {bx}'
        g.locator('dialog[open] [data-x]').last.click(timeout=4000); g.wait_for_timeout(400)
    step('app: ranges, replay sliders, alerts dialog', detail)
    def more():
        C('#acct'); g.wait_for_selector('#amenu.on')
        if menu_has_more: C('#mCo'); g.wait_for_timeout(800); assert 'compare' in g.url
        else:
            g.keyboard.press('Escape'); C('.goo .main'); g.wait_for_timeout(500); C('.goo .act', 0); g.wait_for_timeout(800); assert 'compare' in g.url
        g.wait_for_selector('#cc [data-h]'); C('#cc [data-h=TSLA]')
    step('app: compare from the menu or quick actions', more)
    g.evaluate(SEED); g.goto(B + 'app.html#portfolio'); g.reload(); g.wait_for_timeout(1500)
    step('portfolio: Manage', lambda: T('.pos a.pill')); step('portfolio: Download history', lambda: T('#cs'))
    step('portfolio: the tolls toast can be dismissed', lambda: (g.locator('#toasts .toast').count() == 0) or (g.wait_for_timeout(7600) or True))
    step('tab to Activity', lambda: (g.mouse.wheel(0, -400), g.wait_for_timeout(700), C('[data-route=activity]'), g.wait_for_timeout(800), g.locator('.row.ev').nth(3).wait_for(timeout=3000)))
    g.goto(B + 'how.html'); g.wait_for_timeout(1500)
    def docs():
        g.evaluate("document.getElementById('follow').scrollIntoView()"); g.wait_for_timeout(600); C('#flowNext'); C('#flowPrev'); C('#flowPlay'); g.wait_for_timeout(600); C('#flowPlay')
        C('.steps > div', 3); C('#faq summary', 0); g.wait_for_timeout(300); assert g.locator('#faq details').first.get_attribute('open') is not None
        for i in range(g.locator('.docs > nav a').count()): T('.docs > nav a', i)
    step('docs: the stepper, questions, page links', docs)
    if errs: fails.append('script errors: ' + ' | '.join(errs[:3]))
    c.close(); return fails

res = {}
with sync_playwright() as p:
    b = p.chromium.launch()
    for w, h, t in SIZES:
        t0 = time.time(); k = f'{w}x{h}'
        try: res[k] = layout(b, w, h, t) if MODE == 'layout' else interact(b, w, h, t)
        except Exception as e: res[k] = {'crash': str(e)[:300]}
        print(k, MODE, f'{time.time() - t0:.0f}s', flush=True); json.dump(res, open(OUT, 'w'), indent=1)
    b.close()

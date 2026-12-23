"""Browser tests for the site: practice money on real funding, and the on-chain flow against the real AtaraxaVault.

    pip install playwright web3 && playwright install chromium
    python tests/e2e.py            # everything
    python tests/e2e.py practice   # one group: pages, practice, chain, down

Starts its own preview servers and a local Hardhat node. No real network, wallet or money is involved.
"""
import json, os, re, subprocess, sys, time, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
ROOT = Path(__file__).resolve().parent.parent; SITE = ROOT; ok = []; procs = []
LIVE, DOWN, RPC = 'http://localhost:8491', 'http://localhost:8492', 'http://127.0.0.1:8545'
ALICE, EVE, KEEPER, ADMIN = '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC', '0x90F79bf6EB2c4f870365E785982E1f101E93b906', '0x70997970C51812dc3A010C7d01b50e0d17dc79C8', '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266'
def check(name, cond, extra=''): ok.append((name, bool(cond))); print(('  ok   ' if cond else '  FAIL ') + name, extra if not cond else '')
def rpc(method, params=()):
    r = urllib.request.Request(RPC, json.dumps({'jsonrpc': '2.0', 'id': 1, 'method': method, 'params': list(params)}).encode(), {'content-type': 'application/json'}); return json.load(urllib.request.urlopen(r, timeout=20))
def start(cmd, cwd, url, body=None):
    procs.append(subprocess.Popen(cmd, cwd=cwd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
    for _ in range(80):
        try: rpc('eth_chainId') if url == RPC else urllib.request.urlopen(url, timeout=2); return
        except Exception: time.sleep(.25)
    raise SystemExit('could not start ' + ' '.join(cmd))

class Page:
    def __init__(s, br, base, w=1280, h=860, config=None, wallet=None, storage=None, reduced=True, touch=False):
        s.c = br.new_context(viewport={'width': w, 'height': h}, reduced_motion='reduce' if reduced else 'no-preference', has_touch=touch, is_mobile=touch, accept_downloads=True); s.base = base; s.errs = []
        s.c.route(re.compile('^https://'), lambda r: r.abort())
        if config: s.c.route('**/assets/js/config.js', lambda r: r.fulfill(content_type='text/javascript', body='window.SI_CONFIG = ' + json.dumps(config)))
        s.p = s.c.new_page(); s.p.on('pageerror', lambda e: s.errs.append(str(e))); s.p.on('console', lambda m: s.errs.append(m.text) if m.type == 'error' and 'ERR_FAILED' not in m.text and '502' not in m.text else None)
        s.p.add_init_script("try{sessionStorage.setItem('ataraxa-intro','1')}catch(e){}")
        for k, v in (storage or {}).items(): s.p.add_init_script(f"if(!localStorage.getItem({k!r}))localStorage.setItem({k!r},{json.dumps(json.dumps(v))})")
        if wallet: s.wallet = wallet; s.p.expose_function('__rpc', s.on_rpc); s.p.add_init_script(SHIM)
    def on_rpc(s, raw):
        q = json.loads(raw); m, p, w = q['method'], q.get('params') or [], s.wallet; w['log'].append(m)
        if m == 'eth_requestAccounts': return json.dumps({'error': {'code': 4001, 'message': 'User rejected the request.'}} if w.get('no_connect') else {'result': [w['acc']]})
        if m == 'eth_accounts': return json.dumps({'result': [w['acc']]})
        if m == 'eth_chainId': return json.dumps({'result': hex(w['chain'])})
        if m == 'wallet_switchEthereumChain':
            if w.get('unknown_chain'): return json.dumps({'error': {'code': 4902, 'message': 'Unrecognized chain'}})
            w['chain'] = int(p[0]['chainId'], 16); return json.dumps({'result': None})
        if m == 'wallet_addEthereumChain': w['added'] = p[0]; w['chain'] = int(p[0]['chainId'], 16); return json.dumps({'result': None})
        if m == 'eth_sendTransaction':
            if w.get('reject') or len(w['sent']) >= w.get('reject_after', 1e9): return json.dumps({'error': {'code': 4001, 'message': 'User rejected the request.'}})
            w['sent'].append(p[0])
        if m == 'eth_call' and w.get('down'): return json.dumps({'error': {'code': -32603, 'message': 'network error'}})
        if m == 'eth_call' and w.get('slow'): time.sleep(w['slow'])
        r = rpc(m, p)
        if m == 'eth_sendTransaction' and 'result' in r:
            w.setdefault('hashes', []).append(r['result'])
            if w.get('switch'): w['acc'] = w.pop('switch')
        return json.dumps({'error': r['error']} if 'error' in r else {'result': r['result']})
    def go(s, path='', wait=700): s.p.goto(s.base + '/' + path); s.p.wait_for_timeout(wait); return s.p
    def text(s, sel): return re.sub(r'\s+', ' ', s.p.locator(sel).first.inner_text())
    def close(s, name): check(name + ': no script errors', not s.errs, s.errs[:3]); s.c.close()
SHIM = """{const L={};const p={request:async a=>{const r=JSON.parse(await window.__rpc(JSON.stringify(a)));if(r.error)throw Object.assign(new Error(r.error.message),r.error);return r.result},on:(e,f)=>{(L[e]=L[e]||[]).push(f)},removeListener:()=>{}};window.__fire=(e,x)=>(L[e]||[]).forEach(f=>f(x));
const d=Object.freeze({info:{uuid:'t-1',name:'Test Wallet',icon:'data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22/%3E',rdns:'test.wallet'},provider:p});const go=()=>dispatchEvent(new CustomEvent('eip6963:announceProvider',{detail:d}));addEventListener('eip6963:requestProvider',go);go()}"""

def pages(br):
    print('pages')
    for w, h, touch in ((1440, 900, False), (390, 844, True), (320, 640, True), (820, 1180, True)):
        for path in ('index.html', 'how.html', 'app.html', 'app.html#nvda', 'app.html#compare', 'app.html#portfolio', 'app.html#activity'):
            P = Page(br, LIVE, w, h, touch=touch); p = P.go(path, 500); o = p.evaluate('document.documentElement.scrollWidth-innerWidth'); check(f'{path} at {w}: fits the width', o <= 0, o); P.close(f'{path} at {w}')
    P = Page(br, LIVE); p = P.go('index.html')
    bad = p.evaluate("""async()=>{const o=[];for(const a of document.querySelectorAll('a[href]')){const u=new URL(a.href);if(u.origin!==location.origin)continue;const r=await fetch(u.pathname);if(!r.ok){o.push(a.href);continue}if(u.hash&&u.pathname.endsWith('.html')&&!u.pathname.includes('app')){const d=new DOMParser().parseFromString(await r.text(),'text/html');if(!d.querySelector(u.hash))o.push(a.href)}}return o}"""); check('every link on the landing page goes somewhere', not bad, bad)
    check('six rows on the board', p.locator('#brd [data-href]').count() == 6); check('no live-feed chips anywhere, and nothing to explain while live', p.locator('.feed').count() == 0 and p.locator('[data-asof]').evaluate_all('e=>e.every(x=>!x.textContent)')); m = p.locator('[data-markets-x]'); p.wait_for_timeout(300); check('the Markets X link shows and points at the right account', m.is_visible() and m.get_attribute('href') == 'https://x.com/Ataraxa_Market' and m.get_attribute('aria-label') == 'Ataraxa Markets on X' and m.locator('svg').count() == 1, m.get_attribute('href')); check('no Labs link', p.locator('a[href*="Ataraxa_Labs"]').count() == 0 and 'Ataraxa Labs' not in P.text('footer')); check('no Find out how button', p.get_by_text('Find out how').count() == 0)
    p.click('#brd button[data-k=paid]'); check('board sorts', P.text('#brd [data-href] .nm b') == 'MSFT', P.text('#brd [data-href] .nm b')); check('sort is announced', p.locator('#brd [aria-sort=descending]').count() == 1)
    p.click('#vaults [data-t=spicy]'); check('filter dims the rest', p.locator('#acc a.dim').count() == 4 and p.locator('#brd [data-href]').count() == 2)
    p.fill('#dep', '10000'); p.click('#ff'); expect(p.locator('#ff')).to_contain_text('again', timeout=20000); want = p.evaluate("SI.funding('NVDA',168).reduce((v,x)=>v+1e4*.8*x,0)"); check('sleep through last week adds real hours', f'${want:.2f}' in P.text('#ffE'), (want, P.text('#ffE')))
    t = p.content(); check('no old demo claims or dashes', not re.search('demo|USDC|4\\.82M|—', re.sub('<svg.*?</svg>', '', t, flags=re.S)), re.findall('.{30}(?:demo|USDC|—).{20}', t)[:3]); P.close('landing')

def practice(br):
    print('practice')
    P = Page(br, LIVE); p = P.go('app.html'); check('six vaults', p.locator('.vc').count() == 6); check('starts with practice money', '$25,000' in P.text('#acct')); check('loading placeholders clear', p.locator('.sk').count() == 0)
    p.keyboard.press('/'); check('slash focuses search', p.evaluate("document.activeElement.id") == 'q'); p.keyboard.type('tes'); check('search finds Tesla', p.locator('.vc').count() == 1 and p.locator('.vc').get_attribute('data-s') == 'TSLA'); p.click('#qx'); check('clear brings all back', p.locator('.vc').count() == 6)
    p.keyboard.type('zzz'); check('says when nothing matches', 'Nothing matches' in P.text('#grid')); p.click('#clr'); check('and resets', p.locator('.vc').count() == 6)
    p.click('[data-star=TSLA]'); p.click('[data-f=watching]'); check('watch list', p.locator('.vc').count() == 1); p.reload(); p.wait_for_timeout(500); check('watch list survives a reload', p.locator('.vc').count() == 1 and p.locator('[data-star=TSLA]').get_attribute('aria-pressed') == 'true'); p.click('[data-f=all]')
    p.click('#sort'); p.click('#sortM [data-k=az]'); check('sort menu', p.locator('.vc').first.get_attribute('data-s') == 'AAPL')
    p.click('.vc[data-s=NVDA] .hit'); p.wait_for_timeout(300); check('card opens the vault', P.text('h1') == 'NVDA'); check('title follows', 'NVDA' in p.title())
    p.fill('#amt', ''); p.click('#go'); check('empty amount is refused', 'Enter an amount' in P.text('#err')); p.fill('#amt', '30000'); p.click('#go'); check('too much is refused', '$25,000' in P.text('#err')); p.fill('#amt', 'abc'); p.click('#go'); check('words are refused', 'Write it like' in P.text('#err')); p.fill('#amt', '1.000,50'); p.click('#go'); check('a comma for the cents is refused, not misread', 'Write it like' in P.text('#err'))
    p.fill('#amt', '10,000'); p.click('#go'); check('review step', 'Review deposit' in P.text('#act') and '$10,000.00' in P.text('#act')); p.click('#ok'); p.wait_for_selector('#see'); check('deposit lands', 'in the NVDA vault' in P.text('#act')); check('money moved', '$15,000' in P.text('#acct')); check('position card', '$10,000' in P.text('#mine'))
    # move the position back 5 hours: the next visit must pay exactly the five real hours, compounding, less costs
    r = p.evaluate("""()=>{const k='ataraxa-practice-v2',s=JSON.parse(localStorage.getItem(k));const t=SI.end-5*3600-60;s.pos.NVDA.last=t;s.pos.NVDA.q=[[t,1e4]];s.pos.NVDA.v=0;localStorage.setItem(k,JSON.stringify(s));let v=1e4;const R=SI.rates('NVDA').slice(-6);for(const x of R)v+=v*.8*x*1e-6-v*.011/8760;return v}""")
    p.reload(); p.wait_for_timeout(700); s = p.evaluate("JSON.parse(localStorage.getItem('ataraxa-practice-v2'))"); check('pays the hours that settled while away', abs(s['pos']['NVDA']['v'] - r) < 1e-6 and len(s['tolls']) == 6, (s['pos']['NVDA']['v'], r, len(s['tolls'])))
    p.reload(); p.wait_for_timeout(700); s2 = p.evaluate("JSON.parse(localStorage.getItem('ataraxa-practice-v2'))"); check('and never twice', s2['pos']['NVDA']['v'] == s['pos']['NVDA']['v'] and len(s2['tolls']) == 6)
    p.goto(LIVE + '/app.html#portfolio'); p.wait_for_timeout(400); check('portfolio shows it', '$10,000' in P.text('.pos') and 'NVDA' in P.text('.pos')); check('day by day', 'Day by day' in P.text('#main'))
    with p.expect_download() as d: p.click('#cs')
    body = Path(d.value.path()).read_text(); check('history downloads', body.startswith('time_utc,type,stock') and body.count('toll') == 6 and 'deposit,NVDA,10000' in body, body[:200])
    p.goto(LIVE + '/app.html#activity'); p.wait_for_timeout(300); check('activity lists it', p.locator('.row.ev').count() == 7)
    p.goto(LIVE + '/app.html#nvda'); p.wait_for_timeout(300); p.click('[data-m=wd]'); p.click('[data-v=max]'); p.click('#go'); p.click('#ok'); p.wait_for_selector('#see'); s = p.evaluate("JSON.parse(localStorage.getItem('ataraxa-practice-v2'))"); check('withdraw everything', abs(s['pos']['NVDA']['v'] + sum(q[1] for q in s['pos']['NVDA']['q'])) < .005 and p.evaluate("location.hash='portfolio'") and abs(s['cash'] - (15000 + r)) < .01, s['cash'])
    p.wait_for_timeout(300); check('portfolio is empty again', 'Nobody in the hammock' in P.text('#main')); p.goto(LIVE + '/app.html#nvda'); p.wait_for_timeout(300); p.click('[data-r2="30d"]'); check('30 day bars', 170 <= p.locator('#fc rect').count() <= 181, p.locator('#fc rect').count()); p.focus('#fc'); p.keyboard.press('ArrowLeft'); check('bars read with the keyboard', 'a year' in P.text('.chart .tt'))
    p.locator('#simD').fill('7'); check('replay follows the slider', '7 days ago' in P.text('#simDV'))
    p.click('#bell'); p.locator('label:has(#al-NVDA-neg)').click(); p.keyboard.press('Escape'); p.wait_for_timeout(250); check('alert is saved', p.evaluate("JSON.parse(localStorage.getItem('ataraxa-prefs-v1')).alerts.NVDA.neg") is True)
    p.click('.goo .main'); p.click('.goo .act >> nth=0'); p.wait_for_timeout(400); check('quick action opens compare', P.text('h1') == 'Compare' and p.locator('#cc [data-h]').count() == 6)
    p.click('#acct'); p.click('#mRs'); p.click('#dOk'); p.wait_for_timeout(200); check('start over', '$25,000' in P.text('#acct'))
    ledger(br, P)
    p.click('#acct'); p.click('#mC'); p.goto(LIVE + '/app.html#nvda'); p.wait_for_timeout(300); check('on-chain mode says no vault is open', 'No NVDA vault is open yet' in P.text('#act')); p.click('#toP'); check('and offers practice', p.locator('#go').count() == 1); P.close('practice')

def ledger(br, P):
    """The ways a saved balance used to go wrong: two tabs, tolls that arrive late, leaving halfway."""
    p = P.p; K = 'ataraxa-practice-v2'; read = lambda q=p: q.evaluate(f"JSON.parse(localStorage.getItem('{K}'))"); p.goto(LIVE + '/app.html#nvda'); p.wait_for_timeout(500)
    q = P.c.new_page(); q.add_init_script("try{sessionStorage.setItem('ataraxa-intro','1')}catch(e){}"); q.goto(LIVE + '/app.html#tsla'); q.wait_for_timeout(500)
    for t, a in ((p, '20000'), (q, '20000')): t.fill('#amt', a); t.click('#go')
    p.click('#ok'); p.wait_for_selector('#see'); q.click('#ok'); q.wait_for_timeout(500); s = read(); check('two tabs cannot spend the same money', s['cash'] == 5000 and list(s['pos']) == ['NVDA'], s); check('and the second is told why', 'You have $5,000.00 now' in q.inner_text('#err'), q.inner_text('#act')[:200]); q.close()
    # money taken out after an hour settled, but before we heard: that hour still pays on what was there
    p.evaluate(f"""()=>{{const s=JSON.parse(localStorage.getItem('{K}')),e=SI.end;s.cash=15000;s.pos={{NVDA:{{v:10000,put:10000,f:0,c:0,last:e-7200,since:e-7200,q:[[e-1800,-10000,1]]}}}};s.tolls=[];localStorage.setItem('{K}',JSON.stringify(s))}}"""); p.reload(); p.wait_for_timeout(700); s = read(); f = p.evaluate("SI.funding('NVDA',2)"); v = 1e4; v += v * .8 * f[0] - v * .011 / 8760
    check('a late toll is paid on what was there when it settled', len([t for t in s['tolls'] if t[2]]) == 1 and 'NVDA' not in s['pos'] and abs(s['cash'] - 15000 - (v - 1e4)) < 1e-6, (s, v))
    out = subprocess.run(['node', 'tests/site/ledger.test.js'], cwd=ROOT, capture_output=True, text=True); check('money adds up over thousands of random days', out.returncode == 0, out.stdout[-300:] + out.stderr[-300:])
    # tolls the page already knew about when it opened are announced too
    p.evaluate(f"""()=>{{const e=SI.end-9*86400;localStorage.setItem('{K}',JSON.stringify({{v:3,cash:15000,pos:{{NVDA:{{v:10000,put:10000,f:0,c:0,last:e,since:e,q:[]}}}},ev:[],tolls:[],f:0,c:0}}))}}"""); p.reload(); p.wait_for_timeout(1200); check('a returning visitor is told what landed', 'You slept through 21' in P.text('#toasts'), P.text('#toasts') if p.locator('#toasts').count() else 'no toast')
    p.evaluate(f"localStorage.removeItem('{K}')"); p.reload(); p.wait_for_timeout(500); p.emulate_media(reduced_motion='no-preference'); p.reload(); p.wait_for_timeout(1500); p.fill('#amt', '1000'); p.click('#go'); p.click('#ok'); p.evaluate("location.hash='vaults'"); p.wait_for_timeout(2500); s = read(); check('leaving halfway moves nothing', s['cash'] == 25000 and not s['pos'], s); check('cards settle with motion on', p.locator('.vc').count() == 6 and p.locator('.sk').count() == 0, p.locator('.sk').count()); p.click('[data-f=calm]'); p.click('[data-f=spicy]'); p.wait_for_timeout(900); check('quick filter changes keep the last one', sorted(p.locator('.vc').evaluate_all('e=>e.map(x=>x.dataset.s)')) == ['NVDA', 'TSLA']); p.click('[data-f=all]'); p.emulate_media(reduced_motion='reduce')
    # alerts: once per settled hour, and kept until read
    p.evaluate("()=>{const x=JSON.parse(localStorage.getItem('ataraxa-prefs-v1'))||{};x.alerts={AAPL:{aside:true},NVDA:{neg:true},toll:false};x.told={};x.log=[];localStorage.setItem('ataraxa-prefs-v1',JSON.stringify(x))}"); p.reload(); p.wait_for_timeout(900); neg = p.evaluate("SI.settledSince('NVDA',SI.end-86400).some(h=>h.r<0)"); n = p.locator('.toast.keep').count(); check('alerts say what happened, once', n == (1 if neg else 0), (n, neg)); p.reload(); p.wait_for_timeout(900); check('and do not repeat', p.locator('.toast.keep').count() == 0)
    # one stock missing from the feed must not freeze or relabel the other five
    P.c.route('**/api/funding*', lambda r: (lambda x: (x.update(markets=[m for m in x['markets'] if m['s'] != 'MSFT']), r.fulfill(content_type='application/json', body=json.dumps(x))))(json.loads(urllib.request.urlopen(LIVE + '/api/funding').read()))); p.reload(); p.wait_for_timeout(1500); x = p.evaluate("SI.SYMS.map(s=>[s,SI.stats(s).source])"); check('one missing stock leaves the others live', all((b == 'live') == (a != 'MSFT') for a, b in x), x); P.c.unroute('**/api/funding*')
    # a cached copy of the feed must not move the clock
    P.c.route('**/api/funding*', lambda r: (lambda x: (x.update(servedAt=time.strftime('%Y-%m-%dT%H:%M:%S.000Z', time.gmtime(p.evaluate('Date.now()') / 1000 - 140))), r.fulfill(content_type='application/json', headers={'age': '0'}, body=json.dumps(x))))(json.loads(urllib.request.urlopen(LIVE + '/api/funding').read()))); p.reload(); p.wait_for_timeout(1500); check('an old copy of the feed does not move the clock', abs(p.evaluate('SI.now()-Date.now()')) < 1000, p.evaluate('SI.now()-Date.now()')); P.c.unroute('**/api/funding*')
    p.evaluate("()=>localStorage.setItem('ataraxa-prefs-v1',JSON.stringify({sort:'nope',filt:'nope',range:7}))"); p.goto(LIVE + '/app.html'); p.reload(); p.wait_for_timeout(600); p.click('#sort'); p.click('#sortM [data-k=az]'); check('odd saved settings are ignored', p.locator('.vc').count() == 6 and p.locator('.vc').first.get_attribute('data-s') == 'AAPL')

def down(br):
    print('feeds down')
    P = Page(br, DOWN, storage={'ataraxa-practice-v2': {'v': 2, 'cash': 1000, 'pos': {'NVDA': {'v': 500, 'put': 500, 'f': 0, 'c': 0, 'last': int(time.time()), 'since': int(time.time())}}, 'ev': [], 'tolls': [], 'f': 0, 'c': 0}}); p = P.go('app.html', 4200)
    check('says it is a snapshot, with a date', 'snapshot of real Lighter funding' in P.text('#main') and 'Dec 23' in P.text('#main [data-asof]'), P.text('#main [data-asof]')); check('still shows real numbers', '9.1%' in P.text('.vc[data-s=NVDA]')); check('the date shows only because the feed is down', p.locator('[data-asof]:not(:empty)').count() >= 1)
    s = p.evaluate("JSON.parse(localStorage.getItem('ataraxa-practice-v2'))"); check('pays nothing it cannot verify', s['pos']['NVDA']['v'] == 500 and not s['tolls'])
    p.goto(DOWN + '/index.html'); p.wait_for_timeout(800); check('landing works too', p.locator('#brd [data-href]').count() == 6); P.close('feeds down')
    P = Page(br, DOWN, storage={'ataraxa-practice-v2': 'garbage'}); p = P.go('app.html'); check('survives broken saved data', '$25,000' in P.text('#acct')); P.close('broken storage')
    # /api is down but Lighter's public API answers: the browser reads it directly
    P = Page(br, DOWN); js = "const m=require('./tests/site/mock_lighter.js');process.stdout.write(JSON.stringify(m.reply(process.argv[1])))"
    P.c.route(re.compile('^https://api.rh.lighter.xyz/'), lambda r: r.fulfill(content_type='application/json', headers={'access-control-allow-origin': '*'}, body=subprocess.check_output(['node', '-e', js, r.request.url], cwd=ROOT)))
    p = P.go('app.html', 4000); check('falls back to Lighter directly', p.evaluate("SI.SYMS.every(s=>SI.stats(s).source==='live')") and p.locator('[data-asof]:not(:empty)').count() == 0, p.evaluate("SI.SYMS.map(s=>SI.stats(s).source)")); P.close('direct')

def chain(br):
    print('on-chain, against the real contract')
    from web3 import Web3
    start(['npx', 'hardhat', 'node'], ROOT / 'contracts', RPC); out = '/tmp/ataraxa_e2e_deploy.json'
    subprocess.check_call(['npx', 'hardhat', 'run', 'scripts/deploy.js', '--network', 'localhost'], cwd=ROOT / 'contracts', env={**os.environ, 'LOCAL': '1', 'KEEPER': KEEPER, 'OUT': out, 'CAP_USDG': '25000', 'MIN_USDG': '100'}, stdout=subprocess.DEVNULL)
    cfgp = '/tmp/ataraxa_e2e_config.js'; Path(cfgp).write_text((SITE / 'assets/js/config.js').read_text()); subprocess.check_call(['node', 'scripts/site_config.js', out], cwd=ROOT / 'contracts', env={**os.environ, 'CONFIG': cfgp, 'ALLOW_CHAIN_CHANGE': 'yes', 'CHAIN_NAME': 'Local test chain'}, stdout=subprocess.DEVNULL)
    cfg = json.loads(Path(cfgp).read_text().split('window.SI_CONFIG = ')[1].rstrip().rstrip(';')); D = json.loads(Path(out).read_text()); check('deploy output switches the vault on', cfg['vaults']['NVDA']['address'] == D['vault'] and cfg['chain']['id'] == 31337)
    w3 = Web3(Web3.HTTPProvider(RPC)); abi = json.loads((ROOT / 'keeper/ataraxa_keeper/vault_abi.json').read_text()); v = w3.eth.contract(address=D['vault'], abi=abi)
    e20 = [{'name': n, 'type': 'function', 'inputs': [{'name': 'a', 'type': 'address'}] + ([{'name': 'x', 'type': 'uint256'}] if n == 'mint' else []), 'outputs': [] if n == 'mint' else [{'name': '', 'type': 'uint256'}], 'stateMutability': 'view' if n == 'balanceOf' else 'nonpayable'} for n in ('mint', 'balanceOf')] + [{'name': 'approve', 'type': 'function', 'inputs': [{'name': 's', 'type': 'address'}, {'name': 'x', 'type': 'uint256'}], 'outputs': [{'name': '', 'type': 'bool'}], 'stateMutability': 'nonpayable'}]; u = w3.eth.contract(address=D['usdg'], abi=e20)
    tx = lambda f, who=ADMIN: w3.eth.wait_for_transaction_receipt(f.transact({'from': who})); tx(u.functions.mint(ALICE, 20_000 * 10**6)); tx(u.functions.mint(EVE, 20_000 * 10**6)); tx(v.functions.setAllowed([ALICE], True))
    st = {'ataraxa-prefs-v1': {'mode': 'chain'}}; W = lambda acc=ALICE, chain=31337, **k: {'acc': acc, 'chain': chain, 'sent': [], 'log': [], **k}
    P = Page(br, LIVE, config=cfg, wallet=W(chain=1), storage=st); p = P.go('app.html#nvda'); check('asks for a wallet, does not grab it', 'Connect a wallet to see' in P.text('#act') and 'eth_requestAccounts' not in P.wallet['log'])
    P.wallet['no_connect'] = True; p.click('#cn'); p.click('[data-w]'); p.wait_for_timeout(200); check('connection refused is handled', 'said no' in P.text('#de')); P.wallet['no_connect'] = False
    p.click('[data-w]'); p.wait_for_timeout(1200); check('connects and switches network', P.wallet['chain'] == 31337 and '0x3C44' in P.text('#acct'), P.text('#acct')); check('reads the balance', '20,000.00 in your wallet' in P.text('#act'), P.text('#act'))
    p.fill('#amt', '50'); p.click('#go'); check('minimum', 'smallest deposit is 100' in P.text('#err')); p.fill('#amt', '20001'); p.click('#go'); check('balance', 'wallet holds 20,000.00' in P.text('#err')); p.fill('#amt', '1.1234567'); p.click('#go'); check('too many decimals', '6 decimals' in P.text('#err'))
    p.fill('#amt', '10000'); p.click('#go'); check('needs the risk box', 'Tick the box' in P.text('#err') and not P.wallet['sent']); p.check('#ck1'); check('box ticks', p.locator('#ck1').is_checked()); check('approval is for the exact amount', 'Approve 10,000.00' in P.text('#goL'))
    P.wallet['reject'] = True; p.click('#go'); p.wait_for_timeout(500); check('rejecting in the wallet sends nothing', 'said no' in P.text('#err') and u.functions.balanceOf(D['vault']).call() == 0, P.text('#act')); P.wallet['reject'] = False
    check('keeps the amount and the tick', p.input_value('#amt') == '10000' and p.is_checked('#ck1')); p.click('#go'); p.wait_for_selector('#again', timeout=20000); check('deposit goes through', '10,000.00 USDG is in the NVDA vault' in P.text('#act')); check('two transactions: approve then deposit', len(P.wallet['sent']) == 2 and int(P.wallet['sent'][0]['data'][-64:], 16) == 10_000 * 10**6); check('the vault really holds it', v.functions.idle().call() == 10_000 * 10**6)
    check('position from the chain', '10,000.00 USDG' in P.text('#mine')); p.click('#again'); P.wallet['down'] = True; p.wait_for_timeout(21500); check('a dropped connection keeps the last answer and says so', '10,000.00 USDG' in P.text('#mine') and 'the last answer we had' in P.text('#mine'), P.text('#mine')); P.wallet['down'] = False; p.wait_for_timeout(21500); check('and recovers by itself', 'the last answer we had' not in P.text('#mine'));
    P.wallet['slow'] = .4; p.goto(LIVE + '/app.html#portfolio'); p.wait_for_timeout(150); P.wallet['acc'] = EVE; p.evaluate(f"window.__fire('accountsChanged',['{EVE}'])"); p.wait_for_timeout(6000); check('portfolio never shows the previous account', 'Nobody in the hammock' in P.text('#main') and '10,000' not in P.text('#main'), P.text('#main')); P.wallet['slow'] = 0; P.wallet['acc'] = ALICE; p.evaluate(f"window.__fire('accountsChanged',['{ALICE}'])"); p.goto(LIVE + '/app.html#nvda'); p.wait_for_timeout(1500);  p.click('[data-m=wd]'); check('new shares stay put for a day', 'stay put for a day' in P.text('#act') and p.locator('#go').is_disabled(), P.text('#act'))
    rpc('evm_increaseTime', [86401]); rpc('evm_mine'); p.reload(); p.wait_for_timeout(1200); p.click('[data-m=wd]'); p.fill('#amt', '4000'); p.click('#go'); p.wait_for_selector('#again', timeout=20000); check('withdrawal joins the queue', 'in the queue' in P.text('#act') and v.functions.requestCount().call() == 1); check('and is listed', p.locator('[data-cx]').count() == 1)
    p.click('[data-cx]'); p.wait_for_selector('[data-cx]', state='detached', timeout=15000); check('cancel returns the shares', v.functions.queuedShares().call() == 0 and 'cancelled' in P.text('#mine'))
    p.click('[data-m=wd]'); p.click('[data-v=max]'); p.click('#go'); p.wait_for_selector('#again', timeout=20000); check('max withdraws every share', v.functions.balanceOf(ALICE).call() == 0)
    tx(v.functions.fulfillRedeems([1]), KEEPER); check('the keeper pays it out', abs(u.functions.balanceOf(ALICE).call() - 20_000 * 10**6) <= 1); p.goto(LIVE + '/app.html#portfolio'); p.wait_for_timeout(900); check('portfolio is empty again', 'Nobody in the hammock' in P.text('#main')); p.goto(LIVE + '/app.html#activity'); p.wait_for_timeout(400); check('activity lists the transactions', p.locator('.row.ev').count() == 5, p.locator('.row.ev').count())
    p.goto(LIVE + '/app.html#tsla'); p.wait_for_timeout(300); check('other stocks still say closed', 'No TSLA vault' in P.text('#act')); p.reload(); p.wait_for_timeout(900); check('reconnects quietly after a reload', '0x3C44' in P.text('#acct') and P.wallet['log'].count('eth_requestAccounts') == 2)
    P.wallet['acc'] = EVE; p.evaluate(f"window.__fire('accountsChanged',['{EVE}'])"); p.goto(LIVE + '/app.html#nvda'); p.wait_for_timeout(900); check('a wallet off the allowlist cannot deposit', 'not on the vault’s allowlist' in P.text('#act') and p.locator('#go').is_disabled())
    tx(v.functions.pause(True, False)); P.wallet['acc'] = ALICE; p.evaluate(f"window.__fire('accountsChanged',['{ALICE}'])"); p.wait_for_timeout(900); check('paused deposits are shown', 'paused' in P.text('#act') and p.locator('#go').is_disabled(), P.text('#act')); tx(v.functions.unpause(True, False))
    p.reload(); p.wait_for_timeout(900); tx(v.functions.setParams(5000 * 10**6, 100 * 10**6, 7200, 300)); p.fill('#amt', '6000'); p.check('#ck1'); p.click('#go'); p.wait_for_timeout(1500); check('a cap change mid-form is caught by the dry run', 'cap' in P.text('#err') or 'room' in P.text('#err'), P.text('#act')); check('no deposit was sent', v.functions.totalAssets().call() < 10**6)
    tx(v.functions.setParams(25000 * 10**6, 100 * 10**6, 7200, 300)); p.reload(); p.wait_for_timeout(900); p.fill('#amt', '7000'); p.check('#ck1'); P.wallet['reject_after'] = len(P.wallet['sent']) + 1; p.click('#go'); p.wait_for_timeout(2500); check('a no after the approval says what did go through', 'The approval went through. No USDG moved.' in P.text('#err') and 'Nothing was sent' not in P.text('#err'), P.text('#err')); P.wallet.pop('reject_after'); tx(u.functions.approve(D['vault'], 0), ALICE); p.reload(); p.wait_for_timeout(1000); p.fill('#amt', '7000'); p.check('#ck1'); n = len(P.wallet['sent']); P.wallet['switch'] = EVE; p.click('#go'); p.wait_for_timeout(2500); check('an account switched between the two steps stops the deposit', len(P.wallet['sent']) - n <= 1 and v.functions.totalAssets().call() < 10**6 and 'account' in P.text('#main') + P.text('body'), (len(P.wallet['sent']) - n, P.text('#act'))); P.wallet.pop('switch', None); P.wallet['acc'] = ALICE
    h = P.wallet['hashes'][0]; p.evaluate("h=>localStorage.setItem('ataraxa-txs-v1',JSON.stringify([{t:1798030000,s:'NVDA',k:'deposit',h,a:'1000000',st:'sent'}]))", h); p.goto(LIVE + '/app.html#activity'); p.reload(); p.wait_for_timeout(1800); check('a transaction left open is looked up later', p.evaluate("JSON.parse(localStorage.getItem('ataraxa-txs-v1'))[0].st") == 'ok', p.evaluate("localStorage.getItem('ataraxa-txs-v1')"))
    P.close('on-chain'); P = Page(br, LIVE, config=cfg, wallet=W(chain=5, unknown_chain=True), storage=st); p = P.go('app.html#nvda'); p.click('#cn'); p.click('[data-w]'); p.wait_for_timeout(1000); check('adds the network when the wallet does not know it', P.wallet.get('added', {}).get('chainName') == 'Local test chain'); P.close('add network')
    bad = json.loads(json.dumps(cfg)); bad['usdg'] = '0x' + '11' * 20; P = Page(br, LIVE, config=bad, wallet=W(), storage=st); p = P.go('app.html#nvda'); p.click('#cn'); p.click('[data-w]'); p.wait_for_timeout(1000); check('refuses a vault that takes another token', 'Do not deposit' in P.text('#act'), P.text('#act')); P.close('wrong token')

if __name__ == '__main__':
    want = sys.argv[1:] or ['pages', 'practice', 'down', 'chain']
    try:
        start(['node', 'tests/site/serve.js', 'live', '8491'], SITE, LIVE + '/404.html'); start(['node', 'tests/site/serve.js', 'down', '8492'], SITE, DOWN + '/404.html')
        with sync_playwright() as pw:
            br = pw.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
            for n in want: globals()[n](br)
            br.close()
    finally:
        for x in procs: x.terminate()
    bad = [n for n, c in ok if not c]; print(f'\n{len(ok) - len(bad)} of {len(ok)} checks passed'); [print('  FAILED', n) for n in bad]; sys.exit(1 if bad else 0)

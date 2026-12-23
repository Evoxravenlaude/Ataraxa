// Local preview of the site with its API: node tests/site/serve.js [live|down] [port]
// live: /api/funding runs the real handler against mocked Lighter data. down: both API routes fail.
const http = require('http'), fs = require('fs'), path = require('path');
const mode = process.argv[2] || 'live', port = +(process.argv[3] || 8391), root = process.env.ROOT || path.join(__dirname, '../..');
if (mode === 'live') require('./mock_lighter.js').install();
const funding = require('../../api/funding.js');
const T = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', woff2: 'font/woff2', json: 'application/json', webmanifest: 'application/manifest+json', txt: 'text/plain', xml: 'application/xml' };
let headers = {}; try { const v = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8')); for (const h of (v.headers.find(x => x.source === '/(.*)') || { headers: [] }).headers) headers[h.key] = h.value; } catch (e) { /* no config yet */ }
const wrap = res => ({ setHeader: (k, v) => res.setHeader(k, v), status(c) { res.statusCode = c; return this; }, send: b => res.end(b), json: b => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(b)); } });
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x'); for (const [k, v] of Object.entries(headers)) if (k !== 'Strict-Transport-Security') res.setHeader(k, v);
  if (u.pathname.startsWith('/api/')) {
    if (mode === 'down') { res.statusCode = 502; return res.end('{}'); }
    if (u.pathname === '/api/funding') return funding({ query: Object.fromEntries(u.searchParams) }, wrap(res));
    if (u.pathname === '/api/market') { const px = require('./mock_lighter.js').PRICES; res.setHeader('content-type', 'application/json'); const j = () => 1 + (Math.random() - .5) * 4e-4; return res.end(JSON.stringify({ generatedAt: new Date().toISOString(), tokens: Object.entries(px).map(([s, p]) => { const m = p * j(); return { s, n: s, b: +(m - .05).toFixed(2), k: +(m + .05).toFixed(2), m: 1, h: false }; }) })); }
  }
  if (mode === 'live' && u.pathname === '/assets/js/snapshot.js') { res.setHeader('content-type', 'text/javascript; charset=utf-8'); return res.end(require('./mock_lighter.js').pageSnapshot()); }
  let f = path.join(root, decodeURIComponent(u.pathname)); if (u.pathname.endsWith('/')) f = path.join(f, 'index.html');
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; f = path.join(root, '404.html'); if (!fs.existsSync(f)) return res.end('not found'); }
  res.setHeader('content-type', (T[f.split('.').pop()] || 'application/octet-stream') + (/\.(html|js|css|json|txt|xml|webmanifest)$/.test(f) ? '; charset=utf-8' : '')); fs.createReadStream(f).pipe(res);
}).listen(port, () => console.log(`http://localhost:${port} (${mode})`));

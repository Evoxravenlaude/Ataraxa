// Switches a deployed vault on in the app: node scripts/site_config.js deploy.json [more.json ...]
// Reads the files written by scripts/deploy.js and rewrites assets/js/config.js, and lets the site's security policy reach a custom RPC. Only public addresses go in.
const fs = require('fs'), path = require('path');
const files = process.argv.slice(2);
if (!files.length) { console.error('usage: node scripts/site_config.js deploy.json [more.json ...]'); process.exit(1); }
const target = process.env.CONFIG || path.join(__dirname, '../../assets/js/config.js');
const src = fs.readFileSync(target, 'utf8');
const m = src.match(/window\.SI_CONFIG = (\{[\s\S]*\});\s*$/); if (!m) throw new Error('config.js is not in the expected shape');
const cfg = JSON.parse(m[1]);
for (const f of files) {
  const d = JSON.parse(fs.readFileSync(f, 'utf8'));
  if (!/^0x[0-9a-fA-F]{40}$/.test(d.vault) || !/^0x[0-9a-fA-F]{40}$/.test(d.usdg)) throw new Error(f + ': missing addresses');
  if (d.chainId !== cfg.chain.id && process.env.ALLOW_CHAIN_CHANGE !== 'yes') throw new Error(`${f}: deployed on chain ${d.chainId}, the site is set to ${cfg.chain.id}. Set ALLOW_CHAIN_CHANGE=yes for a testnet or local copy.`);
  cfg.chain.id = d.chainId; cfg.usdg = d.usdg; cfg.vaults[d.stock] = { address: d.vault, fromBlock: d.block || 0 };
}
if (process.env.RPC) { // this URL is public: anyone can read it in the page
  const u = new URL(process.env.RPC); if ((u.pathname.length > 1 || u.search) && process.env.RPC_IS_PUBLIC !== 'yes') throw new Error('That RPC URL looks like it has a key in it, and it would be published. Use a keyless one, or a key locked to your domain and set RPC_IS_PUBLIC=yes.');
  cfg.chain.rpc = process.env.RPC;
}
if (process.env.CHAIN_NAME) cfg.chain.name = process.env.CHAIN_NAME;
if (process.env.RPC && !process.env.CONFIG) { // the Content-Security-Policy in vercel.json lists every host the pages may call
  const vp = path.join(__dirname, '../../vercel.json'), v = fs.readFileSync(vp, 'utf8'), host = new URL(process.env.RPC).origin;
  if (!v.includes(host)) fs.writeFileSync(vp, v.replace(/connect-src [^;]*/, (m2) => m2 + ' ' + host));
}
fs.writeFileSync(target, src.slice(0, m.index) + 'window.SI_CONFIG = ' + JSON.stringify(cfg, null, 2) + ';\n');
console.log('vaults on in the app:', Object.entries(cfg.vaults).filter(([, v]) => v).map(([s, v]) => s + ' ' + v.address).join(', '));

// On-chain mode: finds the browser's wallets (EIP-6963, then window.ethereum), reads one vault in a single call, and
// builds the four transactions a depositor needs. No library: the calls are small and fixed. Nothing here ever sees a key;
// every transaction is shown and signed in the person's own wallet.
window.CH = (() => {
  const C = SI.CFG, HEXID = '0x' + C.chain.id.toString(16);
  const W = { list: [], p: null, name: '', acc: null, chain: null };
  const subs = []; const emit = () => subs.forEach(f => { try { f(W); } catch (e) { console.error(e); } });

  // ---------- encoding ----------
  const SEL = { asset: '0x38d52e0f', status: '0x645b8b1b', deposit: '0xe2bbb158', requestRedeem: '0x107703ab', cancelRedeem: '0x539ffb77', requestIdsOf: '0x7b6d0611', requests: '0x81d12c58', approve: '0x095ea7b3', balanceOf: '0x70a08231' };
  const isAddr = a => /^0x[0-9a-fA-F]{40}$/.test(a || '');
  const word = v => { if (typeof v === 'string') { if (!isAddr(v)) throw new Error('bad address'); return v.slice(2).toLowerCase().padStart(64, '0'); } if (v < 0n || v >= 1n << 256n) throw new Error('out of range'); return v.toString(16).padStart(64, '0'); };
  const call = (sel, ...a) => SEL[sel] + a.map(word).join('');
  const words = hex => (hex || '0x').slice(2).match(/.{64}/g) || [];
  const big = w => BigInt('0x' + w), addr = w => '0x' + w.slice(24);
  /** "1,000.5" -> 1000500000n for 6 decimals. Null when it is not a plain positive number. */
  function parse(s, d = 6) { s = SI.plain(s); if (s == null) return null; const m = s.match(/^(\d*)(?:\.(\d*))?$/); if (!m || (m[2] || '').length > d) return null; return BigInt((m[1] || '0') + (m[2] || '').padEnd(d, '0')); }
  function format(v, d = 6, show = 2) { const neg = v < 0n; if (neg) v = -v; const s = v.toString().padStart(d + 1, '0'), i = s.slice(0, -d), f = s.slice(-d).slice(0, show); return (neg ? '−' : '') + i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (show ? '.' + f : ''); }

  // ---------- wallets ----------
  addEventListener('eip6963:announceProvider', e => { const d = e.detail; if (!d || !d.provider || W.list.some(x => x.id === d.info.uuid)) return; W.list.push({ id: d.info.uuid, rdns: d.info.rdns, name: String(d.info.name).slice(0, 40), icon: /^data:image\//.test(d.info.icon || '') ? d.info.icon : '', p: d.provider }); emit(); resume(); });
  setTimeout(() => dispatchEvent(new Event('eip6963:requestProvider')), 0);
  setTimeout(() => { if (!W.list.length && window.ethereum) { W.list.push({ id: 'injected', rdns: 'injected', name: 'Browser wallet', icon: '', p: window.ethereum }); emit(); resume(); } }, 400);
  let resumed = false;
  async function resume() { // reconnect quietly if this site was connected before; never opens a prompt
    const want = SI.store.get('ataraxa-wallet', null); if (resumed || W.acc || !want) return; const w = W.list.find(x => x.rdns === want); if (!w) return; resumed = true;
    try { const a = await w.p.request({ method: 'eth_accounts' }); if (a && a[0]) await use(w, a[0]); } catch (e) { /* stay disconnected */ }
  }
  let off = true; // after Disconnect, wallet events must not bring the account back
  const onAcc = a => { if (off) return; W.acc = a && isAddr(a[0]) ? a[0] : null; if (!W.acc) SI.store.set('ataraxa-wallet', null); emit(); };
  const onChain = c => { if (off) return; W.chain = Number(c); emit(); };
  async function use(w, acc) {
    if (W.p && W.p.removeListener) { W.p.removeListener('accountsChanged', onAcc); W.p.removeListener('chainChanged', onChain); }
    if (!isAddr(acc)) throw new Error('The wallet did not share an account.');
    off = false; W.p = w.p; W.name = w.name; W.acc = acc; W.chain = Number(await w.p.request({ method: 'eth_chainId' })); SI.store.set('ataraxa-wallet', w.rdns);
    if (w.p.on) { w.p.on('accountsChanged', onAcc); w.p.on('chainChanged', onChain); } emit();
  }
  async function connect(id) { const w = W.list.find(x => x.id === id) || W.list[0]; if (!w) throw new Error('No wallet found in this browser.'); const a = await w.p.request({ method: 'eth_requestAccounts' }); if (!a || !a[0]) throw new Error('The wallet did not share an account.'); await use(w, a[0]); }
  function disconnect() { off = true; SI.store.set('ataraxa-wallet', null); W.acc = null; emit(); }
  const right = () => W.chain === C.chain.id;
  async function switchChain() {
    try { await W.p.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: HEXID }] }); }
    catch (e) {
      const code = e.code === -32603 && e.data && e.data.originalError ? e.data.originalError.code : e.code; if (code !== 4902) throw e;
      await W.p.request({ method: 'wallet_addEthereumChain', params: [{ chainId: HEXID, chainName: C.chain.name, nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 }, rpcUrls: [C.chain.rpc], blockExplorerUrls: C.chain.explorer ? [C.chain.explorer] : [] }] });
    }
    W.chain = Number(await W.p.request({ method: 'eth_chainId' })); emit();
  }

  // ---------- reading ----------
  let rid = 0;
  async function rpc(method, params) {
    if (W.acc && right()) return W.p.request({ method, params });
    const c = new AbortController(), t = setTimeout(() => c.abort(), 9000);
    try { const r = await fetch(C.chain.rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++rid, method, params }), signal: c.signal }); const j = await r.json(); if (j.error) throw Object.assign(new Error(j.error.message), j.error); return j.result; } finally { clearTimeout(t); }
  }
  const read = (to, data) => rpc('eth_call', [{ to, data }, 'latest']);
  const vault = s => (C.vaults[s] && isAddr(C.vaults[s].address) ? C.vaults[s].address : null);
  const checked = {};
  async function status(s) {
    const v = vault(s), who = W.acc || '0x0000000000000000000000000000000000000000';
    if (!checked[v]) { const a = addr(words(await read(v, call('asset')))[0]); if (a.toLowerCase() !== C.usdg.toLowerCase()) throw new Error('This vault does not take USDG. Do not deposit.'); checked[v] = 1; }
    const w = words(await read(v, call('status', who))); if (w.length < 21) throw new Error('The vault did not answer.');
    const K = ['totalAssets', 'totalShares', 'idle', 'lighterEquity', 'pendingInbound', 'lastReport', 'depositCap', 'minDeposit', 'queuedShares', 'queuedAssets', 'navFresh', 'depositsPaused', 'withdrawalsPaused', 'allowlistEnabled', 'userAllowed', 'userShares', 'userAssets', 'userCash', 'userAllowance', 'now', 'userUnlockAt'];
    const o = { who }; K.forEach((k, i) => { o[k] = i >= 10 && i <= 14 ? big(w[i]) === 1n : big(w[i]); });
    o.toShares = a => a * (o.totalShares + 1000000n) / (o.totalAssets + 1n); o.toAssets = x => x * (o.totalAssets + 1n) / (o.totalShares + 1000000n); o.room = o.depositCap > o.totalAssets ? o.depositCap - o.totalAssets : 0n;
    return o;
  }
  /** This wallet's withdrawal requests, newest first: every open one, and the last few that are done. */
  async function requests(s, done = 6) {
    const v = vault(s); if (!W.acc) return []; const w = words(await read(v, call('requestIdsOf', W.acc))), ids = w.slice(2).map(big).slice(-60).reverse(); let n = 0;
    const all = await Promise.all(ids.map(async id => { const q = words(await read(v, call('requests', id))); return { id, receiver: addr(q[1]), shares: big(q[2]), at: Number(big(q[3])), state: Number(big(q[4])) }; }));
    return all.filter(x => x.state === 0 || n++ < done);
  }

  // ---------- writing ----------
  const ERR = {
    '3d693ada': 'This wallet is not on the vault’s allowlist yet.', '6fed7d85': 'New shares stay put for a day after a deposit. Try again later.', 'da829339': 'The vault is paused right now.', '0c5d582f': 'The vault’s value report is out of date, so deposits wait for the next one.',
    'a4875a49': 'That would take the vault over its cap.', 'd313d3a2': 'That is under the vault’s minimum.', '2746152a': 'The share price moved while you were signing. Try again.', '41cc6b21': 'That request is already paid or cancelled.',
    'fb8f41b2': 'The approval is smaller than the deposit.', 'e450d38c': 'The wallet does not hold enough USDG.', '5274afe7': 'The USDG transfer failed.',
  };
  const hexIn = (e, d = 0) => { if (!e || d > 5) return null; if (typeof e === 'string') { const m = e.match(/0x[0-9a-f]{8,}/i); return m && m[0]; } if (typeof e === 'object') { for (const k of ['data', 'error', 'originalError', 'cause', 'info', 'message']) { const h = hexIn(e[k], d + 1); if (h && ERR[h.slice(2, 10).toLowerCase()]) return h; } } return null; };
  /** Errors after a transaction was handed over. They must never read as "nothing was sent". */
  const sent = m => Object.assign(new Error(m), { sent: true });
  function explain(e) {
    if (e && (e.sent || e.ours)) return { text: e.message, sent: !!e.sent };
    const code = e && (e.code ?? (e.data && e.data.originalError && e.data.originalError.code)), msg = String((e && e.message) || e || '');
    if (code === 4001 || /user (rejected|denied)|rejected the request/i.test(msg)) return { rejected: true, text: 'You said no in your wallet. Nothing was sent.' };
    if (code === -32002) return { text: 'Your wallet already has a request open. Finish it there.' };
    const h = hexIn(e); if (h) return { text: ERR[h.slice(2, 10).toLowerCase()] };
    if (/insufficient funds/i.test(msg)) return { text: 'Not enough ETH in the wallet to pay the network fee.' };
    if (/abort|failed to fetch|network|timeout/i.test(msg)) return { text: 'The network did not answer. Nothing was sent.' };
    return { text: msg && msg.length < 140 ? msg : 'The transaction did not go through.' };
  }
  const ours = m => Object.assign(new Error(m), { ours: true });
  /** `from` is the account the person was looking at when they pressed the button. If the wallet moved on, stop. */
  async function send(from, to, data) {
    const p = W.p, same = async () => {
      if (!W.acc || W.acc.toLowerCase() !== from.toLowerCase()) throw ours('Your wallet switched to another account, so this was stopped. Check the amount and try again.');
      const [a, c] = await Promise.all([p.request({ method: 'eth_accounts' }), p.request({ method: 'eth_chainId' })]);
      if (!a || !a.some(x => x.toLowerCase() === from.toLowerCase())) throw ours('Your wallet switched to another account, so this was stopped. Check the amount and try again.');
      if (Number(c) !== C.chain.id) throw ours(`Your wallet is not on ${C.chain.name} any more. Nothing was sent.`);
    };
    await same();
    await p.request({ method: 'eth_call', params: [{ from, to, data }, 'latest'] }); // a dry run, so a sure failure never reaches the wallet
    await same();
    const h = await p.request({ method: 'eth_sendTransaction', params: [{ from, to, data, value: '0x0', chainId: HEXID }] }).catch(e => {
      if (e && (e.code === 4001 || e.code === -32002) || /rejected|denied|insufficient funds/i.test(String(e && e.message)) || hexIn(e)) throw e; // surely not sent
      throw sent('Your wallet reported a problem. Check its activity before you try again.');
    });
    if (!/^0x[0-9a-fA-F]{64}$/.test(h || '')) throw sent('Your wallet did not say what it did. Check its activity before you try again.');
    return h;
  }
  /** 'ok', 'failed' or null while nobody knows yet. */
  async function receipt(hash) { const r = await rpc('eth_getTransactionReceipt', [hash]).catch(() => null); return r ? (Number(r.status) === 1 ? 'ok' : 'failed') : null; }
  async function wait(hash) {
    for (let i = 0; i < 160; i++) { const r = await receipt(hash); if (r === 'failed') throw Object.assign(sent('The transaction went through the network but failed. Nothing moved except the network fee.'), { failed: true }); if (r) return r; await new Promise(f => setTimeout(f, i < 10 ? 700 : 1800)); }
    throw sent('It was sent, and the network has not confirmed it yet. Do not send it again: watch it on the explorer or in Activity.');
  }
  return {
    W, on: f => { subs.push(f); }, connect, disconnect, switchChain, right, vault, status, requests, parse, format, explain, wait, receipt,
    approve: (from, s, amt) => send(from, C.usdg, call('approve', vault(s), amt)),
    deposit: (from, s, amt, min) => send(from, vault(s), call('deposit', amt, min)),
    redeem: (from, s, shares) => send(from, vault(s), call('requestRedeem', shares, from)),
    cancel: (from, s, id) => send(from, vault(s), call('cancelRedeem', id)),
    usdg: async () => (W.acc ? big(words(await read(C.usdg, call('balanceOf', W.acc)))[0]) : 0n),
    short: a => a.slice(0, 6) + '…' + a.slice(-4), tx: h => (C.chain.explorer ? `${C.chain.explorer}/tx/${h}` : ''), address: a => (C.chain.explorer ? `${C.chain.explorer}/address/${a}` : ''),
  };
})();

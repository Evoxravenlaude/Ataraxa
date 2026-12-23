// Random walks against an independent model of what really exists. The keeper is honest here, but withdrawals on Lighter
// sometimes fail silently, strangers send USDG, and users come and go. SEEDS=200 STEPS=200 for a longer run.
const { expect } = require('chai'); const { ethers } = require('hardhat'); const { time } = require('@nomicfoundation/hardhat-network-helpers');
const U = (x) => ethers.parseUnits(String(x), 6), SEEDS = Number(process.env.SEEDS || 12), STEPS = Number(process.env.STEPS || 110);
function rng(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
describe('Fuzz', function () { this.timeout(0);
  it(`${SEEDS} random walks of ${STEPS} steps keep every promise about the money`, async () => {
    const [admin, keeper, guardian, ...rest] = await ethers.getSigners(), users = rest.slice(0, 4), eve = rest[5]; const ops = {};
    for (let seed = 1; seed <= SEEDS; seed++) {
      const R = rng(seed * 7919), ri = (a, b) => BigInt(Math.floor(Number(a) + R() * Number(b - a)));
      const usdg = await (await ethers.getContractFactory('MockUSDG')).deploy(), L = await (await ethers.getContractFactory('MockLighter')).deploy(usdg);
      const v = await (await ethers.getContractFactory('AtaraxaVault')).deploy(usdg, 'X', admin, keeper, guardian, L, U(1e12), 1n), K = v.connect(keeper), G = v.connect(guardian);
      for (const u of [...users, eve]) { await usdg.mint(u, U(1e7)); await usdg.connect(u).approve(v, ethers.MaxUint256); } await v.setAllowed(users, true); await usdg.mint(L, U(1e10));
      let eq = 0n, transit = [], put = 0n, out = 0n, gains = 0n, donated = 0n; let open = []; const sum = (a) => a.reduce((x, y) => x + y, 0n);
      const go = async (name, p) => { try { await (await p).wait(); ops[name] = (ops[name] || 0) + 1; return true; } catch (e) { ops[name + ' refused'] = (ops[name + ' refused'] || 0) + 1; return false; } };
      for (let i = 0; i < STEPS; i++) {
        const x = R(), u = users[Number(ri(0n, 4n))], price0 = await v.convertToAssets(10n ** 24n); let userOp = false;
        if (x < .18) { userOp = true; const a = R() < .2 ? ri(1n, 50n) : ri(1n, 50_000_000_000n); if (await go('deposit', v.connect(u).deposit(a, 0))) put += a; }
        else if (x < .32) { userOp = true; const b = await v.balanceOf(u); if (b > 0n) { const s = R() < .4 ? b : b * ri(1n, 1000n) / 1000n; if (s > 0n && await go('request', v.connect(u).requestRedeem(s, u))) open.push([await v.requestCount() - 1n, u]); } }
        else if (x < .37 && open.length) { userOp = true; const k = Number(ri(0n, BigInt(open.length))); if (await go('cancel', v.connect(open[k][1]).cancelRedeem(open[k][0]))) open.splice(k, 1); }
        else if (x < .49) { const idle = await v.idle(), q = await v.queuedAssets(); if (idle > q) { const a = (idle - q) * ri(1n, 1001n) / 1000n; if (a > 0n && await go('push', K.pushToLighter(a))) eq += a; } }
        else if (x < .66) { // report the truth: what Lighter has, and what is really on its way
          await time.increase(R() < .2 ? 90_000 : 301); const lim = (await v.totalAssets()) * 250n / 10_000n, pnl = lim * ri(0n, 1900n) / 1000n - lim * 9n / 10n; if (eq + pnl < 0n || eq === 0n) continue; const real = eq + pnl;
          if (await go('report', K.reportNav(real, sum(transit), await v.pendingInbound()))) { if (await v.navRefused()) { ops['report frozen'] = (ops['report frozen'] || 0) + 1; await G.overrideNav(real, sum(transit), await v.pendingInbound()); } eq = real; if (pnl > 0n) gains += pnl; } }
        else if (x < .76 && eq > 0n) { const le = await v.lighterEquity(), a = (eq < le ? eq : le) * ri(1n, 1001n) / 1000n; if (a > 0n && await go('expect', K.expectFromLighter(a))) { if (R() < .3) ops['withdrawal silently failed'] = (ops['withdrawal silently failed'] || 0) + 1; else { eq -= a; transit.push(a); } } }
        else if (x < .86 && transit.length) { await L.push(v, transit.shift()); await go('settle', v.connect(eve).settleInbound()); }
        else if (x < .89) { const d = ri(1n, 1_000_000_000n); await usdg.connect(eve).transfer(v, d); donated += d; await go('donate and settle', v.connect(eve).settleInbound()); }
        else if (open.length) { const ids = open.map((o) => o[0]), before = await Promise.all(users.map((w) => usdg.balanceOf(w))); if (await go('pay queue', K.fulfillRedeems(ids))) { const after = await Promise.all(users.map((w) => usdg.balanceOf(w))); out += sum(after) - sum(before); const st = await Promise.all(ids.map((id) => v.requests(id))); open = open.filter((_, k) => st[k].state === 0n); } }
        const [idle, ta, bal, qs, held] = await Promise.all([v.idle(), v.totalAssets(), usdg.balanceOf(v), v.queuedShares(), v.balanceOf(v)]);
        expect(idle, 'idle is backed').to.be.lte(bal); expect(qs, 'the queue holds its shares').to.equal(held); expect(out, 'nobody takes out more than went in plus gains').to.be.lte(put + gains + donated);
        expect(ta, 'recorded value never exceeds what exists').to.be.lte(bal + eq + sum(transit));
        if (userOp) expect(await v.convertToAssets(10n ** 24n), 'no user action lowers the price for others').to.be.gte(price0 - 1n);
      }
      // everyone can leave once the money is home, with nobody's help after three days
      while (transit.length) await L.push(v, transit.shift()); await v.settleInbound(); await G.overrideNav(eq, 0, await v.pendingInbound()); if (eq > 0n) { await K.expectFromLighter(eq); await L.push(v, eq); await v.settleInbound(); eq = 0n; } await time.increase(90_000);
      for (const w of users) { const b = await v.balanceOf(w); if (b > 0n) { await v.connect(w).requestRedeem(b, w); open.push([await v.requestCount() - 1n, w]); } }
      await time.increase(260_000); for (const [id] of open) await v.connect(eve).fulfillRedeems([id]); expect(await v.totalSupply(), 'nobody is left behind').to.equal(0n);
    }
    console.log('      ', JSON.stringify(ops));
  });
});

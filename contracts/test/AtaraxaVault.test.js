const { expect } = require('chai');
const { ethers } = require('hardhat');
const { time } = require('@nomicfoundation/hardhat-network-helpers');
const U = (x) => ethers.parseUnits(String(x), 6), DAY = 86_400; // USDG has 6 decimals

describe('AtaraxaVault', () => {
  let usdg, lighter, vault, V, admin, keeper, guardian, alice, bob, eve;
  beforeEach(async () => {
    [admin, keeper, guardian, alice, bob, eve] = await ethers.getSigners();
    usdg = await (await ethers.getContractFactory('MockUSDG')).deploy();
    lighter = await (await ethers.getContractFactory('MockLighter')).deploy(usdg);
    vault = await (await ethers.getContractFactory('AtaraxaVault')).deploy(usdg, 'NVDA', admin, keeper, guardian, lighter, U(1_000_000), U(10));
    V = await vault.getAddress();
    for (const w of [alice, bob, eve]) { await usdg.mint(w, U(100_000)); await usdg.connect(w).approve(V, ethers.MaxUint256); }
    await vault.setAllowed([alice, bob], true);
    await usdg.mint(lighter, U(1_000_000)); // Lighter's float, so the mock can pay out gains
  });
  const K = () => vault.connect(keeper), G = () => vault.connect(guardian);
  const dep = (who, amt) => vault.connect(who).deposit(U(amt), 0);
  const gap = () => time.increase(301), hold = () => time.increase(DAY + 1);
  const report = async (eq, inbound = 0) => K().reportNav(U(eq), U(inbound), await vault.pendingInbound());
  const override = async (eq, inbound = 0) => G().overrideNav(U(eq), U(inbound), await vault.pendingInbound());
  const ask = async (who, sh) => { await vault.connect(who).requestRedeem(sh ?? (await vault.balanceOf(who)), who); return (await vault.requestCount()) - 1n; };
  const paid = async (who, f) => { const b = await usdg.balanceOf(who); await f(); return (await usdg.balanceOf(who)) - b; };
  const err = (p, e) => expect(p).to.be.revertedWithCustomError(vault, e);
  const worth = async (who) => vault.convertToAssets(await vault.balanceOf(who));

  it('names the share token and uses 12 decimals (6 + virtual offset)', async () => { expect(await vault.symbol()).to.equal('axNVDA'); expect(await vault.decimals()).to.equal(12); });

  describe('deposits', () => {
    it('mints shares to the caller and books the USDG as idle', async () => { await dep(alice, 1000); expect(await vault.idle()).to.equal(U(1000)); expect(await vault.totalAssets()).to.equal(U(1000)); expect(await worth(alice)).to.be.closeTo(U(1000), 1); });
    it('rejects wallets not on the allowlist', async () => { await err(dep(eve, 100), 'NotAllowed'); });
    it('enforces the cap and the minimum', async () => { await err(dep(alice, 5), 'TooSmall'); await vault.setParams(U(500), U(10), 7200, 300); await err(dep(alice, 501), 'CapExceeded'); await dep(alice, 500); });
    it('stops when paused, and only the admin can unpause', async () => { await G().pause(true, false); await err(dep(alice, 100), 'PausedErr'); await expect(G().unpause(true, false)).to.be.reverted; await vault.unpause(true, false); await dep(alice, 100); });
    it('ignores USDG sent straight to the contract (no share-price inflation)', async () => {
      await dep(alice, 10); await usdg.connect(eve).transfer(V, U(50_000)); expect(await vault.totalAssets()).to.equal(U(10)); await dep(bob, 1000); expect(await worth(bob)).to.be.closeTo(U(1000), 1);
    });
    it('honours the minimum shares a depositor signed for', async () => { await dep(alice, 1000); const q = await vault.convertToShares(U(500)); await err(vault.connect(bob).deposit(U(500), q + 1n), 'Slippage'); await vault.connect(bob).deposit(U(500), q); expect(await vault.balanceOf(bob)).to.equal(q); });
  });

  describe('reports', () => {
    beforeEach(async () => { await dep(alice, 10_000); });
    it('pushes idle USDG into the vault-owned Lighter account, keeper only', async () => {
      await expect(vault.connect(eve).pushToLighter(1)).to.be.reverted; await K().pushToLighter(U(9000)); expect(await lighter.credited(V)).to.equal(U(9000)); expect(await vault.lighterEquity()).to.equal(U(9000)); expect(await vault.totalAssets()).to.equal(U(10_000));
    });
    it('moves at most 3% per report, five minutes apart', async () => { await K().pushToLighter(U(9000)); await gap(); await report(9300); expect(await vault.totalAssets()).to.equal(U(10_300)); await err(report(9301), 'TooSoon'); });
    it('an out-of-bounds report freezes everything until a guardian overrides', async () => {
      await K().pushToLighter(U(9000)); await gap(); await expect(report(8600)).to.emit(vault, 'NavRefused'); expect(await vault.lighterEquity()).to.equal(U(9000)); expect(await vault.navFresh()).to.equal(false);
      await err(dep(bob, 100), 'StaleNav'); await hold(); const id = await ask(alice); await err(K().fulfillRedeems([id]), 'StaleNav');
      await override(8600); expect(await vault.navFresh()).to.equal(true); await dep(bob, 100);
    });
    it('cannot be walked: 10% a day in many small steps is refused', async () => {
      await K().pushToLighter(U(9000)); let eq = 9000, n = 0; for (; n < 30; n++) { await gap(); eq = Math.floor(eq * 1.02); await report(eq); if (await vault.navRefused()) break; } expect(n).to.be.lt(7); expect(await vault.totalAssets()).to.be.lte(U(11_000));
    });
    it('goes stale after maxNavAge and stops deposits and payouts', async () => { await K().pushToLighter(U(9000)); await gap(); await report(9000); await time.increase(7201); await err(dep(bob, 100), 'StaleNav'); });
    it('prices a later deposit at the reported value', async () => { await K().pushToLighter(U(9000)); await gap(); await report(9200); await dep(bob, 1020); expect(await worth(bob)).to.be.closeTo(U(1020), 1); expect(await worth(alice)).to.be.closeTo(U(10_200), 1); });
    it('a withdrawal that never executes is not counted twice', async () => {
      await dep(bob, 10_000); await K().pushToLighter(U(8000)); await gap(); await report(8000); await G().l1Withdraw(3, 0, 580_000_000n); expect(await vault.totalAssets()).to.equal(U(20_000));
      await gap(); await report(8000, 0); // the truth: Lighter still has all of it, nothing is on its way
      expect(await vault.totalAssets()).to.equal(U(20_000)); expect(await vault.pendingInbound()).to.equal(0);
    });
    it('a guardian override states both buckets, so a stuck emergency withdrawal cannot double', async () => { await K().pushToLighter(U(8000)); await override(8000); await G().l1Withdraw(3, 0, 6_000_000_000n); await gap(); await override(8000, 0); expect(await vault.totalAssets()).to.equal(U(10_000)); });
    it('rejects a report made against an older view of the money in transit', async () => { await K().pushToLighter(U(9000)); await gap(); await K().expectFromLighter(U(100)); await err(K().reportNav(U(9000), 0, 0), 'InboundChanged'); });
    it('one unit from a stranger cannot block cancelExpected', async () => { await K().pushToLighter(U(9000)); await K().expectFromLighter(U(1000)); await usdg.connect(eve).transfer(V, 1); await vault.connect(eve).settleInbound(); await K().cancelExpected(U(1000)); expect(await vault.pendingInbound()).to.equal(0); expect(await vault.totalAssets()).to.equal(U(10_000)); });
  });

  describe('withdrawals', () => {
    beforeEach(async () => { await dep(alice, 10_000); await dep(bob, 10_000); await K().pushToLighter(U(18_000)); await gap(); await report(18_000); await hold(); });
    it('runs the full path: request, withdraw on Lighter, settle, pay at the current price', async () => {
      const id = await ask(alice); await report(18_400); await K().expectFromLighter(U(9000)); expect(await vault.totalAssets()).to.equal(U(20_400)); await lighter.push(V, U(9000)); expect(await vault.totalAssets()).to.equal(U(20_400));
      await vault.settleInbound(); expect(await vault.idle()).to.equal(U(11_000)); expect(await paid(alice, () => K().fulfillRedeems([id]))).to.be.closeTo(U(10_200), U(0.01)); expect(await vault.totalAssets()).to.be.closeTo(U(10_200), U(0.01));
    });
    it('can claim a withdrawal Lighter left pending', async () => { await K().expectFromLighter(U(2000)); await lighter.leavePending(V, U(2000)); await vault.connect(eve).claimFromLighter(); expect(await vault.pendingInbound()).to.equal(0); expect(await vault.idle()).to.equal(U(4000)); });
    it('passes losses through to the leaver', async () => { const id = await ask(bob); await report(17_500); await K().expectFromLighter(U(8000)); await lighter.push(V, U(8000)); await vault.settleInbound(); expect(await paid(bob, () => K().fulfillRedeems([id]))).to.be.closeTo(U(9750), U(0.01)); });
    it('never pushes USDG owed to the queue', async () => { await K().expectFromLighter(U(10_000)); await lighter.push(V, U(10_000)); await vault.settleInbound(); await ask(alice); await err(K().pushToLighter(U(5000)), 'NotEnoughIdle'); });
    it('holds new shares for a day, then lets them go', async () => { await report(18_000); await dep(alice, 100); await err(ask(alice), 'TooSoon'); await err(vault.connect(alice).transfer(bob, 1), 'TooSoon'); await hold(); await ask(alice); });
    it('skips what it cannot pay instead of blocking the rest', async () => {
      const a = await ask(alice), b = await ask(bob, (await vault.balanceOf(bob)) / 20n); await report(18_000);
      await expect(K().fulfillRedeems([a, b])).to.emit(vault, 'RedeemSkipped').withArgs(a).and.to.emit(vault, 'RedeemPaid'); expect((await vault.requests(a)).state).to.equal(0); expect((await vault.requests(b)).state).to.equal(1);
      await vault.connect(alice).cancelRedeem(a); expect(await worth(alice)).to.be.closeTo(U(10_000), 2); await err(vault.connect(bob).cancelRedeem(a), 'BadRequest');
    });
    it('a frozen receiver does not hold up the queue', async () => { await K().expectFromLighter(U(18_000)); await lighter.push(V, U(18_000)); await vault.settleInbound(); const a = await ask(alice), b = await ask(bob); await usdg.freeze(alice, true); await K().fulfillRedeems([a, b]); expect((await vault.requests(b)).state).to.equal(1); await usdg.freeze(alice, false); await K().fulfillRedeems([a]); expect(await vault.totalSupply()).to.equal(0); });
    it('refuses dust, the zero address and the vault itself', async () => { await err(vault.connect(alice).requestRedeem(1n, alice), 'TooSmall'); await err(vault.connect(alice).requestRedeem(await vault.balanceOf(alice), ethers.ZeroAddress), 'BadRequest'); await err(vault.connect(alice).requestRedeem(await vault.balanceOf(alice), V), 'BadRequest'); await err(vault.connect(alice).transfer(V, 1), 'NotAllowed'); });
    it('lets anyone pay an old request, so a missing keeper cannot trap money that is home', async () => {
      const id = await ask(alice); await G().l1Withdraw(3, 0, 18_000_000_000n); await lighter.push(V, U(18_000)); await vault.connect(eve).settleInbound(); await err(vault.connect(eve).fulfillRedeems([id]), 'NotAllowed'); await time.increase(3 * DAY);
      expect(await paid(alice, () => vault.connect(eve).fulfillRedeems([id]))).to.be.closeTo(U(10_000), 2);
    });
    it('emergency: a guardian brings USDG home and the multisig pays with no keeper', async () => {
      const id = await ask(alice); await G().l1Withdraw(3, 0, 10_000_000_000n); expect(await lighter.lastCaller()).to.equal(V); expect(await vault.pendingInbound()).to.equal(U(10_000)); expect(await vault.totalAssets()).to.equal(U(20_000));
      await lighter.push(V, U(10_000)); await vault.connect(eve).settleInbound(); await override(8000); expect(await paid(alice, () => vault.connect(admin).fulfillRedeems([id]))).to.be.closeTo(U(10_000), 2);
    });
    it('never expects more than the reported equity when the guardian over-asks', async () => { await G().l1Withdraw(3, 0, 99_000_000_000n); expect(await vault.lighterEquity()).to.equal(0); expect(await vault.pendingInbound()).to.equal(U(18_000)); await expect(vault.connect(eve).l1Withdraw(3, 0, 1)).to.be.reverted; await err(vault.connect(eve).expectFromLighter(1), 'NotAllowed'); });
    it('emergency with stock tokens: everything freezes until the proceeds are booked', async () => {
      await report(18_000); await G().l1Withdraw(9, 1, 1n); expect(await vault.navFresh()).to.equal(false); await err(dep(bob, 100), 'PausedErr'); const id = await ask(alice); await err(K().fulfillRedeems([id]), 'StaleNav');
      await usdg.connect(eve).transfer(V, U(14_000)); await G().bookSurplus(); await override(4000); expect(await vault.totalAssets()).to.equal(U(20_000)); expect(await paid(alice, () => K().fulfillRedeems([id]))).to.be.closeTo(U(10_000), 2); await err(dep(bob, 100), 'PausedErr'); await vault.unpause(true, false); await dep(bob, 100);
    });
    it('lets someone taken off the allowlist leave, to their own address only', async () => {
      await vault.setAllowed([alice], false); const sh = await vault.balanceOf(alice); await err(vault.connect(alice).requestRedeem(sh, eve), 'NotAllowed'); await vault.connect(alice).requestRedeem(sh / 4n, alice); await vault.connect(alice).cancelRedeem(0);
      await override(18_000); const id = await ask(alice, sh / 10n); expect(await paid(alice, () => K().fulfillRedeems([id]))).to.be.closeTo(U(1000), 1);
    });
    it('does not pay a third-party receiver who was taken off the allowlist after the request', async () => { await vault.connect(alice).requestRedeem((await vault.balanceOf(alice)) / 10n, bob); await vault.setAllowed([bob], false); await report(18_000); await expect(K().fulfillRedeems([0])).to.emit(vault, 'RedeemSkipped'); });
  });

  describe('admin controls', () => {
    it('registers the keeper API key from the vault, as the Lighter account owner', async () => {
      await err(vault.registerApiKey(4, '0x1234'), 'AccountNotSet'); await dep(alice, 1000); await K().pushToLighter(U(1000)); expect(await vault.lighterAccountIndex()).to.equal(4242); await vault.registerApiKey(4, '0x' + 'ab'.repeat(40));
      expect(await lighter.lastCaller()).to.equal(V); expect(await lighter.lastAccount()).to.equal(4242); await expect(K().registerApiKey(5, '0x12')).to.be.reverted;
    });
    it('cannot sweep USDG or shares, only other tokens', async () => { await err(vault.sweep(usdg, admin, 1), 'NotAllowed'); await err(vault.sweep(vault, admin, 1), 'NotAllowed'); const o = await (await ethers.getContractFactory('MockUSDG')).deploy(); await o.mint(V, 5); await vault.sweep(o, admin, 5); expect(await o.balanceOf(admin)).to.equal(5); });
    it('keeps parameter bounds: a report can never be allowed more than 5%', async () => { await expect(vault.setParams(1, 1, 60, 300)).to.be.revertedWith('bounds'); await expect(vault.setParams(1, 1, 3600, 501)).to.be.revertedWith('bounds'); await expect(K().setParams(1, 1, 3600, 300)).to.be.reverted; });
    it('is tied to one Lighter contract and refuses a token it does not list', async () => {
      expect(await vault.lighter()).to.equal(await lighter.getAddress()); expect(await vault.usdgAssetIndex()).to.equal(3); expect(vault.interface.getFunction('setLighter')).to.equal(null); const fake = await (await ethers.getContractFactory('MockUSDG')).deploy(), F = await ethers.getContractFactory('AtaraxaVault');
      await expect(F.deploy(fake, 'NVDA', admin, keeper, guardian, lighter, U(1), U(1))).to.be.revertedWithCustomError(F, 'BadAsset');
    });
    it('keeps shares inside the allowlist while it is on', async () => { await dep(alice, 1000); await hold(); await err(vault.connect(alice).transfer(eve, 1), 'NotAllowed'); await vault.connect(alice).transfer(bob, 1); await vault.setAllowlistEnabled(false); await vault.connect(alice).transfer(eve, 1); });
  });

  it('returns everything one wallet needs in one call', async () => {
    await dep(alice, 1000); await hold(); await ask(alice, (await vault.balanceOf(alice)) / 4n); const s = await vault.status(alice);
    expect(s.totalAssets).to.equal(U(1000)); expect(s.userCash).to.equal(U(99_000)); expect(s.userAllowed).to.equal(true); expect(s.userAssets).to.be.closeTo(U(750), 1); expect(s.queuedAssets).to.be.closeTo(U(250), 1); expect(s.navFresh).to.equal(true); expect(s.userUnlockAt).to.be.gt(0);
    expect((await vault.status(eve)).userAllowed).to.equal(false); expect((await vault.requestIdsOf(alice)).map(Number)).to.deep.equal([0]);
  });
});

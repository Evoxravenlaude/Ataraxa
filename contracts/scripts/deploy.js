// Deploys one AtaraxaVault. Every address comes from the environment, so nothing secret or chain-specific is in git.
//
//   STOCK=NVDA USDG=0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168 LIGHTER=0x94bAB9693Ba2f6358507eFfcbd372b0660AFfF9d \
//   ADMIN=0xTeamSafe KEEPER=0xKeeper GUARDIAN=0xGuardian CAP_USDG=25000 MIN_USDG=100 \
//   npx hardhat run scripts/deploy.js --network robinhoodTestnet
//
// Those two addresses are Robinhood Chain mainnet, checked on 23 Dec 2026. Testnet has its own.
// LOCAL=1 deploys test mocks instead (for the end-to-end tests on a local node).
// OUT=deploy.json saves the result; `node scripts/site_config.js deploy.json` then switches the vault on in the app.
const { ethers, network } = require('hardhat');
async function main() {
  const env = (k, d) => { const v = process.env[k] ?? d; if (v === undefined) throw new Error('missing ' + k); return v; };
  const [deployer] = await ethers.getSigners();
  const chainId = Number((await ethers.provider.getNetwork()).chainId);
  if (chainId === 4663 && process.env.ALLOW_MAINNET !== 'yes') throw new Error('Robinhood Chain mainnet: set ALLOW_MAINNET=yes once the audit and legal review are done.');
  let usdg = process.env.USDG, lighter = process.env.LIGHTER;
  if (process.env.LOCAL === '1') {
    const u = await (await ethers.getContractFactory('MockUSDG')).deploy(); await u.waitForDeployment(); usdg = await u.getAddress();
    const l = await (await ethers.getContractFactory('MockLighter')).deploy(usdg); await l.waitForDeployment(); lighter = await l.getAddress();
  }
  const admin = env('ADMIN', process.env.LOCAL === '1' ? deployer.address : undefined);
  if (chainId === 4663 && admin.toLowerCase() === deployer.address.toLowerCase()) throw new Error('On mainnet ADMIN must be the team multisig, not the deployer.');
  const V = await ethers.getContractFactory('AtaraxaVault');
  const vault = await V.deploy(usdg, env('STOCK', 'NVDA'), admin, env('KEEPER'), env('GUARDIAN', admin), lighter,
    ethers.parseUnits(env('CAP_USDG', '25000'), 6), ethers.parseUnits(env('MIN_USDG', '100'), 6));
  await vault.waitForDeployment();
  const out = { network: network.name, chainId, vault: await vault.getAddress(), usdg, lighter, stock: env('STOCK', 'NVDA'), block: await ethers.provider.getBlockNumber(), admin, keeper: env('KEEPER'), deployer: deployer.address };
  console.log(JSON.stringify(out, null, 2));
  if (process.env.OUT) require('fs').writeFileSync(process.env.OUT, JSON.stringify(out, null, 2));
}
main().catch((e) => { console.error(e.message || e); process.exit(1); });

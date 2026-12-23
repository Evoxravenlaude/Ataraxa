require('@nomicfoundation/hardhat-toolbox');
const { subtask } = require('hardhat/config');
const { TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD } = require('hardhat/builtin-tasks/task-names');
// Use the solc-js compiler from node_modules instead of downloading one.
subtask(TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD, async (args, hre, runSuper) => {
  if (args.solcVersion === '0.8.28') {
    return { compilerPath: require.resolve('solc/soljson.js'), isSolcJs: true, version: args.solcVersion, longVersion: require('solc').version() };
  }
  return runSuper();
});
const pk = process.env.DEPLOYER_KEY ? [process.env.DEPLOYER_KEY] : []; // set in your shell, never commit it
module.exports = {
  solidity: { version: '0.8.28', settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: 'cancun' } },
  networks: {
    // Robinhood Chain (chain id 4663). Set RH_RPC to an RPC URL you trust; testnet values go in RH_TESTNET_RPC / RH_TESTNET_CHAIN_ID.
    robinhood: { url: process.env.RH_RPC || 'http://127.0.0.1:8545', chainId: 4663, accounts: pk },
    robinhoodTestnet: { url: process.env.RH_TESTNET_RPC || 'http://127.0.0.1:8545', chainId: Number(process.env.RH_TESTNET_CHAIN_ID || 0) || undefined, accounts: pk },
  },
};

// Public settings only: no keys, no secrets. A vault stays switched off in the app until its address is here.
// Fill it with: node contracts/scripts/site_config.js deploy.json
// markets_x is the X account linked from the footer. Leave it empty to hide the link.
window.SI_CONFIG = {
  "chain": {
    "id": 4663,
    "name": "Robinhood Chain",
    "rpc": "https://rpc.mainnet.chain.robinhood.com",
    "explorer": "https://robinhoodchain.blockscout.com"
  },
  "usdg": "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168",
  "vaults": {
    "NVDA": null,
    "TSLA": null,
    "AAPL": null,
    "MSFT": null,
    "META": null,
    "AMZN": null
  },
  "markets_x": "https://x.com/Ataraxa_Market"
};

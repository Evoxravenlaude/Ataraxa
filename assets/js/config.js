// Public settings only: no keys, no secrets. A vault stays switched off in the app until its address is here.
// Fill it with: node contracts/scripts/site_config.js deploy.json
// markets_x is the X link for this product's account. It stays hidden on the site while it is empty.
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
  "labs_x": "https://x.com/Ataraxa_Labs",
  "markets_x": "https://x.com/Ataraxa_Market"
};

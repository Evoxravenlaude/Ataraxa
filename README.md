# siesta

Static multi-page site: `index.html`, `vaults.html`, `vault.html#<ticker>`, `how.html`.

Deploy on Vercel as-is (framework preset: Other, no build step). `api/market.js` is a serverless function that proxies the public stock token price feed; on the hosted site prices refresh every 15 seconds. Without it, the pages fall back to the price snapshot in `assets/js/common.js`.

Funding, APRs, deposits and funding history are demo numbers (`assets/js/common.js`, `VAULTS` and `funding()`).
Artwork lives in `assets/art/`; swap any file for a new painting with the same name and proportions.

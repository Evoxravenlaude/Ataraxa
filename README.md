# Ataraxa

Funding-rate vaults for stock tokens. Hold the token, short its perp, keep the hourly funding. Live at ataraxa.xyz.

## The site

Static pages, no build step. Vercel serves the top of this repo as it is.

| File | What it does |
|---|---|
| `index.html` | Landing: the hero painting with depth, the story, the painted hour, the vaults, the funding board, the night-lake footer |
| `app.html` | The app. Routes: `#vaults`, `#compare`, `#portfolio`, `#activity`, `#nvda` to `#amzn` |
| `how.html` | The docs |
| `api/market.js` | Stock token prices from Robinhood's public feed |
| `api/funding.js` | 30 days of settled hourly funding from Lighter on Robinhood Chain |
| `assets/js/config.js` | Public settings: vault addresses, network, X links |

**Numbers.** Nothing on the site is invented. Funding comes from `/api/funding`, then straight from Lighter's public API, then a dated snapshot of real numbers (`assets/js/snapshot.js`). The label on each page says which.

**Practice mode.** Practice money, kept in the browser. Every toll is the real hour that settled on Lighter, under the vault's own rules.

**On-chain mode.** Off for every stock until `assets/js/config.js` has its vault address. `node contracts/scripts/site_config.js deploy.json` fills it in after a deployment.

**X link.** `markets_x` in `assets/js/config.js` is the account behind the X logo in the footer. Empty hides it.

## The rest

`contracts/`, `keeper/`, `funding-log/`, `tests/` and the gates between here and real money are in [GO_LIVE.md](GO_LIVE.md).

## Preview and test

```bash
node tests/site/serve.js live 8391
node tests/site/funding.test.js
node tests/site/ledger.test.js
python tests/devices.py 8391 layout.json layout       # 22 screen sizes: overlaps, cut-off text, small tap targets
python tests/devices.py 8391 flows.json interact      # the main flows on phones, tablets and desktops
python tests/e2e.py
```

Artwork is painted in code. Company logos come from the open nvstly/icons ticker set, identify each stock, and belong to their owners. Fonts: Geist, Geist Mono, Faculty Glyphic (SIL OFL). Ataraxa is independent and not affiliated with Robinhood Markets, Inc.

# Ataraxa

Funding-rate vaults for stock tokens, as a static site:

- `index.html` – landing: painted hero (liquid melt on scroll), the story in six chapters over a painted stage, vault strips, live board.
- `app.html` – the demo app: demo wallet (25,000 demo USDC, kept in the browser), vaults, vault detail, deposit and withdraw flow, portfolio, activity. Routes: `#vaults`, `#portfolio`, `#activity`, `#nvda` … `#amzn`.
- `how.html` – the docs.

Deploy on Vercel as-is (framework preset: Other, no build step). `api/market.js` proxies the public stock token price feed, so prices are live on the hosted site; without it the pages use the snapshot in `assets/js/common.js`.

Funding, APRs, deposits and the demo wallet are demo numbers. Artwork in `assets/art/` is painted in code (palette-knife style). Company logos in `assets/logos/` come from the open nvstly/icons ticker set and identify each stock. Fonts: Geist, Geist Mono, Faculty Glyphic (SIL OFL).

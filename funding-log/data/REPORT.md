# Funding on Lighter (Robinhood Chain): what a vault would have earned

Updated 2026-12-27 19:36 UTC by `log_funding.js`. Settled hourly funding for each stock's perp. Positive means longs paid shorts, which is what an Ataraxa vault collects.

**Vault estimate** = funding APR × 0.8 (the short covers 80% of a deposit) − 1.1% a year for spreads, fees and rebalancing. Simple annualised averages, no compounding. Past funding does not promise future funding.

| Stock | Hours logged | Since | Funding APR, all | 30 days | 7 days | Weekend hours | Hours shorts paid | Worst 24h | **Vault est., 30 days** |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|
| NVDA | 850 | 2026-11-22 | 9.0% | 8.7% | 3.2% | 8.8% | 7.4% | -0.0290% | **5.9%** |
| TSLA | 850 | 2026-11-22 | 4.3% | 4.3% | 3.6% | 5.8% | 3.8% | -0.0061% | **2.3%** |
| AAPL | 850 | 2026-11-22 | 2.1% | 3.0% | 3.5% | 4.3% | 13.1% | -0.0251% | **1.3%** |
| MSFT | 850 | 2026-11-22 | 3.9% | 4.0% | 3.7% | 4.3% | 2.2% | -0.0002% | **2.1%** |
| META | 850 | 2026-11-22 | 3.8% | 3.7% | 3.2% | 4.4% | 3.3% | -0.0017% | **1.9%** |
| AMZN | 850 | 2026-11-22 | 4.6% | 4.6% | 3.5% | 4.8% | 2.5% | 0.0007% | **2.6%** |

**Reading it:** the vault is worth launching for a stock only if the 30-day estimate stays clearly above what USDG earns idle, through weekends and at least one earnings report. "Worst 24h" is the sum of 24 straight hourly rates, in percent of the short, at its lowest.

Columns: *Funding APR* is the mean hourly rate × 8,760 on the short alone. *Weekend hours* covers Friday 21:00 to Sunday 22:00 UTC, when the stock market is closed.

# Funding on Lighter (Robinhood Chain): what a vault would have earned

Updated 2026-12-29 00:57 UTC by `log_funding.js`. Settled hourly funding for each stock's perp. Positive means longs paid shorts, which is what an Ataraxa vault collects.

**Vault estimate** = funding APR × 0.8 (the short covers 80% of a deposit) − 1.1% a year for spreads, fees and rebalancing. Simple annualised averages, no compounding. Past funding does not promise future funding.

| Stock | Hours logged | Since | Funding APR, all | 30 days | 7 days | Weekend hours | Hours shorts paid | Worst 24h | **Vault est., 30 days** |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|
| NVDA | 879 | 2026-11-22 | 8.8% | 9.2% | 3.4% | 8.8% | 7.4% | -0.0290% | **6.2%** |
| TSLA | 879 | 2026-11-22 | 4.3% | 4.3% | 3.3% | 5.8% | 3.6% | -0.0061% | **2.4%** |
| AAPL | 879 | 2026-11-22 | 2.2% | 3.1% | 3.5% | 4.3% | 12.6% | -0.0251% | **1.3%** |
| MSFT | 879 | 2026-11-22 | 3.9% | 4.0% | 3.5% | 4.3% | 2.2% | -0.0002% | **2.1%** |
| META | 879 | 2026-11-22 | 3.7% | 3.8% | 2.9% | 4.4% | 3.3% | -0.0017% | **1.9%** |
| AMZN | 879 | 2026-11-22 | 4.5% | 4.6% | 3.4% | 4.7% | 2.5% | 0.0007% | **2.6%** |

**Reading it:** the vault is worth launching for a stock only if the 30-day estimate stays clearly above what USDG earns idle, through weekends and at least one earnings report. "Worst 24h" is the sum of 24 straight hourly rates, in percent of the short, at its lowest.

Columns: *Funding APR* is the mean hourly rate × 8,760 on the short alone. *Weekend hours* covers Friday 21:00 to Sunday 22:00 UTC, when the stock market is closed.

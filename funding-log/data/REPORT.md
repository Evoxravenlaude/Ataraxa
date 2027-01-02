# Funding on Lighter (Robinhood Chain): what a vault would have earned

Updated 2027-01-02 01:56 UTC by `log_funding.js`. Settled hourly funding for each stock's perp. Positive means longs paid shorts, which is what an Ataraxa vault collects.

**Vault estimate** = funding APR × 0.8 (the short covers 80% of a deposit) − 1.1% a year for spreads, fees and rebalancing. Simple annualised averages, no compounding. Past funding does not promise future funding.

| Stock | Hours logged | Since | Funding APR, all | 30 days | 7 days | Weekend hours | Hours shorts paid | Worst 24h | **Vault est., 30 days** |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|
| NVDA | 976 | 2026-11-22 | 8.3% | 8.8% | 4.0% | 7.1% | 7.2% | -0.0305% | **5.9%** |
| TSLA | 976 | 2026-11-22 | 4.0% | 3.9% | 2.6% | 4.7% | 3.7% | -0.0082% | **2.0%** |
| AAPL | 976 | 2026-11-22 | 2.2% | 3.5% | 3.0% | 3.9% | 11.6% | -0.0251% | **1.7%** |
| MSFT | 976 | 2026-11-22 | 3.7% | 3.8% | 2.5% | 3.6% | 2.4% | -0.0102% | **1.9%** |
| META | 976 | 2026-11-22 | 3.5% | 3.3% | 2.0% | 3.4% | 3.4% | -0.0167% | **1.6%** |
| AMZN | 976 | 2026-11-22 | 4.2% | 4.3% | 2.4% | 4.1% | 2.7% | -0.0095% | **2.3%** |

**Reading it:** the vault is worth launching for a stock only if the 30-day estimate stays clearly above what USDG earns idle, through weekends and at least one earnings report. "Worst 24h" is the sum of 24 straight hourly rates, in percent of the short, at its lowest.

Columns: *Funding APR* is the mean hourly rate × 8,760 on the short alone. *Weekend hours* covers Friday 21:00 to Sunday 22:00 UTC, when the stock market is closed.

# Funding on Lighter (Robinhood Chain): what a vault would have earned

Updated 2027-01-02 08:59 UTC by `log_funding.js`. Settled hourly funding for each stock's perp. Positive means longs paid shorts, which is what an Ataraxa vault collects.

**Vault estimate** = funding APR × 0.8 (the short covers 80% of a deposit) − 1.1% a year for spreads, fees and rebalancing. Simple annualised averages, no compounding. Past funding does not promise future funding.

| Stock | Hours logged | Since | Funding APR, all | 30 days | 7 days | Weekend hours | Hours shorts paid | Worst 24h | **Vault est., 30 days** |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|
| NVDA | 983 | 2026-11-22 | 8.0% | 8.4% | 2.8% | 6.1% | 7.6% | -0.0666% | **5.7%** |
| TSLA | 983 | 2026-11-22 | 3.9% | 3.7% | 1.9% | 4.3% | 4.1% | -0.0328% | **1.9%** |
| AAPL | 983 | 2026-11-22 | 2.2% | 3.5% | 2.8% | 3.8% | 11.7% | -0.0251% | **1.7%** |
| MSFT | 983 | 2026-11-22 | 3.6% | 3.6% | 2.0% | 3.3% | 2.7% | -0.0201% | **1.8%** |
| META | 983 | 2026-11-22 | 3.2% | 3.0% | 0.6% | 2.5% | 3.8% | -0.0452% | **1.3%** |
| AMZN | 983 | 2026-11-22 | 4.1% | 4.2% | 1.8% | 3.7% | 3.1% | -0.0204% | **2.2%** |

**Reading it:** the vault is worth launching for a stock only if the 30-day estimate stays clearly above what USDG earns idle, through weekends and at least one earnings report. "Worst 24h" is the sum of 24 straight hourly rates, in percent of the short, at its lowest.

Columns: *Funding APR* is the mean hourly rate × 8,760 on the short alone. *Weekend hours* covers Friday 21:00 to Sunday 22:00 UTC, when the stock market is closed.

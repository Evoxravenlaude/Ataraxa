# Funding on Lighter (Robinhood Chain): what a vault would have earned

Updated 2027-01-02 16:09 UTC by `log_funding.js`. Settled hourly funding for each stock's perp. Positive means longs paid shorts, which is what an Ataraxa vault collects.

**Vault estimate** = funding APR × 0.8 (the short covers 80% of a deposit) − 1.1% a year for spreads, fees and rebalancing. Simple annualised averages, no compounding. Past funding does not promise future funding.

| Stock | Hours logged | Since | Funding APR, all | 30 days | 7 days | Weekend hours | Hours shorts paid | Worst 24h | **Vault est., 30 days** |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|
| NVDA | 991 | 2026-11-22 | 7.9% | 8.3% | 2.0% | 5.6% | 7.8% | -0.0774% | **5.5%** |
| TSLA | 991 | 2026-11-22 | 3.9% | 3.7% | 2.0% | 4.3% | 4.1% | -0.0328% | **1.9%** |
| AAPL | 991 | 2026-11-22 | 2.2% | 3.5% | 2.8% | 3.8% | 11.6% | -0.0251% | **1.7%** |
| MSFT | 991 | 2026-11-22 | 3.5% | 3.6% | 1.6% | 3.1% | 3.0% | -0.0266% | **1.8%** |
| META | 991 | 2026-11-22 | 3.2% | 3.0% | 0.4% | 2.5% | 3.9% | -0.0482% | **1.3%** |
| AMZN | 991 | 2026-11-22 | 4.1% | 4.1% | 1.5% | 3.6% | 3.2% | -0.0252% | **2.2%** |

**Reading it:** the vault is worth launching for a stock only if the 30-day estimate stays clearly above what USDG earns idle, through weekends and at least one earnings report. "Worst 24h" is the sum of 24 straight hourly rates, in percent of the short, at its lowest.

Columns: *Funding APR* is the mean hourly rate × 8,760 on the short alone. *Weekend hours* covers Friday 21:00 to Sunday 22:00 UTC, when the stock market is closed.

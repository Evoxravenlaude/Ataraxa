# Ataraxa: moving to live trades

This package takes Ataraxa from practice money to something that can trade real money on Lighter (Robinhood Chain).
**It does not make Ataraxa live by itself.** Each gate below has to pass, in order, and the team signs off on each one.

## What is in this package

The site sits at the top of the repo, exactly where the current repo has it, so Vercel needs no setting changed. `.vercelignore` keeps everything else off the web.

| Where | What it is | State |
|---|---|---|
| `index.html`, `app.html`, `how.html`, `assets/`, `api/` | The site and the app. Prices and hourly funding are live. The app runs on practice money that collects real tolls, and has an on-chain mode that switches on per stock when a vault address is added. | Ready to deploy |
| `funding-log/` + `.github/workflows/funding-log.yml` | Logs every settled hourly funding rate and rewrites `funding-log/data/REPORT.md`. Starts with 750 real hours per stock (31 days) already in it. | Ready, runs hourly on GitHub |
| `contracts/` | `AtaraxaVault.sol`: one vault per stock. USDG in, shares out, allowlist, cap, pause, redemption queue, bounded value reports, freeze, escape hatch. 38 tests, one of them random walks of thousands of steps. | Ready for testnet, **not audited** |
| `keeper/` | Python service that runs a vault. 17 strategy tests and an end-to-end run against the real contract. Dry run by default. | Ready for testnet |
| `tests/` | Browser tests for every page and flow, including deposits from a wallet into the real contract on a local chain. | 169 checks pass: `python tests/e2e.py` |

## Checked against the live system on 23 December 2026

Read-only checks, from a normal browser, on public endpoints:

- Lighter on Robinhood Chain lists an active perp and a spot market for all six stocks, with no trading fees today. Hourly funding history came back complete. Lighter hands out 750 hours per request, so the site asks for two pages.
- `0x94bAB9693Ba2f6358507eFfcbd372b0660AFfF9d` is a verified proxy to ZkLighter. **Every function the vault calls is on this one contract, with matching signatures.** There is no separate messaging contract, so the old `MESSAGING` setting is gone.
- USDG is asset index 3, 6 decimals, at `0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168`. The vault now reads the index from Lighter when it is deployed and refuses a token Lighter does not list. Fake USDG tokens exist on the chain.
- The six stock tokens count as margin at half their value.
- The public RPC, `https://rpc.mainnet.chain.robinhood.com`, answers browsers and reports chain id 4663. It is rate limited: use a paid RPC for the keeper.

Not checked yet, and only a testnet run can: that a contract can own a Lighter account in practice, how long secure withdrawals take, and the withdrawal amount units.

## What the first 30 days say

From `funding-log/data/REPORT.md`, real settled hours to 23 December:

| Stock | 30-day funding | 7-day | Vault estimate after costs, 30-day |
|---|---:|---:|---:|
| NVDA | 9.1% | 5.0% | **6.2%** |
| AMZN | 4.5% | 3.5% | 2.5% |
| TSLA | 4.2% | 3.7% | 2.3% |
| MSFT | 4.0% | 3.6% | 2.1% |
| META | 3.8% | 3.7% | 1.9% |
| AAPL | 1.9% | 4.2% | 0.4% |

Lighter's quiet-market rate is 0.0004% an hour, about 3.5% a year. After hedging 80% and costs, that leaves about 1.7%. **Only NVDA clearly beat it, and over the last 7 days NVDA's estimate was 2.9%.** A month is a short record. This is the number to watch before anything else.

## How the live vault works

1. A depositor sends USDG to the vault contract on Robinhood Chain and gets shares.
2. The keeper moves the USDG into **the vault's own Lighter account** (the vault contract is the account owner).
3. On Lighter, the keeper buys the stock token (spot) with about 80% and shorts the same number of shares on the perp. The stock token counts as margin for the short, and the rest stays as USDG buffer.
4. Every hour the perp settles funding. When longs pay shorts, the vault collects.
5. The keeper reports the account's equity to the contract, which prices shares. A report can move the share price by 3%, and a day of reports by 10%. They come at least 5 minutes apart and go stale after 2 hours. Anything outside those limits, or stale, **freezes** the vault: no deposits, no payouts, until a guardian checks the number by hand and calls `overrideNav`.
6. New shares stay put for one day after a deposit, so nobody can visit for a single good report.
7. To leave, a holder requests a redemption. The keeper unwinds enough, sends a secure withdrawal (which on Lighter can only go back to the account owner, the vault), and pays the queue. If a request has waited 3 days, anyone can pay it from USDG already in the vault, as long as the value report is current and withdrawals are not paused. If the keeper is gone for good, a guardian has to call `overrideNav` first.

**Who can do what**

| Role | Holder | Can | Cannot |
|---|---|---|---|
| Admin | Team multisig (e.g. a Safe, 2 of 3) | set caps and allowlist, raise the 3% report limit to 5% at most, register or replace the keeper's Lighter key, choose the keeper and guardian, unpause, **send stock tokens called home from Lighter to any address (about 80% of a vault)** | call any function that sends USDG to the team, or point the vault at a different Lighter contract |
| Guardian | A team member's hardware wallet, plus the multisig | pause, set the value after checking it by hand (`overrideNav`), pull funds home from Lighter on-chain (`l1Withdraw`), record money that is travelling home, book USDG that arrived without a record (`bookSurplus`) | unpause, change settings |
| Keeper | A server wallet + a Lighter API key | report NAV (bounded), move idle USDG to Lighter, trade, withdraw back to the vault, pay the queue | send funds anywhere except the vault; register keys; change settings |

## Gates, in order

### Gate 1: the data says it is worth it (weeks 1 to 8)
- [ ] Merge this package (see README), run the `funding-log` workflow once by hand (Actions tab, Run workflow). It backfills every hour since Lighter RH launched.
- [ ] Read `funding-log/data/REPORT.md`. For each stock, the 30-day vault estimate must stay clearly above what idle USDG earns, through weekends and at least one earnings report.
- [ ] Drop any stock that doesn't clear the bar. Launching with only NVDA is fine.
- [ ] Deploy the site. Check `/api/funding` returns all six markets and the app shows "live prices, live funding".

### Gate 2: legal (start now, runs in parallel)
- [ ] A lawyer reviews: a pooled vault holding tokenized securities (Robinhood Stock Tokens are tokenized debt securities issued from Jersey), who may deposit (US persons cannot hold Stock Tokens; restrictions in Canada, the UK, Switzerland and others), the entity that runs the keeper, and the terms depositors accept.
- [ ] Decide the allowlist policy (who gets added, what checks). The contract ships with the allowlist **on**.
- [ ] Write the risk disclosure depositors sign: keeper and guardian are trusted, NAV is reported by the keeper, funding can turn negative, basis risk, venue risk, chain risk, smart contract risk.

### Gate 3: testnet (2 to 4 weeks)
- [x] Function signatures, the single contract address, the USDG index and decimals: confirmed on the verified source (see above).
- [ ] Try to move funds out of the vault's Lighter account with the keeper's API key: a transfer to another account, and a fast withdrawal to another address. Both must fail. This decides whether the design is safe.
- [ ] Confirm the `l1Withdraw` amount units with a small withdrawal.
- [ ] Confirm a contract can own a Lighter RH account: deposit from the vault, then read `lighterAccountIndex()`. It should stop being 0. Put that number in the keeper config; the keeper refuses to start if they differ.
- [ ] Generate the keeper's API key (lighter-sdk `create_api_key`), register it with `registerApiKey` from the multisig.
- [ ] `python -m ataraxa_keeper.main --config keeper.toml --setup` (unified account, stock token as margin). The API lists stock tokens as margin at 50%. Confirm the account shows it. If not, set `hedge` lower so the USDG buffer alone carries the short.
- [ ] Run the keeper live on testnet for at least 2 weeks, through a weekend: deposits, redemptions, a forced funding-floor unwind (set `funding_floor_apr` high for a day), a halt, a key rotation, a refused report (the freeze and `overrideNav`), a withdrawal that Lighter rejects, and the emergency path (guardian `l1Withdraw` with the keeper off, sweep, sell, send the USDG back, `bookSurplus`).
- [ ] Check every NAV report against Lighter's UI by hand for the first few days.

### Gate 4: audit
- [ ] Independent audit of `AtaraxaVault.sol` and a review of the keeper. Fix everything found, re-run tests.
- [ ] Add monitoring: `ALERT_WEBHOOK_URL` to Telegram or Slack, an uptime check on the keeper, and a second person on call.

### Gate 5: team money only (2 to 4 weeks)
- [ ] Switch the vault on in the app: `node contracts/scripts/site_config.js deploy.json`, commit, push. Only that stock changes; the other five stay closed. The page then shows real-money wording by itself.
- [ ] Deploy one vault (NVDA) on Robinhood Chain mainnet with `ADMIN` = the multisig, a low cap (e.g. 25,000 USDG), allowlist = team wallets only.
- [ ] Keeper mainnet guard: `allow_mainnet = true` in the config **and** `I_UNDERSTAND_REAL_MONEY=yes` in the environment. It checks the RPC's chain id as well, so a testnet config pointed at a mainnet RPC is refused too.
- [ ] Run it with team money through weekends and an earnings date. Compare realised funding with `REPORT.md`.

### Gate 6: first outside depositors
- [ ] Allowlist the first outside wallets (per Gate 2 policy). Raise the cap slowly.
- [ ] Only now do posts say a vault is live, naming the venue, the cap and the risks. Until then every post says practice.

## Running things

```bash
# site (Vercel): nothing to configure; no keys
node tests/site/serve.js live 8391          # local preview on replayed real data
node tests/site/funding.test.js             # the funding endpoint
pip install playwright web3 && playwright install chromium && python tests/e2e.py   # every page and flow
node tools/snapshot.js                      # refresh the dated fallback numbers

# funding log, locally
node funding-log/log_funding.js            # log + report
node funding-log/log_funding.js --report   # report from what's on disk

# contracts
cd contracts && npm install && npx hardhat test
STOCK=NVDA USDG=0x... LIGHTER=0x... \
ADMIN=0xTeamSafe KEEPER=0xKeeperWallet GUARDIAN=0xGuardian CAP_USDG=25000 MIN_USDG=100 \
RH_TESTNET_RPC=https://... RH_TESTNET_CHAIN_ID=... DEPLOYER_KEY=... \
OUT=deploy.json npx hardhat run scripts/deploy.js --network robinhoodTestnet

# keeper
cd keeper && python -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt
cp keeper.example.toml keeper.toml   # fill in addresses, no secrets
python -m pytest tests/test_strategy.py
python -m ataraxa_keeper.main --config keeper.toml --once        # dry run, prints the plan
export LIGHTER_API_PRIVATE_KEY=... KEEPER_EVM_KEY=...             # from a secrets manager, never from git
python -m ataraxa_keeper.main --config keeper.toml --live
```

## Known limits, on purpose

- **NAV is reported, not proven.** The contract can't read Lighter's state. Bounds, the freeze, the one-day hold and the guardian limit the damage a bad keeper can do, but depositors trust the keeper. Say so in the risk disclosure.
- **API key restrictions** (market whitelist, IP allowlist) need an ECDSA signature from the account owner, which a contract can't give. So the keeper's key is unrestricted on Lighter. Secure withdrawals go back to the vault only. **Check on testnet that the same key cannot transfer to another Lighter account or make a fast withdrawal elsewhere.** If it can, a stolen key can empty the account, and the vault should not open until that is closed.
- **No fees** in v1. Add a management or performance fee only after the legal review.
- **Withdrawals are queued**, not instant: secure withdrawals from Lighter take time to settle.
- **Stock tokens pulled home in an emergency** (`l1Withdraw` of a stock token) freeze the vault and pause deposits, because they aren't counted in the share price while they sit there. The multisig sweeps and sells them and sends the USDG back to the vault. A guardian then calls `bookSurplus` and `overrideNav`, and the freeze lifts.
- **The share price can be misused by whoever controls it.** The multisig can appoint the keeper and guardian, and the guardian can override the value. It can also sweep stock tokens that were called home. A dishonest team could take most of a vault. The docs page says so in plain words. Keep it there.
- **Resume rate is 3%, not 4%.** Quiet-market funding is about 3.5% a year, so a vault that stepped aside would almost never have come back at 4%. The site replays the same two numbers (`FLOOR` and `RESUME` in `assets/js/common.js`): change them together with the keeper config.
- **Withdrawals can be paused, with no deadline.** The docs page says this too.

Ataraxa is independent and not affiliated with Robinhood Markets, Inc.

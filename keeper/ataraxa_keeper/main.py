"""Ataraxa keeper loop.

    python -m ataraxa_keeper.main --config keeper.toml             # dry run: reads everything, prints the plan, sends nothing
    python -m ataraxa_keeper.main --config keeper.toml --live      # sends transactions (testnet unless the config allows mainnet)
    python -m ataraxa_keeper.main --config keeper.toml --setup     # one-time: unified account + stock token as margin
    python -m ataraxa_keeper.main --config keeper.toml --once      # one tick, then exit

Secrets come from the environment only: LIGHTER_API_PRIVATE_KEY (the trading key) and KEEPER_EVM_KEY (the address
holding the vault's KEEPER_ROLE). Never put them in the config file or the repo.
"""
from __future__ import annotations
import argparse, asyncio, json, logging, os, re, sys, tomllib, types, urllib.request
from dataclasses import asdict
from .strategy import Params, Snapshot, decide
from .lighter_io import LighterIO, USDG_SYMBOLS
from .vault_io import VaultIO

log = logging.getLogger("keeper")
RH_FEED = "https://api.robinhood.com/rhj"
RH_MAINNET = 4663
FILL_WAIT, FILL_CHECKS = 1.0, 6          # seconds between looks, and how many, after a spot order


def rh_token(symbol: str):
    """Halt flag and share multiplier from Robinhood's public stock token feed."""
    def get(p):
        with urllib.request.urlopen(urllib.request.Request(RH_FEED + p, headers={"user-agent": "ataraxa-keeper"}), timeout=8) as r:
            return json.load(r)
    q = next((x for x in get("/prices").get("quotes", []) if x.get("tokenSymbol") == symbol), {})
    a = next((x for x in get("/assets").get("assets", []) if x.get("tokenSymbol") == symbol), {})
    return bool(q.get("isTradingHalt")), float(a.get("currentMultiplier") or 0), a.get("status") == "ASSET_STATUS_ACTIVE"


def alert(cfg, msg, **kw):
    log.warning("ALERT %s %s", msg, kw or "")
    url = os.environ.get("ALERT_WEBHOOK_URL")
    if url:
        try:
            body = json.dumps({"vault": cfg["vault"]["stock"], "message": msg, **kw}).encode()
            urllib.request.urlopen(urllib.request.Request(url, data=body, headers={"content-type": "application/json"}), timeout=5)
        except Exception as e:  # noqa: BLE001
            log.error("alert webhook failed: %s", type(e).__name__)


def clean(e) -> str:
    """Error text without URLs: an RPC URL can carry a key."""
    return re.sub(r"https?://\S+", "[url]", f"{type(e).__name__}: {e}")[:300]


def balances(acct, mkt):
    """Stock tokens held and the perp position in shares (negative for a short), as Lighter sees them now."""
    spot = sum(float(a.balance) for a in acct.assets if a.asset_id == mkt.stock_asset_id)
    pos = next((p for p in acct.positions if p.market_id == mkt.perp_id), None)
    return spot, ((float(pos.position) * (1 if pos.sign >= 0 else -1)) if pos else 0.0)


async def settled_balances(L, mkt, before_spot):
    """Wait briefly for the spot order to show up in the account. An order can be accepted and still not fill."""
    for _ in range(FILL_CHECKS):
        await asyncio.sleep(FILL_WAIT)
        spot, perp = balances(await L.account(), mkt)
        if abs(spot - before_spot) > 1e-9: break
    return spot, perp


async def tick(cfg, L: LighterIO, V: VaultIO, mkt, params: Params, state: dict, live: bool):
    sym = cfg["vault"]["stock"]
    owned = V.lighter_account()
    if owned and owned != cfg["lighter"]["account_index"]:
        raise RuntimeError(f"the vault owns Lighter account {owned}, the config says {cfg['lighter']['account_index']}: fix account_index")
    vs = V.state(state.get("scan_from", 0))
    if live and vs.pending_inbound > 0:                   # claim and book anything that arrived, before we look
        V.settle(); vs = V.state(state.get("scan_from", 0))
    state["scan_from"] = vs.next_scan
    if owned:
        acct = await L.account(); inbound = await L.inbound(cfg["lighter"]["usdg_asset_index"])
        if inbound is None and not live: inbound = vs.pending_inbound      # a dry run has no key for the records
    else:                                                 # the first push creates the account; until then there is nothing there
        acct = types.SimpleNamespace(total_asset_value="0", available_balance="0", assets=[], positions=[]); inbound = 0.0
    usdg = sum(float(a.balance) for a in acct.assets if a.symbol.upper() in USDG_SYMBOLS)
    spot_qty, perp_qty = balances(acct, mkt)
    lighter_mult = next((float(a.multiplier) for a in acct.assets if a.asset_id == mkt.stock_asset_id and a.multiplier), None)
    equity = float(acct.total_asset_value)
    # a push shows up on Lighter a little later. Reporting before that would dip the price for no reason.
    fl = state.get("in_flight")
    if fl and equity >= fl["before"] + fl["amount"] * 0.95: fl = state["in_flight"] = None
    if fl and V.now() - fl["at"] > 1800:
        alert(cfg, "a push to Lighter has not been credited for 30 minutes", amount=fl["amount"])
    bid, ask = await L.top(mkt.spot_id)
    mark = await L.mark(mkt.perp_id)
    apr7 = await L.funding_apr7(mkt.perp_id)
    feed_down = False
    try:
        rh_halt, mult, active = rh_token(sym)
    except Exception as e:  # noqa: BLE001
        rh_halt, mult, active, feed_down = False, 0.0, True, True
        alert(cfg, f"stock token feed unreachable ({clean(e)})")
    if lighter_mult and mult and abs(lighter_mult / mult - 1) > 0.005:
        alert(cfg, "token multiplier differs between Robinhood and Lighter: treating as halted", robinhood=mult, lighter=lighter_mult)
        rh_halt = True
    halted = rh_halt or not active or str(mkt.perp_status).lower() != "active" or str(mkt.spot_status).lower() != "active"
    multiplier = mult or lighter_mult or 0

    snap = Snapshot(equity=equity, usdg=usdg, free_collateral=float(acct.available_balance),
                    spot_qty=spot_qty, perp_qty=perp_qty, spot_bid=bid, spot_ask=ask, perp_mark=mark,
                    token_multiplier=multiplier, funding_apr7=apr7, halted=halted,
                    vault_idle=vs.idle, vault_queued=vs.queued, vault_pending_inbound=vs.pending_inbound,
                    vault_lighter_equity=vs.lighter_equity, vault_total_assets=vs.total_assets,
                    seconds_since_report=V.now() - vs.last_report, invested=state.get("invested", True),
                    inbound=inbound, in_flight=bool(fl), nav_refused=vs.nav_refused, feed_down=feed_down)
    plan = decide(snap, params)
    log.info("snapshot %s", json.dumps({k: round(v, 6) if isinstance(v, float) else v for k, v in asdict(snap).items()}))
    for a in plan.actions:
        log.info("%s %-15s %14.6f  %s", "DO " if live else "DRY", a.kind, a.amount, a.note)
        if a.kind == "alert":
            alert(cfg, a.note, amount=a.amount); continue
        if not live: continue
        if a.kind == "report_nav": V.report_nav(a.amount, inbound, vs.pending_inbound)
        elif a.kind == "push":
            V.push(a.amount); state["in_flight"] = {"amount": a.amount, "before": equity, "at": V.now()}
        elif a.kind in ("spot_buy", "spot_sell"):
            sell = a.kind == "spot_sell"
            if a.amount >= getattr(mkt, "spot_min_base", 0):
                await L.market_order(mkt.spot_id, a.amount, mkt.spot_size_dec, sell, bid if sell else ask, mkt.spot_price_dec, params.slippage)
                spot_qty, perp_qty = await settled_balances(L, mkt, spot_qty)
        elif a.kind in ("perp_sell", "perp_buy"):
            # the plan assumed the spot order filled. Size the short from what is really held.
            want = spot_qty * multiplier + perp_qty       # >0: the short is too small
            qty = min(abs(want), params.max_order_usd / mark)
            if qty * mark >= params.min_order_usd and qty >= getattr(mkt, "perp_min_base", 0):
                await L.market_order(mkt.perp_id, qty, mkt.perp_size_dec, want > 0, mark, mkt.perp_price_dec, params.slippage)
        elif a.kind == "expect_withdraw":
            V.expect(a.amount)
            try:
                await L.withdraw_usdg(a.amount, cfg["lighter"]["usdg_asset_index"])
            except Exception as e:  # noqa: BLE001
                # it may still have gone through. The next report takes the truth from Lighter's withdrawal records.
                alert(cfg, f"secure withdrawal not confirmed, the next report will settle it: {clean(e)}", amount=a.amount)
        elif a.kind == "fulfill":
            left, ids = vs.idle, []
            for i, owed in zip(vs.open_ids, vs.owed or []):
                if owed > left or len(ids) == 25: break
                ids.append(i); left -= owed
            if ids: V.fulfill(ids)
    # a real gap between the legs that lasts is an emergency, whatever the plan said
    if live and owned:
        spot_qty, perp_qty = balances(await L.account(), mkt)
        open_usd = abs(spot_qty * multiplier + perp_qty) * mark
        state["gap_ticks"] = state.get("gap_ticks", 0) + 1 if open_usd > max(3 * params.delta_band * max(equity, 1e-9), params.min_order_usd) else 0
        if state["gap_ticks"] >= 2:
            alert(cfg, "the two legs do not match: the vault has price exposure", usd=round(open_usd, 2), ticks=state["gap_ticks"])
    state["invested"] = plan.invested
    return plan


async def run(args):
    cfg = tomllib.load(open(args.config, "rb"))
    lc, vc = cfg["lighter"], cfg["vault"]
    live = args.live or args.setup
    mainnet = "rh-testnet" not in lc["base_url"] and "testnet" not in lc["base_url"]
    if live and mainnet and not (cfg.get("allow_mainnet") and os.environ.get("I_UNDERSTAND_REAL_MONEY") == "yes"):
        sys.exit("Refusing to send mainnet transactions: set allow_mainnet = true in the config AND I_UNDERSTAND_REAL_MONEY=yes.")
    api_key = os.environ.get("LIGHTER_API_PRIVATE_KEY") if live else None
    evm_key = os.environ.get("KEEPER_EVM_KEY") if live else None
    if live and not (api_key and evm_key):
        sys.exit("Live mode needs LIGHTER_API_PRIVATE_KEY and KEEPER_EVM_KEY in the environment.")
    L = LighterIO(lc["base_url"], lc["account_index"], lc["api_key_index"], api_key, lc["chain_id"])
    V = VaultIO(cfg["chain"]["rpc"], vc["address"], evm_key)
    if live and V.w3.eth.chain_id == RH_MAINNET and not (cfg.get("allow_mainnet") and os.environ.get("I_UNDERSTAND_REAL_MONEY") == "yes"):
        await L.close(); sys.exit("The RPC is Robinhood Chain mainnet. Refusing to send without allow_mainnet = true AND I_UNDERSTAND_REAL_MONEY=yes.")
    params = Params(**cfg.get("params", {}))
    state_path = cfg.get("state_file", f"keeper-state-{vc['stock']}.json") + ("" if live else ".dry")
    state = json.load(open(state_path)) if os.path.exists(state_path) else {"invested": True}
    try:
        mkt = await L.market(vc["stock"])
        log.info("markets: perp %s, spot %s, stock asset %s", mkt.perp_id, mkt.spot_id, mkt.stock_asset_id)
        if args.setup:
            await L.enable_stock_margin(mkt.stock_asset_id); log.info("setup done"); return
        while True:
            try:
                mkt = await L.market(vc["stock"])          # market status can change at any time
                await tick(cfg, L, V, mkt, params, state, live)
                json.dump(state, open(state_path, "w"))
            except Exception as e:  # noqa: BLE001
                alert(cfg, f"tick failed: {clean(e)}")
            if args.once: break
            await asyncio.sleep(cfg.get("interval_seconds", 60))
    finally:
        await L.close()


def cli():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--config", required=True)
    ap.add_argument("--live", action="store_true", help="send transactions (default is a dry run)")
    ap.add_argument("--setup", action="store_true", help="one-time account setup, then exit")
    ap.add_argument("--once", action="store_true", help="run one tick and exit")
    args = ap.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
    asyncio.run(run(args))


if __name__ == "__main__":
    cli()

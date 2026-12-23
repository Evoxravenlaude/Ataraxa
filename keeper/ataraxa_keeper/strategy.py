"""Pure decision logic. No network, no keys: takes a snapshot, returns the actions to take.

Positions, in Lighter's units:
  spot_qty   stock tokens held in the vault's Lighter account (one token can stand for more than one share: multiplier)
  perp_qty   perp position in shares, negative for a short
The hedge: perp short in shares = spot tokens x token multiplier, so price moves cancel.
"""
from __future__ import annotations
from dataclasses import dataclass, field
from typing import List, Optional


@dataclass
class Params:
    hedge: float = 0.80                 # share of equity held as the stock token, shorted 1:1 on the perp
    funding_floor_apr: float = 2.0      # % a year: under this 7-day average, unwind to USDG and wait
    resume_apr: float = 3.0             # % a year: only re-enter once the 7-day average is back above this
    margin_alarm: float = 0.60          # rebalance when free collateral falls under 60% of its target
    delta_band: float = 0.015           # fix the hedge when net exposure passes 1.5% of equity
    drift_band: float = 0.05            # resize both legs when the long leg is 5 points off target
    max_order_usd: float = 25_000.0     # per order, per tick: limits market impact
    min_order_usd: float = 20.0
    min_push_usd: float = 100.0         # don't move dust from the vault to Lighter
    idle_reserve_usd: float = 0.0       # USDG to leave idle in the vault for small withdrawals
    nav_move_bps: int = 300             # must match the vault's maxNavMoveBps
    slippage: float = 0.003             # 30 bps limit on IOC orders


@dataclass
class Snapshot:
    equity: float                       # Lighter total_asset_value, USDG
    usdg: float                         # USDG on Lighter
    free_collateral: float              # available_balance on Lighter
    spot_qty: float
    perp_qty: float                     # negative = short
    spot_bid: float
    spot_ask: float
    perp_mark: float
    token_multiplier: float             # shares per stock token (splits and dividends change it)
    funding_apr7: Optional[float]       # % a year, settled hourly rates, + = longs pay shorts
    halted: bool                        # stock token, spot market or perp market not trading
    vault_idle: float
    vault_queued: float                 # USDG owed to open redemption requests at today's price
    vault_pending_inbound: float
    vault_lighter_equity: float         # what the vault last recorded
    vault_total_assets: float
    seconds_since_report: float
    invested: bool = True               # False after a funding-floor unwind, until funding recovers
    inbound: Optional[float] = 0.0      # USDG withdrawn on Lighter and still on its way, from Lighter's records. None: unknown
    in_flight: bool = False             # a push to Lighter has not been credited there yet
    nav_refused: bool = False           # the vault is frozen until a guardian overrides
    feed_down: bool = False             # Robinhood's feed is unreachable: shrink and hedge, never grow


@dataclass
class Action:
    kind: str                           # report_nav | push | expect_withdraw | spot_buy | spot_sell | perp_sell | perp_buy | fulfill | alert
    amount: float = 0.0                 # USDG for money moves, quantity for orders
    note: str = ""


@dataclass
class Plan:
    actions: List[Action] = field(default_factory=list)
    invested: bool = True
    def add(self, kind, amount=0.0, note=""):
        self.actions.append(Action(kind, amount, note))


def nav_ok(s: Snapshot, p: Params) -> bool:
    """Do our numbers and the vault's agree closely enough to move depositors' money at the vault's price?"""
    if s.inbound is None or s.in_flight or s.nav_refused: return False
    move = abs(s.equity + s.inbound - s.vault_lighter_equity - s.vault_pending_inbound)
    return move <= s.vault_total_assets * p.nav_move_bps / 10_000


def decide(s: Snapshot, p: Params = Params()) -> Plan:
    plan = Plan(invested=s.invested)

    # 0. sanity: refuse to act on a broken snapshot
    if min(s.spot_bid, s.spot_ask, s.perp_mark, s.token_multiplier) <= 0 or s.equity < 0:
        plan.add("alert", note="bad snapshot: missing prices or equity, no action taken")
        return plan

    # 1. NAV first, every tick that the vault allows
    ok = nav_ok(s, p)
    if s.nav_refused:
        plan.add("alert", s.equity, "the vault is frozen: a guardian must check Lighter and override")
    elif s.inbound is None:
        plan.add("alert", note="withdrawal records unavailable: no report and no payouts until they are back")
    elif s.in_flight:
        pass                                              # money is between the vault and Lighter: any report now would be wrong
    elif s.seconds_since_report >= 300:
        plan.add("report_nav", s.equity)                  # out of bounds or not: the vault refuses a large move and freezes itself
        if not ok:
            plan.add("alert", s.equity, "value moved more than one report may carry: the vault will freeze until a guardian checks")

    # 2. halts: no trading at all, the hedge stays as it is. People can still be paid from money that is already home.
    if s.halted:
        plan.add("alert", note="stock or market halted: no trades until it reopens")
        return pay(plan, s, ok)

    long_shares = s.spot_qty * s.token_multiplier
    short_shares = -s.perp_qty
    px = s.perp_mark

    # 3. funding floor, with a higher bar to come back in
    apr = s.funding_apr7
    if apr is not None:
        if s.invested and apr < p.funding_floor_apr:
            plan.invested = False
            plan.add("alert", note=f"7-day funding {apr:.2f}% < floor {p.funding_floor_apr}%: unwinding to USDG")
        elif not s.invested and apr >= p.resume_apr:
            plan.invested = True
            plan.add("alert", note=f"7-day funding {apr:.2f}% back above {p.resume_apr}%: re-entering")

    # 4. what equity should be invested: everything on Lighter, minus what leavers are owed and not yet covered
    owed_shortfall = max(0.0, s.vault_queued - s.vault_idle - s.vault_pending_inbound)
    investable = max(0.0, s.equity - owed_shortfall)
    target_long_usd = p.hedge * investable if plan.invested else 0.0
    target_tokens = target_long_usd / s.spot_bid

    # 5. margin guard: free collateral should be about (1 - hedge) of equity; if it falls well short, shrink
    target_free = (1 - p.hedge) * max(investable, 1e-9)
    if plan.invested and short_shares > 0 and s.free_collateral < p.margin_alarm * target_free:
        shrink = min(1.0, (target_free - s.free_collateral) / max(s.equity, 1e-9))
        target_tokens = min(target_tokens, s.spot_qty * (1 - shrink))
        plan.add("alert", note=f"free collateral {s.free_collateral:,.0f} < {p.margin_alarm:.0%} of target {target_free:,.0f}: shrinking both legs")

    if s.feed_down:                                       # halts and splits unknown: only ever get smaller
        target_tokens = min(target_tokens, s.spot_qty)
        plan.add("alert", note="stock token feed unreachable: no new positions until it is back")

    # 6. move both legs toward target when the long leg drifts, in capped steps
    long_usd = s.spot_qty * s.spot_bid
    drift = (target_tokens * s.spot_bid - long_usd) / max(s.equity, 1e-9)
    if abs(drift) > p.drift_band or (target_tokens == 0 and s.spot_qty > 0):
        step_usd = min(abs(target_tokens - s.spot_qty) * s.spot_bid, p.max_order_usd)
        if step_usd >= p.min_order_usd:
            qty = step_usd / s.spot_bid
            if target_tokens > s.spot_qty:
                plan.add("spot_buy", qty, "grow the long leg")
                long_shares += qty * s.token_multiplier
            else:
                plan.add("spot_sell", min(qty, s.spot_qty), "shrink the long leg")
                long_shares -= min(qty, s.spot_qty) * s.token_multiplier

    # 7. keep the short equal to the long in shares (this also handles multiplier changes from splits/dividends)
    gap = long_shares - short_shares                      # >0: short too small
    if abs(gap) * px > max(p.delta_band * max(s.equity, 1e-9), p.min_order_usd) or (long_shares == 0 and short_shares > 0):
        q = min(abs(gap), p.max_order_usd / px)
        plan.add("perp_sell" if gap > 0 else "perp_buy", q, "match the short to the long")

    # 8. cash: bring USDG home for leavers, or send new deposits to work
    if not ok:
        return plan                                       # the price is in doubt: trade to stay hedged, but move nobody's money
    need = owed_shortfall
    if need > 0:
        free_usdg = max(0.0, min(s.usdg, s.free_collateral) - 0.0)
        amt = min(need * 1.002, free_usdg)
        if amt >= 1.0:
            plan.add("expect_withdraw", amt, "bring USDG home for queued redemptions")
        else:
            plan.add("alert", amount=need, note="redemptions queued but no free USDG on Lighter yet: unwinding first")
    elif s.vault_queued == 0:                             # hold new deposits back while anyone is waiting to leave
        spare = s.vault_idle - p.idle_reserve_usd
        if plan.invested and not s.feed_down and spare >= p.min_push_usd:
            plan.add("push", spare, "send idle deposits to Lighter")
    return pay(plan, s, ok)


def pay(plan: Plan, s: Snapshot, ok: bool) -> Plan:
    """Pay the queue from idle USDG, oldest first, as far as it goes."""
    if ok and s.vault_queued > 0 and s.vault_idle > 0:
        plan.add("fulfill", min(s.vault_queued, s.vault_idle), "pay queued redemptions, oldest first")
    return plan

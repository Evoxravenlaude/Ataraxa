from dataclasses import replace
from ataraxa_keeper.strategy import Snapshot, Params, decide

P = Params()
def snap(**kw):
    base = dict(equity=10_000, usdg=2_000, free_collateral=2_000, spot_qty=63.5, perp_qty=-63.5, spot_bid=125.9, spot_ask=126.0,
                perp_mark=126.0, token_multiplier=1.0, funding_apr7=8.0, halted=False, vault_idle=0, vault_queued=0,
                vault_pending_inbound=0, vault_lighter_equity=10_000, vault_total_assets=10_000, seconds_since_report=600, invested=True)
    base.update(kw); return Snapshot(**base)
kinds = lambda plan: [a.kind for a in plan.actions]
get = lambda plan, k: next(a for a in plan.actions if a.kind == k)

def test_balanced_vault_only_reports():
    assert kinds(decide(snap(), P)) == ['report_nav']

def test_no_report_inside_the_5_minute_gap():
    assert 'report_nav' not in kinds(decide(snap(seconds_since_report=120), P))

def test_large_move_is_reported_so_the_vault_freezes_and_nobody_is_paid():
    pl = decide(snap(equity=10_500, vault_queued=100, vault_idle=5_000), P)
    assert 'report_nav' in kinds(pl) and 'guardian' in get(pl, 'alert').note and 'fulfill' not in kinds(pl) and 'push' not in kinds(pl)

def test_frozen_vault_keeps_hedging_but_moves_no_money():
    pl = decide(snap(nav_refused=True, perp_qty=-50, vault_queued=100, vault_idle=5_000), P)
    assert 'perp_sell' in kinds(pl) and not {'report_nav', 'fulfill', 'push', 'expect_withdraw'} & set(kinds(pl))

def test_unknown_withdrawal_records_or_a_push_in_flight_stop_reports():
    assert 'report_nav' not in kinds(decide(snap(inbound=None), P)) and 'report_nav' not in kinds(decide(snap(in_flight=True), P))

def test_money_in_transit_is_part_of_the_check():
    pl = decide(snap(equity=8_000, inbound=2_000, vault_lighter_equity=8_000, vault_pending_inbound=2_000, usdg=1_600, free_collateral=1_600, spot_qty=50.8, perp_qty=-50.8), P)
    assert kinds(pl) == ['report_nav']

def test_halt_still_pays_from_money_that_is_home():
    pl = decide(snap(halted=True, vault_queued=500, vault_idle=600), P); assert 'fulfill' in kinds(pl)

def test_feed_down_only_shrinks():
    pl = decide(snap(feed_down=True, spot_qty=0, perp_qty=0, usdg=10_000, free_collateral=10_000, vault_idle=5_000), P); assert not {'spot_buy', 'push'} & set(kinds(pl))
    pl = decide(snap(feed_down=True, free_collateral=500), P); assert 'spot_sell' in kinds(pl) and 'perp_buy' in kinds(pl)

def test_partial_payout_when_idle_covers_only_some():
    pl = decide(snap(vault_queued=1_500, vault_idle=700), P); assert 'fulfill' in kinds(pl) and 'expect_withdraw' in kinds(pl)

def test_halt_freezes_trading_but_still_reports():
    pl = decide(snap(spot_qty=0, perp_qty=0, halted=True), P)
    assert kinds(pl) == ['report_nav', 'alert']

def test_new_deposit_is_pushed_then_both_legs_grow():
    pl = decide(snap(spot_qty=0, perp_qty=0, usdg=10_000, free_collateral=10_000, vault_idle=5_000), P)
    k = kinds(pl)
    assert 'push' in k and get(pl, 'push').amount == 5_000
    assert 'spot_buy' in k and 'perp_sell' in k
    buy, sell = get(pl, 'spot_buy'), get(pl, 'perp_sell')
    assert abs(buy.amount - sell.amount) < 1e-9          # short matches the long, share for share
    assert buy.amount * 125.9 <= P.max_order_usd + 1e-6   # capped step

def test_split_changes_the_multiplier_and_the_short_is_resized():
    pl = decide(snap(token_multiplier=1.02), P)           # a dividend adds 2% shares per token
    sell = get(pl, 'perp_sell')
    assert abs(sell.amount - 63.5 * 0.02) < 1e-6

def test_funding_floor_unwinds_both_legs_and_waits():
    pl = decide(snap(funding_apr7=1.0), P)
    assert not pl.invested and 'spot_sell' in kinds(pl) and 'perp_buy' in kinds(pl)
    # still below the resume bar: stays out, no new buys even with deposits waiting
    pl2 = decide(snap(funding_apr7=2.5, invested=False, spot_qty=0, perp_qty=0, vault_idle=1_000), P)
    assert not pl2.invested and 'spot_buy' not in kinds(pl2) and 'push' not in kinds(pl2)
    pl3 = decide(snap(funding_apr7=5.0, invested=False, spot_qty=0, perp_qty=0), P)
    assert pl3.invested and 'spot_buy' in kinds(pl3)

def test_low_free_collateral_shrinks_both_legs():
    pl = decide(snap(free_collateral=500), P)             # target is 2,000; alarm under 1,200
    assert 'spot_sell' in kinds(pl) and 'perp_buy' in kinds(pl)

def test_redemptions_bring_usdg_home_then_pay():
    pl = decide(snap(vault_queued=1_500), P)
    a = get(pl, 'expect_withdraw'); assert 1_500 <= a.amount <= 1_500 * 1.003
    pl2 = decide(snap(vault_queued=1_500, vault_idle=1_600), P)
    assert 'fulfill' in kinds(pl2) and 'expect_withdraw' not in kinds(pl2) and 'push' not in kinds(pl2)

def test_redemptions_larger_than_free_usdg_unwind_first():
    pl = decide(snap(vault_queued=6_000, usdg=0, free_collateral=0), P)
    assert 'spot_sell' in kinds(pl) and 'perp_buy' in kinds(pl) and 'expect_withdraw' not in kinds(pl)

def test_bad_snapshot_does_nothing():
    assert kinds(decide(snap(spot_bid=0), P)) == ['alert']

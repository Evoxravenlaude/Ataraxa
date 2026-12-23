"""Reads and writes on Lighter (Robinhood Chain) through the official lighter-sdk. All signing uses the keeper's
API key. It can trade, and its secure withdrawals only go back to the vault contract. Lighter also offers API keys other
actions (sub-accounts, pools): check on testnet what a vault-owned account allows."""
from __future__ import annotations
import time, logging
from dataclasses import dataclass
from typing import Optional
import lighter
from lighter import SignerClient

log = logging.getLogger("lighter_io")
USDG_SYMBOLS = ("USDG", "USDC")  # Lighter RH reports its quote asset as USDG; the SDK's asset 3 constant is named USDC


@dataclass
class Market:
    perp_id: int
    spot_id: int
    stock_asset_id: int
    perp_size_dec: int
    perp_price_dec: int
    spot_size_dec: int
    spot_price_dec: int
    perp_min_base: float
    spot_min_base: float
    perp_status: str
    spot_status: str


class LighterIO:
    def __init__(self, base_url: str, account_index: int, api_key_index: int, api_private_key: Optional[str], chain_id: int):
        self.base_url = base_url
        self.account_index = account_index
        self.api_key_index = api_key_index
        self.client = lighter.ApiClient(configuration=lighter.Configuration(host=base_url))
        self.orders = lighter.OrderApi(self.client)
        self.accounts = lighter.AccountApi(self.client)
        self.candles = lighter.CandlestickApi(self.client)
        self.signer = None
        if api_private_key:  # read-only when no key is given (dry runs, monitoring)
            self.signer = SignerClient(url=base_url, account_index=account_index,
                                       api_private_keys={api_key_index: api_private_key}, chain_id=chain_id)
        self._coi = int(time.time()) % 1_000_000_000

    async def close(self):
        await self.client.close()
        if self.signer: await self.signer.close()

    # ---------- reads
    async def market(self, symbol: str) -> Market:
        d = await self.orders.order_book_details()
        perp = next(m for m in d.order_book_details if m.symbol.upper() == symbol)
        spot = next(m for m in d.spot_order_book_details if m.symbol.upper().replace("-", "/") in (f"{symbol}/USDG", f"{symbol}/USDC"))
        return Market(perp.market_id, spot.market_id, spot.base_asset_id, perp.size_decimals, perp.price_decimals,
                      spot.size_decimals, spot.price_decimals, float(perp.min_base_amount), float(spot.min_base_amount),
                      perp.status, spot.status)

    async def top(self, market_id: int):
        ob = await self.orders.order_book_orders(market_id, 1)
        bid = float(ob.bids[0].price) if ob.bids else 0.0
        ask = float(ob.asks[0].price) if ob.asks else 0.0
        return bid, ask

    async def mark(self, perp_id: int) -> float:
        d = await self.orders.order_book_details(market_id=perp_id)
        return float(d.order_book_details[0].mark_price)

    async def account(self):
        r = await self.accounts.account(by="index", value=str(self.account_index))
        return r.accounts[0]

    async def inbound(self, usdg_asset_index: int) -> Optional[float]:
        """USDG withdrawn on Lighter that has not reached the vault yet, from Lighter's records. None if they can't be read."""
        if not self.signer: return None
        try:
            auth, err = self.signer.create_auth_token_with_expiry(api_key_index=self.api_key_index)
            if err: raise RuntimeError(err)
            total, cursor = 0.0, None
            for _ in range(5):
                r = await lighter.TransactionApi(self.client).withdraw_history(authorization=auth, account_index=self.account_index, cursor=cursor)
                total += sum(float(w.amount) for w in r.withdraws if w.asset_id == usdg_asset_index and w.status in ("pending", "claimable"))
                if not r.cursor or r.cursor == cursor: break
                cursor = r.cursor
            return total
        except Exception as e:  # noqa: BLE001
            log.warning("withdrawal records unavailable: %s", type(e).__name__); return None

    async def funding_apr7(self, perp_id: int) -> Optional[float]:
        now = int(time.time())
        try:
            r = await self.candles.fundings(market_id=perp_id, resolution="1h", start_timestamp=now - 170 * 3600, end_timestamp=now, count_back=168)
            rows = r.fundings
            if not rows:
                r = await self.candles.fundings(market_id=perp_id, resolution="1h", start_timestamp=(now - 170 * 3600) * 1000, end_timestamp=now * 1000, count_back=168)
                rows = r.fundings
        except Exception as e:  # noqa: BLE001
            log.warning("funding read failed: %s", e); return None
        if len(rows) < 24: return None
        sig = [abs(float(f.rate)) * (-1 if str(f.direction).lower() == "short" else 1) for f in rows]  # % per hour
        return sum(sig) / len(sig) * 8760

    # ---------- writes (need the API key)
    def _next(self) -> int:
        self._coi += 1; return self._coi

    async def market_order(self, market_id: int, qty: float, size_dec: int, is_ask: bool, ref_price: float, price_dec: int, slippage: float):
        base = int(qty * 10 ** size_dec)
        if base <= 0: return None
        ideal = int(round(ref_price * 10 ** price_dec))
        _, resp, err = await self.signer.create_market_order_limited_slippage(
            market_index=market_id, client_order_index=self._next(), base_amount=base, max_slippage=slippage,
            is_ask=is_ask, ideal_price=ideal, api_key_index=self.api_key_index)
        if err: raise RuntimeError(f"order failed on market {market_id}: {err}")
        return resp

    async def withdraw_usdg(self, amount: float, usdg_asset_index: int):
        # SignerClient scales asset 3 by 1e6; check the RH USDG index and decimals on testnet before mainnet.
        _, resp, err = await self.signer.withdraw(asset_id=usdg_asset_index, route_type=SignerClient.ROUTE_PERP, amount=amount, api_key_index=self.api_key_index)
        if err: raise RuntimeError(f"withdraw failed: {err}")
        return resp

    async def enable_stock_margin(self, stock_asset_id: int):
        """One-time setup: unified account, and the stock token counted as margin for the short."""
        *_, err = await self.signer.update_account_config(account_trading_mode=1, api_key_index=self.api_key_index)
        if err: raise RuntimeError(f"unified mode failed: {err}")
        *_, err = await self.signer.update_account_asset_config(stock_asset_id, SignerClient.ASSET_MARGIN_MODE_ENABLED, api_key_index=self.api_key_index)
        if err: raise RuntimeError(f"enable margin failed: {err}")

"""Reads and writes on the AtaraxaVault contract (Robinhood Chain) with web3.py."""
from __future__ import annotations
import json, os, time
from dataclasses import dataclass
from web3 import Web3

ABI = json.load(open(os.path.join(os.path.dirname(__file__), "vault_abi.json")))


@dataclass
class VaultState:
    idle: float
    lighter_equity: float
    pending_inbound: float
    total_assets: float
    queued: float
    last_report: int
    open_ids: list                      # oldest first
    owed: list = None                   # USDG owed to each open request, same order
    nav_refused: bool = False
    next_scan: int = 0                  # everything before this request is settled


class VaultIO:
    def __init__(self, rpc: str, address: str, keeper_key: str | None, decimals: int = 6):
        self.w3 = Web3(Web3.HTTPProvider(rpc))
        self.v = self.w3.eth.contract(address=Web3.to_checksum_address(address), abi=ABI)
        self.acct = self.w3.eth.account.from_key(keeper_key) if keeper_key else None
        self.scale = 10 ** decimals

    def state(self, scan_from: int = 0) -> VaultState:
        f = self.v.functions; s = self.scale
        n = f.requestCount().call()
        open_req = [(i, r[2]) for i in range(scan_from, n) for r in [f.requests(i).call()] if r[4] == 0]
        return VaultState(f.idle().call() / s, f.lighterEquity().call() / s, f.pendingInbound().call() / s,
                          f.totalAssets().call() / s, f.queuedAssets().call() / s, f.lastReport().call(),
                          [i for i, _ in open_req], [f.convertToAssets(sh).call() / s for _, sh in open_req],
                          f.navRefused().call(), open_req[0][0] if open_req else n)

    def lighter_account(self) -> int:
        """The Lighter account this vault owns, read from Lighter's own contract. 0 before the first push."""
        return self.v.functions.lighterAccountIndex().call()

    def _send(self, fn):
        if not self.acct: raise RuntimeError("no keeper key: read-only")
        tx = fn.build_transaction({"from": self.acct.address, "nonce": self.w3.eth.get_transaction_count(self.acct.address), "chainId": self.w3.eth.chain_id})
        signed = self.acct.sign_transaction(tx)
        h = self.w3.eth.send_raw_transaction(signed.raw_transaction)
        r = self.w3.eth.wait_for_transaction_receipt(h, timeout=180)
        if r.status != 1: raise RuntimeError(f"vault tx reverted: {h.hex()}")
        return h.hex()

    def now(self) -> int:
        """Chain time, which is what the vault's report gap and staleness checks use."""
        return self.w3.eth.get_block('latest').timestamp

    def u(self, x: float) -> int: return int(x * self.scale)
    def report_nav(self, equity, inbound, inbound_seen):
        return self._send(self.v.functions.reportNav(self.u(equity), self.u(inbound), round(inbound_seen * self.scale)))
    def push(self, amount): return self._send(self.v.functions.pushToLighter(self.u(amount)))
    def expect(self, amount): return self._send(self.v.functions.expectFromLighter(self.u(amount)))
    def cancel_expected(self, amount): return self._send(self.v.functions.cancelExpected(self.u(amount)))
    def settle(self): return self._send(self.v.functions.claimFromLighter())  # claims anything Lighter left pending, then books it
    def fulfill(self, ids): return self._send(self.v.functions.fulfillRedeems(ids))

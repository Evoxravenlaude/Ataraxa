"""End-to-end: the real keeper tick and VaultIO against the real AtaraxaVault on a local Hardhat node.
Only Lighter is faked (an in-memory account that fills orders at the quoted price).
Run: npx hardhat node (in contracts/), deploy with LOCAL=1, then: python tests/e2e_local.py /tmp/local_deploy.json"""
import asyncio, json, sys, types
from web3 import Web3
sys.path.insert(0, '.')
import ataraxa_keeper.main as K
from ataraxa_keeper.strategy import Params
from ataraxa_keeper.vault_io import VaultIO

D = json.load(open(sys.argv[1])); w3 = Web3(Web3.HTTPProvider('http://127.0.0.1:8545'))
# Hardhat's public, well-known test accounts (never use these anywhere real)
ADMIN_KEY = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80'
KEEPER_KEY = '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d'
ALICE_KEY = '0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6'
ERC20 = [{"name": n, "type": "function", "inputs": i, "outputs": o, "stateMutability": m} for n, i, o, m in [
    ("mint", [{"name": "to", "type": "address"}, {"name": "a", "type": "uint256"}], [], "nonpayable"),
    ("approve", [{"name": "s", "type": "address"}, {"name": "a", "type": "uint256"}], [{"name": "", "type": "bool"}], "nonpayable"),
    ("balanceOf", [{"name": "o", "type": "address"}], [{"name": "", "type": "uint256"}], "view")]]
MOCKL = [{"name": "push", "type": "function", "inputs": [{"name": "to", "type": "address"}, {"name": "a", "type": "uint256"}], "outputs": [], "stateMutability": "nonpayable"}]
usdg = w3.eth.contract(address=D['usdg'], abi=ERC20); mock = w3.eth.contract(address=D['lighter'], abi=MOCKL)
A = lambda k: w3.eth.account.from_key(k)
def send(key, fn):
    a = A(key); tx = fn.build_transaction({'from': a.address, 'nonce': w3.eth.get_transaction_count(a.address), 'chainId': w3.eth.chain_id})
    r = w3.eth.wait_for_transaction_receipt(w3.eth.send_raw_transaction(a.sign_transaction(tx).raw_transaction)); assert r.status == 1
V = VaultIO('http://127.0.0.1:8545', D['vault'], KEEPER_KEY); vault = V.v
alice = A(ALICE_KEY).address; U = lambda x: int(x * 1e6)
send(ADMIN_KEY, usdg.functions.mint(alice, U(20_000)))
send(ADMIN_KEY, vault.functions.setAllowed([alice], True))
send(ALICE_KEY, usdg.functions.approve(D['vault'], 2**256 - 1))
send(ALICE_KEY, vault.functions.deposit(U(10_000), 0))

class FakeLighter:
    """In-memory Lighter account. Funds arrive when the vault deposits (we mirror MockLighter's credit)."""
    def __init__(s): s.usdg = 0.0; s.spot = 0.0; s.perp = 0.0; s.bid, s.ask, s.mk = 125.9, 126.0, 126.0; s.credited = 0.0
    def sync(s):
        c = vault.functions.lighterEquity().call()  # not used for truth; truth is what the mock received
        bal = usdg.functions.balanceOf(D['lighter']).call() / 1e6
        if bal > s.credited: s.usdg += bal - s.credited; s.credited = bal
    async def account(s):
        s.sync(); eq = s.usdg + s.spot * s.bid
        return types.SimpleNamespace(total_asset_value=str(eq), available_balance=str(s.usdg),
            assets=[types.SimpleNamespace(symbol='USDG', asset_id=3, balance=str(s.usdg), multiplier='1'),
                    types.SimpleNamespace(symbol='NVDA', asset_id=77, balance=str(s.spot), multiplier='1')],
            positions=[types.SimpleNamespace(market_id=1, sign=-1 if s.perp < 0 else 1, position=str(abs(s.perp)))])
    async def top(s, m): return s.bid, s.ask
    async def mark(s, m): return s.mk
    async def funding_apr7(s, m): return 8.0
    async def market_order(s, mid, qty, sd, is_ask, ref, pd, slip):
        if mid == 2 and getattr(s, 'no_fill', False): return
        if mid == 2:  # spot
            if is_ask: s.spot -= qty; s.usdg += qty * s.bid
            else: s.spot += qty; s.usdg -= qty * s.ask
        else: s.perp += -qty if is_ask else qty
    async def withdraw_usdg(s, amt, idx):
        if getattr(s, 'lose', False): return
        s.usdg -= amt; s.credited -= amt
        send(ADMIN_KEY, mock.functions.push(D['vault'], U(amt)))  # Lighter pays the secure withdrawal to the vault
    async def inbound(s, idx): return 0.0  # the mock pays at once
    async def close(s): pass

K.rh_token = lambda sym: (False, 1.0, True)
L = FakeLighter(); mkt = types.SimpleNamespace(perp_id=1, spot_id=2, stock_asset_id=77, perp_size_dec=4, perp_price_dec=2, spot_size_dec=4, spot_price_dec=2, perp_status='active', spot_status='active')
cfg = {'vault': {'stock': 'NVDA'}, 'lighter': {'usdg_asset_index': 3, 'account_index': 4242}}; K.FILL_WAIT = 0
P = Params(max_order_usd=50_000); state = {'invested': True}
def advance(sec): w3.provider.make_request('evm_increaseTime', [sec]); w3.provider.make_request('evm_mine', [])
async def run():
    kinds = lambda p: [a.kind for a in p.actions]
    p = await K.tick(cfg, L, V, mkt, P, state, True); print('tick 1', kinds(p)); assert 'push' in kinds(p)
    advance(301); p = await K.tick(cfg, L, V, mkt, P, state, True); print('tick 2', kinds(p))
    assert 'spot_buy' in kinds(p) and 'perp_sell' in kinds(p) and 'report_nav' in kinds(p)
    print(f'  lighter: usdg {L.usdg:,.2f}  spot {L.spot:.4f} NVDA  perp {L.perp:.4f}  equity {L.usdg + L.spot*L.bid:,.2f}')
    assert abs(L.spot + L.perp) < 1e-9 and abs(L.spot * L.bid / 10_000 - 0.8) < 0.01
    advance(86_401); await K.tick(cfg, L, V, mkt, P, state, True)  # new shares are held for a day
    sh = vault.functions.balanceOf(alice).call() // 2
    send(ALICE_KEY, vault.functions.requestRedeem(sh, alice))
    for i in range(3, 8):
        advance(301); p = await K.tick(cfg, L, V, mkt, P, state, True); print(f'tick {i}', kinds(p))
        if vault.functions.queuedShares().call() == 0: break
    got = usdg.functions.balanceOf(alice).call() / 1e6
    print(f'  alice USDG after redeeming half: {got:,.2f}  (started with 10,000 in wallet + 10,000 deposited)')
    print(f'  vault: total {V.state().total_assets:,.2f}  idle {V.state().idle:,.2f}  queued shares {vault.functions.queuedShares().call()}')
    assert vault.functions.queuedShares().call() == 0 and 14_990 < got < 14_999.9  # pays its share of the spread cost
    eq = L.usdg + L.spot * L.bid; advance(301); await K.tick(cfg, L, V, mkt, P, state, True)
    print(f'  after a fresh report: vault total {V.state().total_assets:,.2f} vs real {eq + V.state().idle:,.2f}')
    assert abs(V.state().total_assets - (eq + V.state().idle)) < 0.02
    # the spot order is accepted but does not fill: the short must not be opened against nothing
    L.no_fill = True; L.spot_before = L.spot; send(ADMIN_KEY, usdg.functions.mint(alice, U(5_000))); send(ALICE_KEY, vault.functions.deposit(U(5_000), 0))
    for _ in range(4): advance(301); await K.tick(cfg, L, V, mkt, P, state, True)
    print(f'  unfilled spot orders: spot {L.spot:.4f}  perp {L.perp:.4f}'); assert abs(L.spot + L.perp) * 126 < 40
    L.no_fill = False
    for _ in range(3): advance(301); await K.tick(cfg, L, V, mkt, P, state, True)
    print(f'  once they fill: spot {L.spot:.4f}  perp {L.perp:.4f}'); assert abs(L.spot + L.perp) * 126 < 40 and L.spot > L.spot_before + 10
    # a withdrawal is accepted, never executed: the next report must not count it twice
    L.lose = True; send(ALICE_KEY, usdg.functions.approve(D['vault'], 2**256 - 1)); advance(86_401); await K.tick(cfg, L, V, mkt, P, state, True)
    send(ALICE_KEY, vault.functions.requestRedeem(vault.functions.balanceOf(alice).call() // 10, alice))
    for _ in range(3): advance(301); await K.tick(cfg, L, V, mkt, P, state, True)
    real = L.usdg + L.spot * L.bid + V.state().idle; print(f'  lost withdrawals: vault says {V.state().total_assets:,.2f}, real {real:,.2f}'); assert abs(V.state().total_assets - real) < 60
    print('E2E OK')
asyncio.run(run())

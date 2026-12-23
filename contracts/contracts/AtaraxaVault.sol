// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20, IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {ILighter} from "./interfaces/ILighter.sol";

/// @title AtaraxaVault
/// @notice One vault per stock. Takes USDG, holds it here until the keeper moves it into the vault's own Lighter
/// account on Robinhood Chain, where the keeper buys the stock token and shorts its perp. The vault contract is the
/// Lighter account's L1 owner, so secure withdrawals can only come back to this contract.
///
/// Value accounting, kept in three buckets:
///   idle            USDG held by this contract and owned by shareholders
///   lighterEquity   the Lighter account's equity in USDG, as last reported by the keeper
///   pendingInbound  USDG withdrawn on Lighter that has not been booked here yet
/// A report states the two outside buckets together, from Lighter's own records, so a withdrawal that was requested but
/// never executed cannot be counted in both. USDG sent here by strangers is ignored, except that settleInbound may book
/// it against money that is expected anyway.
///
/// Trust model: share prices depend on the keeper's report. A report may move the total by at most maxNavMoveBps, and the
/// share price by at most 10% in a day; anything larger freezes deposits and payouts until a guardian has checked it.
/// The admin appoints the keeper and guardians, and is a guardian itself, so whoever controls the admin controls the share
/// price. The admin can also move tokens other than USDG out of this contract, including stock tokens pulled home from
/// Lighter. Depositors must be told all of this.
///
/// What the code does rule out: pointing the vault at a different Lighter contract (the address is immutable, though Lighter
/// can upgrade the code behind it), any function that sends USDG somewhere other than Lighter or a redeemer's chosen
/// address, and an allowlist change that locks someone in: a delisted holder can still redeem to their own address. A
/// pause does stop new requests and payouts.
contract AtaraxaVault is ERC20, AccessControl, ReentrancyGuard {
    using SafeERC20 for IERC20;
    using Math for uint256;

    bytes32 public constant KEEPER_ROLE = keccak256("KEEPER_ROLE");
    bytes32 public constant GUARDIAN_ROLE = keccak256("GUARDIAN_ROLE");
    uint8 public constant ROUTE_PERP = 0;
    uint256 private constant BPS = 10_000;

    IERC20 public immutable asset; // USDG
    uint8 private immutable _assetDecimals;
    uint8 private constant OFFSET = 6; // virtual shares, against share-price inflation
    string public stock; // e.g. "NVDA"

    ILighter public immutable lighter;
    uint16 public immutable usdgAssetIndex; // read from Lighter at deployment, not typed in

    uint256 public idle;
    uint256 public lighterEquity;
    uint256 public pendingInbound;
    uint256 public lastReport; // timestamp of the last accepted equity report

    uint256 public depositCap; // max totalAssets after a deposit
    uint256 public minDeposit;
    uint256 public maxNavAge = 2 hours;
    uint256 public maxNavMoveBps = 300; // a keeper report may move equity by at most 3% of total assets
    uint256 public constant MIN_REPORT_GAP = 5 minutes;
    uint256 public constant MAX_DAY_MOVE_BPS = 1_000; // the share price may move 10% a day through reports; more needs a guardian
    uint256 public constant HOLD = 1 days;            // shares stay put for a day after a deposit, so nobody can visit for one good report
    uint256 public constant SELF_SERVE_DELAY = 3 days; // after this, anyone may pay an open request from idle USDG
    bool public navRefused;                           // a report was out of bounds: frozen until a guardian overrides
    uint256 private _anchorPrice;                     // share price at the start of the current day window
    uint256 private _anchorAt;
    mapping(address => uint256) public unlockAt;
    bool public allowlistEnabled = true;
    bool public depositsPaused;
    bool public withdrawalsPaused;
    mapping(address => bool) public allowed;

    struct Request { address owner; address receiver; uint128 shares; uint64 createdAt; uint8 state; } // 0 open, 1 paid, 2 cancelled
    Request[] public requests;
    mapping(address => uint256[]) private _requestIds;
    uint256 public queuedShares;

    event Deposited(address indexed owner, uint256 assets, uint256 shares);
    event RedeemRequested(uint256 indexed id, address indexed owner, address receiver, uint256 shares);
    event RedeemCancelled(uint256 indexed id);
    event RedeemPaid(uint256 indexed id, address indexed receiver, uint256 shares, uint256 assets);
    event NavReported(uint256 equity, uint256 inbound, uint256 previousTotal, address indexed by, bool overridden);
    event PushedToLighter(uint256 amount);
    event InboundExpected(uint256 amount);
    event InboundCancelled(uint256 amount);
    event InboundSettled(uint256 amount);
    event ApiKeyRegistered(uint8 apiKeyIndex);
    event L1WithdrawRequested(uint16 assetIndex, uint8 routeType, uint64 amount);
    event Swept(address indexed token, address indexed to, uint256 amount);
    event ParamsSet(uint256 depositCap, uint256 minDeposit, uint256 maxNavAge, uint256 maxNavMoveBps);
    event Paused(bool deposits, bool withdrawals);
    event AllowlistEnabled(bool on);
    event NavRefused(uint256 previous, uint256 proposed);
    event RedeemSkipped(uint256 indexed id);
    event SurplusBooked(uint256 amount);
    event AllowlistSet(address indexed who, bool ok);

    error NotAllowed();
    error PausedErr();
    error StaleNav();
    error CapExceeded();
    error TooSmall();
    error InboundChanged();
    error NotEnoughIdle(uint256 have, uint256 need);
    error BadRequest();
    error AccountNotSet();
    error TooSoon();
    error BadAsset();
    error Slippage(uint256 shares, uint256 minShares);

    /// Everything the app needs for one wallet, in one call. Every field is one 32-byte word, in this order.
    struct Status {
        uint256 totalAssets; uint256 totalShares; uint256 idle; uint256 lighterEquity; uint256 pendingInbound;
        uint256 lastReport; uint256 depositCap; uint256 minDeposit; uint256 queuedShares; uint256 queuedAssets;
        bool navFresh; bool depositsPaused; bool withdrawalsPaused; bool allowlistEnabled; bool userAllowed;
        uint256 userShares; uint256 userAssets; uint256 userCash; uint256 userAllowance; uint256 now_;
        uint256 userUnlockAt;
    }

    constructor(
        IERC20 asset_,
        string memory stock_,
        address admin,
        address keeper,
        address guardian,
        ILighter lighter_,
        uint256 depositCap_,
        uint256 minDeposit_
    ) ERC20(string.concat("Ataraxa ", stock_, " vault share"), string.concat("ax", stock_)) {
        asset = asset_;
        _assetDecimals = IERC20Metadata(address(asset_)).decimals();
        stock = stock_;
        lighter = lighter_;
        uint16 idx = lighter_.tokenToAssetIndex(address(asset_));
        if (idx == 0) revert BadAsset(); // this Lighter does not list the token: one of the two addresses is wrong
        usdgAssetIndex = idx;
        depositCap = depositCap_;
        minDeposit = minDeposit_;
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(KEEPER_ROLE, keeper);
        _grantRole(GUARDIAN_ROLE, guardian);
        _grantRole(GUARDIAN_ROLE, admin);
    }

    // ---------------------------------------------------------------- views

    function decimals() public view override returns (uint8) { return _assetDecimals + OFFSET; }

    function totalAssets() public view returns (uint256) { return idle + lighterEquity + pendingInbound; }

    /// Reports matter only while value sits outside this contract. A refused report freezes it either way.
    function navFresh() public view returns (bool) {
        if (navRefused) return false;
        if (lighterEquity == 0 && pendingInbound == 0) return true;
        return block.timestamp - lastReport <= maxNavAge;
    }

    function convertToShares(uint256 assets) public view returns (uint256) {
        return assets.mulDiv(totalSupply() + 10 ** OFFSET, totalAssets() + 1, Math.Rounding.Floor);
    }

    function convertToAssets(uint256 shares) public view returns (uint256) {
        return shares.mulDiv(totalAssets() + 1, totalSupply() + 10 ** OFFSET, Math.Rounding.Floor);
    }

    /// USDG owed to open redemption requests at today's price; the keeper must keep this much idle.
    function queuedAssets() public view returns (uint256) { return convertToAssets(queuedShares); }

    function requestCount() external view returns (uint256) { return requests.length; }

    function requestIdsOf(address owner) external view returns (uint256[] memory) { return _requestIds[owner]; }

    /// The vault's own Lighter account, created by its first deposit. Zero until then.
    function lighterAccountIndex() public view returns (uint48) { return lighter.addressToAccountIndex(address(this)); }

    function status(address who) external view returns (Status memory s) {
        s.totalAssets = totalAssets(); s.totalShares = totalSupply(); s.idle = idle; s.lighterEquity = lighterEquity;
        s.pendingInbound = pendingInbound; s.lastReport = lastReport; s.depositCap = depositCap; s.minDeposit = minDeposit;
        s.queuedShares = queuedShares; s.queuedAssets = queuedAssets(); s.navFresh = navFresh();
        s.depositsPaused = depositsPaused; s.withdrawalsPaused = withdrawalsPaused; s.allowlistEnabled = allowlistEnabled;
        s.userAllowed = !allowlistEnabled || allowed[who];
        s.userShares = balanceOf(who); s.userAssets = convertToAssets(s.userShares);
        s.userCash = asset.balanceOf(who); s.userAllowance = asset.allowance(who, address(this)); s.now_ = block.timestamp;
        s.userUnlockAt = unlockAt[who];
    }

    // ---------------------------------------------------------------- depositors

    /// Shares go to the caller. `minShares` protects them if a new report lands between signing and mining.
    function deposit(uint256 assets, uint256 minShares) external nonReentrant returns (uint256 shares) {
        if (depositsPaused) revert PausedErr();
        if (allowlistEnabled && !allowed[msg.sender]) revert NotAllowed();
        if (!navFresh()) revert StaleNav();
        if (assets < minDeposit || assets == 0) revert TooSmall();
        if (totalAssets() + assets > depositCap) revert CapExceeded();
        shares = convertToShares(assets);
        if (shares == 0) revert TooSmall();
        if (shares < minShares) revert Slippage(shares, minShares);
        unlockAt[msg.sender] = block.timestamp + HOLD;
        asset.safeTransferFrom(msg.sender, address(this), assets);
        idle += assets;
        _mint(msg.sender, shares);
        emit Deposited(msg.sender, assets, shares);
    }

    /// Locks shares in the vault until the keeper has the USDG ready; priced when paid, not when requested.
    function requestRedeem(uint256 shares, address receiver) external nonReentrant returns (uint256 id) {
        if (withdrawalsPaused) revert PausedErr();
        if (block.timestamp < unlockAt[msg.sender]) revert TooSoon();
        if (receiver == address(0) || receiver == address(this)) revert BadRequest();
        if (shares == 0 || shares > type(uint128).max) revert TooSmall();
        if (shares != balanceOf(msg.sender) && convertToAssets(shares) < minDeposit) revert TooSmall(); // no dust in the queue
        if (allowlistEnabled && !allowed[receiver] && receiver != msg.sender) revert NotAllowed(); // leaving is always possible
        super._update(msg.sender, address(this), shares);
        queuedShares += shares;
        id = requests.length;
        requests.push(Request(msg.sender, receiver, uint128(shares), uint64(block.timestamp), 0));
        _requestIds[msg.sender].push(id);
        emit RedeemRequested(id, msg.sender, receiver, shares);
    }

    function cancelRedeem(uint256 id) external nonReentrant {
        Request storage r = requests[id];
        if (r.owner != msg.sender || r.state != 0) revert BadRequest();
        r.state = 2;
        queuedShares -= r.shares;
        _transfer(address(this), r.owner, r.shares);
        emit RedeemCancelled(id);
    }

    /// Share transfers between holders: not during the hold, not to this contract (requestRedeem is the way in), and only to
    /// allowlisted wallets while the allowlist is on. Mints, burns and the queue pass straight through.
    function _update(address from, address to, uint256 value) internal override {
        if (from != address(0) && to != address(0) && from != address(this)) {
            if (to == address(this)) revert NotAllowed();
            if (allowlistEnabled && !allowed[to]) revert NotAllowed();
            if (block.timestamp < unlockAt[from]) revert TooSoon();
        }
        super._update(from, to, value);
    }

    // ---------------------------------------------------------------- keeper

    /// Pays open requests from idle USDG at the current price. The keeper does this all day; the admin can too, and once a
    /// request is three days old anyone can. A request that cannot be paid (not enough idle, or the receiver is frozen by
    /// USDG or no longer allowed) is skipped, so it cannot hold up the others.
    function fulfillRedeems(uint256[] calldata ids) external nonReentrant {
        bool staff = hasRole(KEEPER_ROLE, msg.sender) || hasRole(DEFAULT_ADMIN_ROLE, msg.sender);
        if (withdrawalsPaused) revert PausedErr();
        if (!navFresh()) revert StaleNav();
        for (uint256 i; i < ids.length; ++i) {
            Request storage r = requests[ids[i]];
            if (r.state != 0) continue;
            if (!staff && block.timestamp < r.createdAt + SELF_SERVE_DELAY) revert NotAllowed();
            uint256 assets = convertToAssets(r.shares);
            bool blocked = allowlistEnabled && !allowed[r.receiver] && r.receiver != r.owner;
            if (blocked || assets > idle || !asset.trySafeTransfer(r.receiver, assets)) { emit RedeemSkipped(ids[i]); continue; }
            r.state = 1;
            queuedShares -= r.shares;
            idle -= assets;
            _burn(address(this), r.shares);
            emit RedeemPaid(ids[i], r.receiver, r.shares, assets);
        }
    }

    /// Reports what sits outside this contract, from Lighter's own records: `equity` is the account's equity (USDG, stock
    /// tokens at market, perp profit) and `inbound` is USDG withdrawn there and still on its way. `inboundSeen` is this
    /// contract's pendingInbound when the keeper looked; if it changed since, the report is stale and reverts.
    /// A report out of bounds is not applied: it freezes deposits and payouts until a guardian has checked.
    function reportNav(uint256 equity, uint256 inbound, uint256 inboundSeen) external onlyRole(KEEPER_ROLE) {
        if (block.timestamp < lastReport + MIN_REPORT_GAP) revert TooSoon();
        if (pendingInbound != inboundSeen) revert InboundChanged();
        uint256 prev = lighterEquity + pendingInbound;
        uint256 next = equity + inbound;
        if (block.timestamp >= _anchorAt + 1 days) (_anchorAt, _anchorPrice) = (block.timestamp, _price(prev));
        uint256 move = next > prev ? next - prev : prev - next;
        uint256 price = _price(next);
        uint256 day = price > _anchorPrice ? price - _anchorPrice : _anchorPrice - price;
        if (move > (totalAssets() * maxNavMoveBps) / BPS || day > (_anchorPrice * MAX_DAY_MOVE_BPS) / BPS) {
            navRefused = true;
            emit NavRefused(prev, next);
            return;
        }
        _setNav(equity, inbound, false);
    }

    /// A guardian sets the true numbers after checking them against Lighter directly, and lifts a freeze.
    function overrideNav(uint256 equity, uint256 inbound, uint256 inboundSeen) external onlyRole(GUARDIAN_ROLE) {
        if (pendingInbound != inboundSeen) revert InboundChanged();
        navRefused = false;
        _setNav(equity, inbound, true);
        (_anchorAt, _anchorPrice) = (block.timestamp, _price(equity + inbound));
    }

    function _price(uint256 outside) private view returns (uint256) {
        return (idle + outside + 1).mulDiv(1e24, totalSupply() + 10 ** OFFSET);
    }

    function _setNav(uint256 equity, uint256 inbound, bool overridden) private {
        emit NavReported(equity, inbound, lighterEquity + pendingInbound, msg.sender, overridden);
        lighterEquity = equity;
        pendingInbound = inbound;
        lastReport = block.timestamp;
    }

    /// Moves idle USDG into the vault's Lighter perps account. Never touches USDG owed to the redemption queue.
    function pushToLighter(uint256 amount) external nonReentrant onlyRole(KEEPER_ROLE) {
        if (depositsPaused) revert PausedErr();
        uint256 owed = queuedAssets();
        if (idle < amount + owed) revert NotEnoughIdle(idle, amount + owed);
        idle -= amount;
        lighterEquity += amount;
        asset.forceApprove(address(lighter), amount);
        lighter.deposit(address(this), usdgAssetIndex, ROUTE_PERP, amount);
        asset.forceApprove(address(lighter), 0);
        emit PushedToLighter(amount);
    }

    /// Called just before the keeper signs a secure withdrawal on Lighter: moves the amount from equity to inbound. If the
    /// withdrawal then fails, cancelExpected or the next report puts it back.
    function expectFromLighter(uint256 amount) external onlyKeeperOrGuardian {
        if (amount > lighterEquity) revert NotEnoughIdle(lighterEquity, amount);
        _expect(amount);
    }

    function _expect(uint256 amount) private {
        lighterEquity -= amount;
        pendingInbound += amount;
        emit InboundExpected(amount);
    }

    modifier onlyKeeperOrGuardian() {
        if (!hasRole(KEEPER_ROLE, msg.sender) && !hasRole(GUARDIAN_ROLE, msg.sender)) revert NotAllowed();
        _;
    }

    /// Undo an expectation if the withdrawal on Lighter failed. Capped, because a stranger can settle a few units early.
    function cancelExpected(uint256 amount) external onlyKeeperOrGuardian {
        if (amount > pendingInbound) amount = pendingInbound;
        pendingInbound -= amount;
        lighterEquity += amount;
        emit InboundCancelled(amount);
    }

    /// Books USDG that arrived from Lighter, up to what was expected. Anyone may call it.
    function settleInbound() external nonReentrant returns (uint256) { return _settle(); }

    function _settle() private returns (uint256 take) {
        uint256 bal = asset.balanceOf(address(this));
        uint256 unbooked = bal > idle ? bal - idle : 0;
        take = unbooked < pendingInbound ? unbooked : pendingInbound;
        if (take == 0) return 0;
        pendingInbound -= take;
        idle += take;
        emit InboundSettled(take);
    }

    /// Claims a processed secure withdrawal that Lighter has not pushed yet, then books it. Anyone may call it.
    function claimFromLighter() external nonReentrant returns (uint256) {
        uint128 amount = lighter.getPendingBalance(address(this), usdgAssetIndex);
        if (amount > 0) lighter.withdrawPendingBalance(address(this), usdgAssetIndex, amount);
        return _settle();
    }

    /// Books USDG that is really here but belongs to no bucket, for example the proceeds of stock tokens the team sold after
    /// an emergency. It can only add value that exists.
    function bookSurplus() external nonReentrant onlyRole(GUARDIAN_ROLE) {
        uint256 extra = asset.balanceOf(address(this)) - idle;
        idle += extra;
        emit SurplusBooked(extra);
    }

    // ---------------------------------------------------------------- admin (team multisig)

    /// Registers the keeper's trading key on the vault's Lighter account. The key can trade, and its secure withdrawals can
    /// only come back to this contract. Bad trades still lose money, and Lighter offers other actions to API keys
    /// (sub-accounts, pools): what a vault-owned account allows has to be checked on testnet.
    function registerApiKey(uint8 apiKeyIndex, bytes calldata pubKey) external onlyRole(DEFAULT_ADMIN_ROLE) {
        uint48 account = lighterAccountIndex();
        if (account == 0) revert AccountNotSet();
        lighter.changePubKey(account, apiKeyIndex, pubKey);
        emit ApiKeyRegistered(apiKeyIndex);
    }

    /// Escape hatch: secure withdrawal requested on-chain, without the keeper or Lighter's API.
    /// Funds can only come back to this contract. USDG moves from equity to inbound here. For any other asset the value
    /// leaves Lighter as a token this contract cannot price, so everything freezes: sell the tokens, return the USDG,
    /// bookSurplus, then overrideNav with what is left on Lighter, then unpause.
    function l1Withdraw(uint16 assetIndex, uint8 routeType, uint64 amount) external onlyRole(GUARDIAN_ROLE) {
        uint48 account = lighterAccountIndex();
        if (account == 0) revert AccountNotSet();
        if (assetIndex == usdgAssetIndex) {
            _expect(amount < lighterEquity ? amount : lighterEquity);
        } else {
            navRefused = true;
            depositsPaused = true;
            emit Paused(depositsPaused, withdrawalsPaused);
        }
        lighter.withdraw(account, assetIndex, routeType, amount);
        emit L1WithdrawRequested(assetIndex, routeType, amount);
    }

    /// Moves a token other than USDG to any address, for example stock tokens pulled out with l1Withdraw so they can be sold.
    /// This is real power over depositors' value: the admin must be a multisig, and depositors must know.
    function sweep(IERC20 token, address to, uint256 amount) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (address(token) == address(asset) || address(token) == address(this)) revert NotAllowed();
        token.safeTransfer(to, amount);
        emit Swept(address(token), to, amount);
    }

    function setParams(uint256 cap, uint256 minDep, uint256 navAge, uint256 moveBps) external onlyRole(DEFAULT_ADMIN_ROLE) {
        require(navAge >= 10 minutes && navAge <= 1 days && moveBps <= 500, "bounds");
        depositCap = cap;
        minDeposit = minDep;
        maxNavAge = navAge;
        maxNavMoveBps = moveBps;
        emit ParamsSet(cap, minDep, navAge, moveBps);
    }

    function setAllowed(address[] calldata who, bool ok) external onlyRole(DEFAULT_ADMIN_ROLE) {
        for (uint256 i; i < who.length; ++i) { allowed[who[i]] = ok; emit AllowlistSet(who[i], ok); }
    }

    function setAllowlistEnabled(bool on) external onlyRole(DEFAULT_ADMIN_ROLE) { allowlistEnabled = on; emit AllowlistEnabled(on); }

    /// Guardians can only pause; unpausing needs the admin.
    function pause(bool deposits, bool withdrawals) external onlyRole(GUARDIAN_ROLE) {
        if (deposits) depositsPaused = true;
        if (withdrawals) withdrawalsPaused = true;
        emit Paused(depositsPaused, withdrawalsPaused);
    }

    function unpause(bool deposits, bool withdrawals) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (deposits) depositsPaused = false;
        if (withdrawals) withdrawalsPaused = false;
        emit Paused(depositsPaused, withdrawalsPaused);
    }
}

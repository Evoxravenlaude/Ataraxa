// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/// Test-only stand-ins. Never deploy these anywhere real.
contract MockUSDG is ERC20 {
    constructor() ERC20("Mock USDG", "mUSDG") {}
    function decimals() public pure override returns (uint8) { return 6; }
    function mint(address to, uint256 amount) external { _mint(to, amount); }
    mapping(address => bool) public frozen; // the real USDG can freeze an address
    function freeze(address who, bool on) external { frozen[who] = on; }
    function _update(address from, address to, uint256 value) internal override { require(!frozen[from] && !frozen[to], "frozen"); super._update(from, to, value); }
}

contract MockLighter {
    IERC20 public usdg;
    mapping(address => uint256) public credited;
    mapping(address => uint256) public pending;
    bytes public lastPubKey; uint8 public lastKeyIndex; uint48 public lastAccount; address public lastCaller;
    uint64 public lastWithdrawAmount;
    mapping(address => uint48) public addressToAccountIndex; uint48 private nextAccount = 4242;
    constructor(IERC20 usdg_) { usdg = usdg_; }
    function tokenToAssetIndex(address token) external view returns (uint16) { return token == address(usdg) ? 3 : 0; }
    function getPendingBalance(address owner, uint16) external view returns (uint128) { return uint128(pending[owner]); }
    function deposit(address _to, uint16, uint8 _routeType, uint256 _amount) external payable {
        require(_routeType == 0, "perps route only for USDG");
        usdg.transferFrom(msg.sender, address(this), _amount);
        credited[_to] += _amount;
        if (addressToAccountIndex[_to] == 0) addressToAccountIndex[_to] = nextAccount++;
    }
    function withdrawPendingBalance(address _owner, uint16, uint128 _amount) external {
        require(pending[_owner] >= _amount, "no pending");
        pending[_owner] -= _amount; usdg.transfer(_owner, _amount);
    }
    function changePubKey(uint48 accountIndex, uint8 apiKeyIndex, bytes calldata pubKey) external {
        lastCaller = msg.sender; lastAccount = accountIndex; lastKeyIndex = apiKeyIndex; lastPubKey = pubKey;
    }
    function withdraw(uint48 accountIndex, uint16, uint8, uint64 amount) external { lastCaller = msg.sender; lastAccount = accountIndex; lastWithdrawAmount = amount; }
    // test helpers: simulate a processed secure withdrawal, pushed by Lighter or left pending
    function push(address to, uint256 amount) external { usdg.transfer(to, amount); }
    function leavePending(address to, uint256 amount) external { pending[to] += amount; }
}

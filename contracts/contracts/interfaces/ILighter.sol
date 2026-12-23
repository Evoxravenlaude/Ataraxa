// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// Lighter's L1 contract on Robinhood Chain (chain id 4663): 0x94bAB9693Ba2f6358507eFfcbd372b0660AFfF9d, a verified
/// EIP-1967 proxy to ZkLighter. Every function below was matched against that verified source on 23 Dec 2026, and all
/// of them live on this one address (there is no separate messaging contract here, unlike Lighter on Ethereum).
interface ILighter {
    /// Credits `_amount` of asset `_assetIndex` to the Lighter account owned by `_to` (creating it on first deposit).
    /// Route 0 = perps, 1 = spot.
    function deposit(address _to, uint16 _assetIndex, uint8 _routeType, uint256 _amount) external payable;
    /// Pays out a processed secure withdrawal that Lighter has not already pushed to `_owner`.
    function withdrawPendingBalance(address _owner, uint16 _assetIndex, uint128 _amount) external;
    /// Registers an API key for `_accountIndex` at slot `_apiKeyIndex`. Must come from the account's L1 owner.
    function changePubKey(uint48 _accountIndex, uint8 _apiKeyIndex, bytes calldata _pubKey) external;
    /// Secure withdrawal requested on L1, back to the owner's address. Works without the keeper or the API.
    function withdraw(uint48 _accountIndex, uint16 _assetIndex, uint8 _routeType, uint64 _baseAmount) external;

    function addressToAccountIndex(address _owner) external view returns (uint48);
    function getPendingBalance(address _owner, uint16 _assetIndex) external view returns (uint128);
    function tokenToAssetIndex(address _token) external view returns (uint16);
}

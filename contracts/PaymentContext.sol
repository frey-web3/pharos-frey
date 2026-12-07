// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice PLACEHOLDER for the Pharos native PaymentContext.
///
/// The official interface has 8 fields and ships with the challenge
/// Quickstart after registration. The field names/order below are our
/// assumption (payer, target, selector, value, gasLimit, maxFeePerGas,
/// payerData, nonce) and MUST be replaced with the official definition
/// before deploying to Atlantic Testnet.
struct PaymentContext {
    address payer;
    address target;
    bytes4 selector;
    uint256 value;
    uint256 gasLimit;
    uint256 maxFeePerGas;
    bytes payerData;
    uint256 nonce;
}

interface ISponsorPolicy {
    function willPay(PaymentContext calldata ctx) external returns (bool);
}

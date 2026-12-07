// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {PaymentContext} from "./PaymentContext.sol";

/// @title QuotaGuardPolicy
/// @notice Reference `willPay` sponsorship policy that protects a sponsor
/// budget against unauthorized use and quota draining.
///
/// Guards:
///  - allowlist of (target contract, function selector)
///  - per-call gas cap (on Pharos the fee is charged by gas_limit at inclusion)
///  - per-account quota
///  - rate limit (calls per rolling window)
///  - pause switch
///
/// Rejected requests never consume quota: every check runs before any
/// accounting, and the accounting is only updated on approval.
contract QuotaGuardPolicy {
    address public owner;
    bool public paused;

    uint256 public maxGasPerCall = 500_000;
    uint256 public rateLimitWindow = 60;
    uint256 public rateLimitCalls = 10;

    /// target => selector => allowed
    mapping(address => mapping(bytes4 => bool)) public allowedCall;

    /// payer => sponsored quota (charged by gas limit, mirroring Pharos fees)
    mapping(address => uint256) public quotaLimit;
    mapping(address => uint256) public quotaUsed;
    mapping(address => uint256) public windowStart;
    mapping(address => uint256) public callsInWindow;

    error NotOwner();
    error ZeroAddress();

    event CallAllowed(
        address indexed payer,
        address indexed target,
        bytes4 indexed selector,
        uint256 gasLimit,
        uint256 quotaUsedAfter
    );
    event CallRejected(
        address indexed payer,
        address indexed target,
        bytes4 indexed selector,
        string reason
    );
    event QuotaChanged(address indexed account, uint256 limit);
    event AllowlistChanged(address indexed target, bytes4 indexed selector, bool allowed);

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    constructor() {
        owner = msg.sender;
    }

    // --- admin -----------------------------------------------------------

    function setAllowedCall(address target, bytes4 selector, bool allowed) external onlyOwner {
        if (target == address(0)) revert ZeroAddress();
        allowedCall[target][selector] = allowed;
        emit AllowlistChanged(target, selector, allowed);
    }

    function setQuota(address account, uint256 limit) external onlyOwner {
        if (account == address(0)) revert ZeroAddress();
        quotaLimit[account] = limit;
        emit QuotaChanged(account, limit);
    }

    function setMaxGasPerCall(uint256 gas) external onlyOwner {
        maxGasPerCall = gas;
    }

    function setRateLimit(uint256 window, uint256 calls) external onlyOwner {
        rateLimitWindow = window;
        rateLimitCalls = calls;
    }

    function setPaused(bool value) external onlyOwner {
        paused = value;
    }

    function resetUsage(address account) external onlyOwner {
        quotaUsed[account] = 0;
        windowStart[account] = 0;
        callsInWindow[account] = 0;
    }

    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert ZeroAddress();
        owner = newOwner;
    }

    // --- sponsorship policy ----------------------------------------------

    /// @notice Called by the protocol to decide whether this sponsor pays.
    /// @dev Mutates quota only when the request is approved.
    function willPay(PaymentContext calldata ctx) external returns (bool) {
        (bool ok, string memory reason) = _check(ctx);
        if (!ok) {
            emit CallRejected(ctx.payer, ctx.target, ctx.selector, reason);
            return false;
        }

        quotaUsed[ctx.payer] += ctx.gasLimit;
        if (block.timestamp >= windowStart[ctx.payer] + rateLimitWindow) {
            windowStart[ctx.payer] = block.timestamp;
            callsInWindow[ctx.payer] = 0;
        }
        callsInWindow[ctx.payer] += 1;
        emit CallAllowed(
            ctx.payer,
            ctx.target,
            ctx.selector,
            ctx.gasLimit,
            quotaUsed[ctx.payer]
        );
        return true;
    }

    /// @notice Read-only dry run used by the gasless-doctor preflight CLI.
    function quote(
        PaymentContext calldata ctx
    ) external view returns (bool ok, string memory reason, uint256 remaining) {
        uint256 used = quotaUsed[ctx.payer];
        remaining = quotaLimit[ctx.payer] > used ? quotaLimit[ctx.payer] - used : 0;
        (ok, reason) = _check(ctx);
    }

    function _check(
        PaymentContext calldata ctx
    ) internal view returns (bool ok, string memory reason) {
        if (paused) return (false, "paused");
        if (!allowedCall[ctx.target][ctx.selector]) {
            return (false, "target/selector not allowed");
        }
        if (ctx.value != 0) return (false, "nonzero value");
        if (ctx.gasLimit == 0 || ctx.gasLimit > maxGasPerCall) {
            return (false, "gas limit above cap");
        }
        if (quotaUsed[ctx.payer] + ctx.gasLimit > quotaLimit[ctx.payer]) {
            return (false, "quota exhausted");
        }
        uint256 calls = block.timestamp >= windowStart[ctx.payer] + rateLimitWindow
            ? 0
            : callsInWindow[ctx.payer];
        if (calls >= rateLimitCalls) return (false, "rate limited");
        return (true, "");
    }
}

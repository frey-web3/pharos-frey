// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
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
///  - optional EIP-712 authorization voucher carried in `payerData`
///  - pause switch
///
/// Rejected requests never consume quota: every check runs before any
/// accounting, and the accounting is only updated on approval.
contract QuotaGuardPolicy is EIP712 {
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

    /// Off-chain authorizer for vouchers (set by the owner).
    address public voucherSigner;
    bool public requireVoucher;
    /// payer => voucher nonce => used
    mapping(address => mapping(uint256 => bool)) public voucherUsed;

    /// @notice Authorization voucher signed off-chain and appended to
    /// `payerData` as abi.encode(voucher) ++ 65-byte signature.
    struct SponsorshipVoucher {
        address payer;
        address target;
        bytes4 selector;
        uint256 maxGasLimit;
        uint256 nonce;
        uint256 validUntil;
    }

    bytes32 public constant VOUCHER_TYPEHASH =
        keccak256(
            "SponsorshipVoucher(address payer,address target,bytes4 selector,uint256 maxGasLimit,uint256 nonce,uint256 validUntil)"
        );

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
    event VoucherSettingsChanged(address indexed signer, bool required);

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    constructor() EIP712("QuotaGuardPolicy", "1") {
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

    function setVoucherSettings(address signer, bool required) external onlyOwner {
        if (required && signer == address(0)) revert ZeroAddress();
        voucherSigner = signer;
        requireVoucher = required;
        emit VoucherSettingsChanged(signer, required);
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
    /// @dev Mutates quota/nonce only when the request is approved.
    function willPay(PaymentContext calldata ctx) external returns (bool) {
        (bool ok, string memory reason, uint256 voucherNonce) = _check(ctx);
        if (!ok) {
            emit CallRejected(ctx.payer, ctx.target, ctx.selector, reason);
            return false;
        }

        if (requireVoucher) {
            voucherUsed[ctx.payer][voucherNonce] = true;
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
        (ok, reason, ) = _check(ctx);
    }

    function _check(
        PaymentContext calldata ctx
    ) internal view returns (bool ok, string memory reason, uint256 voucherNonce) {
        if (paused) return (false, "paused", 0);
        if (!allowedCall[ctx.target][ctx.selector]) {
            return (false, "target/selector not allowed", 0);
        }
        if (ctx.value != 0) return (false, "nonzero value", 0);
        if (ctx.gasLimit == 0 || ctx.gasLimit > maxGasPerCall) {
            return (false, "gas limit above cap", 0);
        }

        if (requireVoucher) {
            (bool vOk, string memory vReason, uint256 nonce) = _checkVoucher(ctx);
            if (!vOk) return (false, vReason, 0);
            voucherNonce = nonce;
        }

        if (quotaUsed[ctx.payer] + ctx.gasLimit > quotaLimit[ctx.payer]) {
            return (false, "quota exhausted", 0);
        }
        uint256 calls = block.timestamp >= windowStart[ctx.payer] + rateLimitWindow
            ? 0
            : callsInWindow[ctx.payer];
        if (calls >= rateLimitCalls) return (false, "rate limited", 0);

        return (true, "", voucherNonce);
    }

    function _checkVoucher(
        PaymentContext calldata ctx
    ) internal view returns (bool ok, string memory reason, uint256 nonce) {
        bytes memory payload = ctx.payerData;
        if (payload.length != 257) return (false, "voucher payload malformed", 0);

        SponsorshipVoucher memory v = abi.decode(payload, (SponsorshipVoucher));

        if (v.payer != ctx.payer) return (false, "voucher payer mismatch", 0);
        if (v.target != ctx.target) return (false, "voucher target mismatch", 0);
        if (v.selector != ctx.selector) return (false, "voucher selector mismatch", 0);
        if (ctx.gasLimit > v.maxGasLimit) return (false, "voucher gas limit", 0);
        if (block.timestamp > v.validUntil) return (false, "voucher expired", 0);
        if (voucherUsed[v.payer][v.nonce]) return (false, "voucher replayed", 0);

        bytes memory sig = new bytes(65);
        for (uint256 i = 0; i < 65; i++) {
            sig[i] = payload[192 + i];
        }

        bytes32 digest = _hashTypedDataV4(
            keccak256(
                abi.encode(
                    VOUCHER_TYPEHASH,
                    v.payer,
                    v.target,
                    v.selector,
                    v.maxGasLimit,
                    v.nonce,
                    v.validUntil
                )
            )
        );
        (address signer, ECDSA.RecoverError err, ) = ECDSA.tryRecover(digest, sig);
        if (err != ECDSA.RecoverError.NoError || signer != voucherSigner) {
            return (false, "voucher signer", 0);
        }

        return (true, "", v.nonce);
    }
}

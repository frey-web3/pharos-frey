// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {ISponsor} from "./ISponsor.sol";

/// @title QuotaGuardPolicy
/// @notice Reference `willPay` sponsorship policy that protects a sponsor
/// budget against unauthorized use and quota draining.
///
/// Guards:
///  - sender identity: `ctx.sender == msg.sender`
///  - exactly one call per sponsored transaction
///  - allowlist of (target contract, function selector)
///  - zero call value
///  - per-call gas cap
///  - per-sender quota reserved as `gasLimit * maxFeePerGas`
///  - per-sender call count cap
///  - optional EIP-712 authorization voucher carried in `payerData`
///  - pause switch
///
/// Deterministic by design: no `block.timestamp`, `block.number`, no external
/// calls. Rejected requests never consume quota, and the node rolls back the
/// whole frame on a decline anyway.
contract QuotaGuardPolicy is ISponsor, EIP712 {
    address public owner;
    bool public paused;

    uint64 public maxGasPerCall = 500_000;
    /// 0 = unlimited.
    uint256 public maxCallsPerSender;

    /// target => selector => allowed
    mapping(address => mapping(bytes4 => bool)) public allowedCall;

    /// per-sender quota, in wei of reserved gas cost (gasLimit * maxFeePerGas)
    mapping(address => uint256) public quotaLimit;
    mapping(address => uint256) public quotaUsed;
    mapping(address => uint256) public callsUsed;

    /// Off-chain authorizer for vouchers (set by the owner).
    address public voucherSigner;
    bool public requireVoucher;
    /// sender => voucher nonce => used
    mapping(address => mapping(uint256 => bool)) public voucherUsed;

    /// @notice Authorization voucher signed off-chain and appended to
    /// `payerData` as abi.encode(voucher) ++ 65-byte signature.
    struct SponsorshipVoucher {
        address sender;
        address target;
        bytes4 selector;
        uint256 maxGasLimit;
        uint256 maxFeePerGas;
        uint256 nonce;
    }

    bytes32 public constant VOUCHER_TYPEHASH =
        keccak256(
            "SponsorshipVoucher(address sender,address target,bytes4 selector,uint256 maxGasLimit,uint256 maxFeePerGas,uint256 nonce)"
        );

    error NotOwner();
    error ZeroAddress();

    event CallAllowed(
        address indexed sender,
        address indexed target,
        bytes4 indexed selector,
        uint64 gasLimit,
        uint256 reservedWei,
        uint256 quotaUsedAfter
    );
    event CallRejected(address indexed sender, string reason);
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

    function setQuota(address account, uint256 limitWei) external onlyOwner {
        if (account == address(0)) revert ZeroAddress();
        quotaLimit[account] = limitWei;
        emit QuotaChanged(account, limitWei);
    }

    function setMaxGasPerCall(uint64 gas) external onlyOwner {
        maxGasPerCall = gas;
    }

    function setMaxCallsPerSender(uint256 calls) external onlyOwner {
        maxCallsPerSender = calls;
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
        callsUsed[account] = 0;
    }

    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert ZeroAddress();
        owner = newOwner;
    }

    // --- sponsorship policy ----------------------------------------------

    /// @notice Called by the node as the real sender before the target call.
    /// @dev Writes are kept only when this returns canonical `true`.
    function willPay(PaymentContext calldata ctx) external override returns (bool) {
        (bool ok, string memory reason, uint256 voucherNonce) = _check(ctx);
        if (!ok) {
            emit CallRejected(ctx.sender, reason);
            return false;
        }

        if (requireVoucher) {
            voucherUsed[ctx.sender][voucherNonce] = true;
        }
        uint256 reserved = uint256(ctx.gasLimit) * ctx.maxFeePerGas;
        quotaUsed[ctx.sender] += reserved;
        callsUsed[ctx.sender] += 1;

        emit CallAllowed(
            ctx.sender,
            ctx.calls[0].to,
            _selector(ctx.calls[0].data),
            ctx.gasLimit,
            reserved,
            quotaUsed[ctx.sender]
        );
        return true;
    }

    /// @notice Read-only dry run used by the gasless-doctor preflight CLI.
    function quote(
        PaymentContext calldata ctx
    ) external view returns (bool ok, string memory reason, uint256 remaining) {
        uint256 used = quotaUsed[ctx.sender];
        remaining = quotaLimit[ctx.sender] > used ? quotaLimit[ctx.sender] - used : 0;
        (ok, reason, ) = _check(ctx);
    }

    function _check(
        PaymentContext calldata ctx
    ) internal view returns (bool ok, string memory reason, uint256 voucherNonce) {
        if (ctx.sender != msg.sender) return (false, "sender mismatch", 0);
        if (paused) return (false, "paused", 0);
        if (ctx.calls.length != 1) return (false, "exactly one call required", 0);

        Call calldata call = ctx.calls[0];
        bytes4 selector = _selector(call.data);

        if (!allowedCall[call.to][selector]) {
            return (false, "target/selector not allowed", 0);
        }
        if (call.value != 0) return (false, "nonzero value", 0);
        if (ctx.gasLimit == 0 || ctx.gasLimit > maxGasPerCall) {
            return (false, "gas limit above cap", 0);
        }

        if (requireVoucher) {
            (bool vOk, string memory vReason, uint256 nonce) = _checkVoucher(ctx, call, selector);
            if (!vOk) return (false, vReason, 0);
            voucherNonce = nonce;
        }

        uint256 reserved = uint256(ctx.gasLimit) * ctx.maxFeePerGas;
        if (quotaUsed[ctx.sender] + reserved > quotaLimit[ctx.sender]) {
            return (false, "quota exhausted", 0);
        }
        if (maxCallsPerSender != 0 && callsUsed[ctx.sender] + 1 > maxCallsPerSender) {
            return (false, "call count limit", 0);
        }
        return (true, "", voucherNonce);
    }

    function _checkVoucher(
        PaymentContext calldata ctx,
        Call calldata call,
        bytes4 selector
    ) internal view returns (bool ok, string memory reason, uint256 nonce) {
        bytes memory payload = ctx.payerData;
        if (payload.length != 257) return (false, "voucher payload malformed", 0);

        SponsorshipVoucher memory v = abi.decode(payload, (SponsorshipVoucher));

        if (v.sender != ctx.sender) return (false, "voucher sender mismatch", 0);
        if (v.target != call.to) return (false, "voucher target mismatch", 0);
        if (v.selector != selector) return (false, "voucher selector mismatch", 0);
        if (ctx.gasLimit > v.maxGasLimit) return (false, "voucher gas limit", 0);
        if (ctx.maxFeePerGas > v.maxFeePerGas) return (false, "voucher max fee", 0);
        if (voucherUsed[v.sender][v.nonce]) return (false, "voucher replayed", 0);

        bytes memory sig = new bytes(65);
        for (uint256 i = 0; i < 65; i++) {
            sig[i] = payload[192 + i];
        }

        bytes32 digest = _hashTypedDataV4(
            keccak256(
                abi.encode(
                    VOUCHER_TYPEHASH,
                    v.sender,
                    v.target,
                    v.selector,
                    v.maxGasLimit,
                    v.maxFeePerGas,
                    v.nonce
                )
            )
        );
        (address signer, ECDSA.RecoverError err, ) = ECDSA.tryRecover(digest, sig);
        if (err != ECDSA.RecoverError.NoError || signer != voucherSigner) {
            return (false, "voucher signer", 0);
        }

        return (true, "", v.nonce);
    }

    function _selector(bytes calldata data) internal pure returns (bytes4) {
        if (data.length < 4) return bytes4(0);
        return bytes4(data);
    }
}

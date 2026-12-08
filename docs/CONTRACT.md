# QuotaGuardPolicy reference

`contracts/QuotaGuardPolicy.sol` is a reference sponsor policy implementing the
challenge's `willPay(PaymentContext)` shape. It protects a sponsor budget against
unauthorized use and quota draining.

> `contracts/PaymentContext.sol` is a **placeholder**. The official 8-field struct is
> distributed in the challenge Quickstart after registration and must replace it
> before deploying to Atlantic Testnet.

## Guards

A request is approved only when **all** of these pass:

| Guard | Rule |
|---|---|
| pause | `paused == false` |
| allowlist | `allowedCall[ctx.target][ctx.selector] == true` |
| value | `ctx.value == 0` |
| gas cap | `0 < ctx.gasLimit <= maxGasPerCall` |
| voucher (optional) | valid EIP-712 voucher in `ctx.payerData` |
| quota | `quotaUsed[payer] + gasLimit <= quotaLimit[payer]` |
| rate limit | `callsInWindow[payer] < rateLimitCalls` in the current window |

Rejected requests emit `CallRejected` and **never consume quota**. Approved requests
consume `gasLimit` from the payer's quota (mirroring Pharos' gas-limit charging) and
increment the rate-limit window.

## Interface

### Policy

```solidity
function willPay(PaymentContext calldata ctx) external returns (bool);
function quote(PaymentContext calldata ctx)
  external view returns (bool ok, string memory reason, uint256 remaining);
```

`willPay` mutates state (quota, voucher nonce, window). `quote` is the read-only dry
run used by `doctor preflight`.

### Admin (owner only)

```solidity
function setAllowedCall(address target, bytes4 selector, bool allowed);
function setQuota(address account, uint256 limit);
function setMaxGasPerCall(uint256 gas);
function setRateLimit(uint256 window, uint256 calls);
function setVoucherSettings(address signer, bool required);
function setPaused(bool value);
function resetUsage(address account);
function transferOwnership(address newOwner);
```

### Views

```solidity
owner, paused, maxGasPerCall, rateLimitWindow, rateLimitCalls,
allowedCall(target, selector), quotaLimit(account), quotaUsed(account),
windowStart(account), callsInWindow(account),
voucherSigner, requireVoucher, voucherUsed(payer, nonce), VOUCHER_TYPEHASH
```

## Events

```solidity
event CallAllowed(address indexed payer, address indexed target, bytes4 indexed selector,
                   uint256 gasLimit, uint256 quotaUsedAfter);
event CallRejected(address indexed payer, address indexed target, bytes4 indexed selector,
                   string reason);
event QuotaChanged(address indexed account, uint256 limit);
event AllowlistChanged(address indexed target, bytes4 indexed selector, bool allowed);
event VoucherSettingsChanged(address indexed signer, bool required);
```

## EIP-712 vouchers

Domain:

```
name: "QuotaGuardPolicy"
version: "1"
chainId: <chain id>
verifyingContract: <policy address>
```

Type:

```
SponsorshipVoucher(address payer,address target,bytes4 selector,
                   uint256 maxGasLimit,uint256 nonce,uint256 validUntil)
```

`payerData` layout (257 bytes):

```
abi.encode(voucher)           192 bytes (6 words)
signature                      65 bytes (r, s, v)
```

Validation: payer/target/selector must match the context, `gasLimit <= maxGasLimit`,
`block.timestamp <= validUntil`, the nonce must be unused, and the recovered signer
must equal `voucherSigner`. A nonce is burned only when the request is approved.

Generate a payload with `doctor voucher` (see `docs/CLI.md`).

## Known assumptions

- The real protocol's calling convention for `willPay` (who calls it, whether it is a
  view, how `payerData` is defined) is not public yet. This contract assumes a
  state-changing call and a freely-usable `payerData` field.
- `ctx.payer` is trusted to be the original sender; the voucher binds it to an
  off-chain authorization, but the protocol itself is responsible for not letting a
  third party spoof `payer`.

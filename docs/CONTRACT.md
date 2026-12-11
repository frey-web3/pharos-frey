# QuotaGuardPolicy reference

`contracts/QuotaGuardPolicy.sol` is a reference sponsor policy implementing the official
Pharos `ISponsor` interface (Atlantic v0.19.0, `contracts/ISponsor.sol`).

## The official interface

```solidity
interface ISponsor {
    struct Call { address to; uint256 value; bytes data; }

    struct PaymentContext {
        uint256 chainId;
        address sender;
        uint64  nonce;
        uint64  gasLimit;
        uint256 maxFeePerGas;
        uint256 effectivePriorityFeePerGas;
        Call[]  calls;
        bytes   payerData;
    }

    function willPay(PaymentContext calldata ctx) external returns (bool);
}
```

- Selector: `willPay((uint256,address,uint64,uint64,uint256,uint256,(address,uint256,bytes)[],bytes))` = **`0x1e0cf379`**.
- The node calls `willPay` as the real sender before the target call; `msg.sender` is the
  sender, `ctx.sender` must equal it, and `msg.value` is always 0.
- Accept exactly 32-byte `true`; any `false`, revert, out-of-gas or malformed return is a
  decline, and the whole `willPay` frame is rolled back.
- On decline the transaction is still included (`status 0x0`) and the **sender** pays gas.
  If approved and the target reverts, the **payer** pays and the policy's writes are kept.

## Guards

A request is approved only when all of these pass:

| Guard | Rule |
|---|---|
| sender identity | `ctx.sender == msg.sender` |
| call shape | exactly one call in `ctx.calls` |
| allowlist | `allowedCall[call.to][selector] == true` |
| value | `call.value == 0` |
| gas cap | `0 < ctx.gasLimit <= maxGasPerCall` |
| voucher (optional) | valid EIP-712 voucher in `ctx.payerData` |
| quota | `quotaUsed[sender] + gasLimit * maxFeePerGas <= quotaLimit[sender]` |
| call count | `maxCallsPerSender == 0` or `callsUsed[sender] + 1 <= maxCallsPerSender` |

The policy is **deterministic**: it never reads `block.timestamp`, `block.number` or
`blockhash`, and makes no external calls. Writes happen only on the `true` path.

## Interface

### Policy

```solidity
function willPay(PaymentContext calldata ctx) external returns (bool);
function quote(PaymentContext calldata ctx)
  external view returns (bool ok, string memory reason, uint256 remaining);
```

`quote` is the read-only dry run used by `doctor preflight`. Because of the sender rule it
must be called *from the sender address* (`eth_call` `from` = sender).

### Admin (owner only)

```solidity
function setAllowedCall(address target, bytes4 selector, bool allowed);
function setQuota(address account, uint256 limitWei);
function setMaxGasPerCall(uint64 gas);
function setMaxCallsPerSender(uint256 calls);
function setVoucherSettings(address signer, bool required);
function setPaused(bool value);
function resetUsage(address account);
function transferOwnership(address newOwner);
```

### Views

```solidity
owner, paused, maxGasPerCall, maxCallsPerSender,
allowedCall(target, selector), quotaLimit(account), quotaUsed(account),
callsUsed(account), voucherSigner, requireVoucher,
voucherUsed(sender, nonce), VOUCHER_TYPEHASH
```

## Events

```solidity
event CallAllowed(address indexed sender, address indexed target, bytes4 indexed selector,
                   uint64 gasLimit, uint256 reservedWei, uint256 quotaUsedAfter);
event CallRejected(address indexed sender, string reason);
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
SponsorshipVoucher(address sender,address target,bytes4 selector,
                   uint256 maxGasLimit,uint256 maxFeePerGas,uint256 nonce)
```

`payerData` layout (257 bytes):

```
abi.encode(voucher)           192 bytes (6 words)
signature                      65 bytes (r, s, yParity)
```

Validation: sender/target/selector must match the context, `gasLimit <= maxGasLimit`,
`maxFeePerGas <= voucher.maxFeePerGas`, the nonce must be unused, and the recovered
signer must equal `voucherSigner`. A nonce is burned only when the request is approved.

Generate a payload with `doctor voucher` (see `docs/CLI.md`).

## Known properties and assumptions

- `willPay` is state-changing because it meters quota. Its writes are kept only on the
  `true` path, so "charge, then decline" is impossible.
- `payerData` is chosen by the sender and treated as untrusted input.
- Per-sender storage keys keep sponsored transactions parallel: different senders write
  different slots, and a sender's own transactions are already nonce-ordered.
- Quota meters *approval*, not *success*: an approved call whose target reverts still
  consumes quota (protocol rule).

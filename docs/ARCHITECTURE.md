# Architecture

`gasless-doctor` is a developer toolkit for Pharos sponsored transactions (type `0x53`).
It has two halves:

1. a **CLI** (`cli/src`) that helps developers avoid wasting sponsor quota before
   broadcasting a transaction, and proves afterwards who paid each fee;
2. a **reference sponsor policy** (`contracts/QuotaGuardPolicy.sol`) that decides
   whether a sponsored request is approved, with allowlists, gas caps, quotas, rate
   limits and EIP-712 vouchers.

## The problem

On Pharos, transaction fees are **charged by `gas_limit` at inclusion time**, and EVM
refunds do not reduce the charge
(https://docs.pharos.xyz/getting-started/gas-model). Sponsorship adds two more rules:

- an approved sponsored transaction can have its gas covered by the sponsor;
- an **application-level revert still consumes sponsor quota** and charges the payer;
- a rejected transaction that is included on-chain may charge gas to the sender.

An over-sized gas limit or a revert-prone call therefore burns quota silently. The
toolkit makes both visible.

## Components

```
                ┌────────────────────────────┐
                │  QuotaGuardPolicy.sol      │
                │  allowlist / gas cap /     │
                │  quota / rate limit /      │
                │  EIP-712 voucher / pause   │
                └────────────▲───────────────┘
                             │ quote() / willPay()
        ┌────────────────────┴────────────────────┐
        │                 CLI                     │
        │  preflight ──► simulate + policy quote  │
        │  voucher   ──► sign payerData payload   │
        │  attribute ──► receipts + balance Δ     │
        │  pool      ──► quota dashboard          │
        │  report    ──► markdown evidence        │
        └─────────────────────────────────────────┘
```

### CLI modules

| Module | Responsibility |
|---|---|
| `cli/src/preflight.ts` | `eth_call` simulation, `estimateGas`, gas-limit sanity (Pharos model), sponsor policy checks (`paused`, allowlist, quota, `quote()`) |
| `cli/src/voucher.ts` | Signs an EIP-712 `SponsorshipVoucher` and returns the `payerData` payload |
| `cli/src/attribute.ts` | Collects tx + receipt over raw JSON-RPC, computes fee breakdown and balance deltas |
| `cli/src/attribution-core.ts` | Pure fee/verdict logic (unit tested, no RPC) |
| `cli/src/policy-reader.ts` | Shared sponsor config/quota reads |
| `cli/src/pool.ts` | Quota dashboard per account |
| `cli/src/report.ts` | Pure markdown renderer + `report` command |

## Data flow

### Preflight (before broadcast)

1. `eth_call` the transaction to detect app-level reverts.
2. `estimateGas` to size the call.
3. Compare the provided gas limit with the estimate:
   - below estimate → out-of-gas risk;
   - more than 20% above → overpayment warning, because Pharos charges the full
     `gas_limit` at inclusion.
4. If a sponsor is given, read its policy and call `quote()` with the exact official
   `PaymentContext` (chainId, sender, nonce, gasLimit, maxFeePerGas,
   effectivePriorityFeePerGas, calls[], payerData) - including an optional voucher in
   `--payer-data`. `quote()` is called *from the sender address*, because the policy
   enforces `ctx.sender == msg.sender`.
5. Exit code 1 on any blocking finding.

### Attribution (after inclusion)

1. Fetch `eth_getTransactionByHash` / `eth_getTransactionReceipt` as **raw JSON-RPC**
   so unknown transaction types such as `0x53` never break viem's typed parser.
2. Compute two charge models:
   - `charged = gasLimit × price` (Pharos),
   - `gasUsedStyle = gasUsed × price` (Ethereum, for comparison).
3. Read the sender's (and optionally the sponsor's) balance at `block - 1` and at
   `block`.
4. Classify the payer with a 1% tolerance: `SENDER PAID`, `SPONSOR PAID`,
   `REVERTED (quota consumed)`, `NO BALANCE CHANGE`, or `AMBIGUOUS`.

### Report

`report` combines attribution rows with a sponsor policy snapshot, a quota table,
unresolved hashes, the challenge evidence checklist and the reproduce command into a
single markdown document.

## Design decisions

- **Raw RPC for attribution** - robust against custom transaction types.
- **Two charge models side by side** - makes the Pharos-specific `gas_limit` charge
  explicit instead of assuming Ethereum semantics.
- **Pure core + thin CLI** - attribution and report rendering are unit tested without
  a chain.
- **Rejections never consume quota** - the policy contract checks every rule before
  any accounting, and accounting only happens on approval.
- **No key handling in the CLI** - `voucher` only signs with a key the developer
  provides at runtime; nothing is stored.

## Limitations

- Balance deltas are block-level: other flows in the same block can blur attribution.
  Receipts are printed alongside so results can be reconciled.
- The policy meters approval, not success: an approved call whose target reverts still
  consumes quota (documented protocol rule).
- The optional concurrent-request bonus (section 5C) needs the challenge micro-pool and
  is not implemented locally.

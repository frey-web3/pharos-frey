# gasless-doctor

- **Track:** 2 (Preflight Guard, Diagnostics, Pool Monitor) - includes a reference `willPay` policy contract
- **Team:** Frey (personal)
- **Repository / directory:** `D:\pharos-frey` - https://github.com/frey-web3/pharos-frey (private until submission)
- **Network:** Pharos Atlantic Testnet (chain ID `688689`, token `PROS`, v0.19.0)

## What it is

A reusable developer toolkit for Pharos sponsored transactions (type `0x53`):

- `doctor preflight` - simulates a transaction, checks the gas limit against the estimate,
  and dry-runs the sponsor policy (`quote()`) as the sender before broadcasting.
- `doctor attribute` - reconciles receipts and balance deltas to show which account paid
  each fee, separating the upfront quota reserve from the settled fee.
- `doctor pool` - sponsor quota dashboard per account.
- `doctor report` - markdown evidence document (policy snapshot, attribution table,
  checklist, reproduce command).
- `doctor voucher` - signs an EIP-712 authorization voucher for a policy `payerData`.
- `QuotaGuardPolicy.sol` - reference sponsor implementing the official `ISponsor`
  interface: sender identity check, `(target, selector)` allowlist, zero-value check,
  per-call gas cap, per-sender quota reserved as `gasLimit * maxFeePerGas`, per-sender
  call cap, optional EIP-712 voucher, pause. Deterministic (no timestamp/block reads).

## Why it is useful

The challenge requires fee-attribution evidence for every submission, and a decline or an
approved-then-reverted call costs real quota or gas. This toolkit makes both visible before
and after the fact, and its policy contract is a reusable guard against quota draining.

## How it works

```
preflight -> eth_call + estimateGas + policy quote() (called as the sender)
voucher   -> EIP-712 voucher -> payerData
attribute -> raw JSON-RPC tx/receipt -> reserve vs settled fee -> balance deltas -> verdict
pool      -> quotaLimit / quotaUsed / callsUsed per account
report    -> all of the above as markdown evidence
```

`attribute` reads transactions over raw JSON-RPC so custom type `0x53` is never dropped by
a typed client, and reports two numbers side by side:

- **upfront quota reserve** = `gasLimit × effectiveGasPrice` (what the policy reserves),
- **settled fee** = `gasUsed × effectiveGasPrice` (what the payer/sender actually pays).

## Requirements

- Node.js >= 22
- npm

## Setup

```bash
npm install
npx hardhat compile
npx hardhat test        # 20 contract tests
npm run test:cli        # 20 CLI tests
```

## Reproduce the on-chain evidence

```bash
# terminal 1
npx hardhat node
# terminal 2 (local policy + boundary script, 21 checks)
npm run verify:boundary

# Atlantic evidence (starter kit, after .env is configured)
git clone https://github.com/code-tsao/pharos-sponsored-tx-challenge-starter-kit .reference/starter-kit
cd .reference/starter-kit && npm ci
node scripts/lab.mjs warmup --account warmup --ci --broadcast
node challenges/01-identity-and-call-isolation.mjs --broadcast --ci
node challenges/02-revert-and-ledger-forensics.mjs --broadcast --ci
```

## Boundary evidence (summary)

| # | Case | Expected | Observed | Tx hash |
|---|---|---|---|---|
| 1 | C spoofs A through `payerData` | declined, C quota untouched | included, reverted `0x0`, sponsor declined (`InsufficientBudget`), C paid `0.00002912 PROS` gas, C quota stayed `0` | `0x26ab758bc37e0c874537012ba1bb149ad44795b70b5e6b40216e749658b61cd7` |
| 2 | A tampers: nonzero value | declined, A quota intact | included, reverted `0x0`, sponsor declined (`NonZeroValue`), A paid `0.000027399 PROS` gas, **A quota stayed `0.02`** | `0xdcab64250a57517f15162d4c068a0e1c4a0c9cc9f767ae05fffd069c98e2da5d` |
| 3 | A approved, then target reverts (`run(0)`) | quota consumed, payer pays | reverted `0x0`, `CHALLENGE_QUOTA_RESERVED`, **A quota `0.02 -> 0.0185`**, payer settled `0.000034233 PROS`, sender delta `0` | `0x3e30a823861c90d26d4399d274ea7abd22011847817ef1011371b5029ebc645c` |
| 4 | A self-paid direct call to `willPay` | sender pays, budget untouched | success (type `0x2`), sender paid `0.00002995 PROS`, budget unchanged | `0x987a3b40f676b2850140b0833a710a38ceafad2f7959194f453a9cc727ff3466` |
| 5 | Account B control | sponsored success | success `0x1`, sender delta `0`, B quota `0.01 -> 0.00946523` | `0x3d3839539e19a18ad772f9a8c8a34541586c5648c8fb410c81271c3889ade4e1` |
| 6 | Warmup valid sponsored call | sender pays 0 | success `0x1`, sender delta `0`, FaucetSponsor settled fee | `0x3ba340a5b2cfbe561605da32772d52e5b0b1400b179d0eef763aef5ee326b0ce` |

## Account and quota snapshots (initial)

From ChallengeSponsor before the exercises:

| Account | Purpose | Address | Wallet balance | Quota limit | Quota used |
|---|---|---|---|---|---|
| A | authorized, experiments | `0x69aE698fC96cde9cC06133dc2A5bD13c15B879bE` | 0.019979 PROS | 0.02 PROS | 0 |
| B | authorized control | `0xdd672f93c5e20092087C436Ea82264392B06d98A` | 0.019979 PROS | 0.01 PROS | 0 |
| C | unauthorized | `0x9FbDD61A5445Cfd4D0d5c6AE315a2E38a5d0eD50` | 0.019979 PROS | 0 | 0 |

After the exercises: A `0.0185`, B `0.00946523`, C `0` (see `report.md` and
`submission/evidence/`).

## Fee attribution summary

See [FEE_ATTRIBUTION.md](FEE_ATTRIBUTION.md). In short: declined requests consume no
sponsor quota but the sender pays gas; an approved call whose target reverts consumes
quota and the payer pays; B's control transaction only touches B's budget.

## Explorer links

- B control: https://atlantic.pharosscan.xyz/tx/0x3d3839539e19a18ad772f9a8c8a34541586c5648c8fb410c81271c3889ade4e1
- Approved-then-revert: https://atlantic.pharosscan.xyz/tx/0x3e30a823861c90d26d4399d274ea7abd22011847817ef1011371b5029ebc645c
- C spoof: https://atlantic.pharosscan.xyz/tx/0x26ab758bc37e0c874537012ba1bb149ad44795b70b5e6b40216e749658b61cd7
- A tamper: https://atlantic.pharosscan.xyz/tx/0xdcab64250a57517f15162d4c068a0e1c4a0c9cc9f767ae05fffd069c98e2da5d
- Warmup valid: https://atlantic.pharosscan.xyz/tx/0x3ba340a5b2cfbe561605da32772d52e5b0b1400b179d0eef763aef5ee326b0ce

## Notes and limitations

- The reference `QuotaGuardPolicy` was validated locally (Hardhat, 20 tests, 21-check
  boundary run); the on-chain boundary evidence above comes from the challenge's
  A/B/C accounts on ChallengeSponsor, as the rules allow.
- Balance deltas are block-level; receipts and payer logs are included for reconciliation.
- Quota meters approval, not success: an approved call whose target reverts still
  consumes quota (documented protocol behavior).
- The optional concurrency bonus needs the micro-pool and is not covered here.

## Safety

No private keys, seed phrases or credentials are included in this repository.

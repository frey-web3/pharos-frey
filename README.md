# gasless-doctor

Preflight guard + fee attribution toolkit for Pharos sponsored (type `0x53`) transactions.

Built for the **Build Gasless on Pharos** developer challenge (Track 2: diagnostics tooling).
The goal: make sponsorship failures visible *before* broadcast and prove quota accounting
*after* inclusion with real receipts.

## Why this matters on Pharos

- Fees are charged by **gas_limit at inclusion**; EVM refunds do not reduce the charge
  (https://docs.pharos.xyz/getting-started/gas-model).
- An **application-level revert still consumes sponsor quota** and charges the payer.
- A rejected transaction that is included on-chain may charge gas to the sender.

So an over-sized gas limit or a revert-prone call silently burns quota. This tool checks both.

## Layout

```
contracts/          ISponsor.sol - official 8-field PaymentContext interface
                    QuotaGuardPolicy.sol - reference willPay policy (sender check,
                    allowlist, gas cap, quota, call cap, EIP-712 voucher, pause)
test/               Hardhat tests for the policy contract (20 tests)
cli/src/            gasless-doctor CLI (viem, TypeScript)
  preflight.ts      simulate + gas-limit sanity + sponsor policy quote
  attribute.ts      receipt-based fee attribution and payer reconciliation
  attribution-core.ts  pure fee/verdict logic (unit tested)
  report.ts         markdown evidence report (policy snapshot, attribution, checklist)
  policy-reader.ts  shared sponsor config/quota reads
  voucher.ts        EIP-712 voucher signer -> payerData payload
  serve.ts          live UI server (http://127.0.0.1:4173)
  pool.ts           sponsor quota dashboard
cli/test/           node:test unit tests for attribution-core and report
ui/                 live dashboard (vanilla HTML/CSS/JS, no build step)
scripts/demo.cjs    deploys and exercises the policy on a local Hardhat node
scripts/verify-boundary.cjs  A/B/C boundary evidence run (21 checks) + evidence JSON
docs/               architecture, CLI, contract and boundary documentation
```

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) - how the toolkit works and why
- [docs/CLI.md](docs/CLI.md) - command reference
- [docs/CONTRACT.md](docs/CONTRACT.md) - QuotaGuardPolicy API, voucher format
- [docs/BOUNDARY.md](docs/BOUNDARY.md) - challenge boundary coverage and evidence format
- [docs/ATLANTIC_NOTES.md](docs/ATLANTIC_NOTES.md) - live Atlantic Testnet observations
- [docs/ATLANTIC_SESSION.md](docs/ATLANTIC_SESSION.md) - live session plan (warmup, katas, submission)

## Quickstart

```bash
npm install
npx hardhat compile
npx hardhat test
npm run test:cli

# terminal 1
npx hardhat node
# terminal 2
npx hardhat run scripts/demo.cjs --network localhost
npm run verify:boundary
```

The demo prints deployed addresses, a tx hash and the calldata to use with the CLI.

### Live UI (for reviewers)

```bash
npm install
npm run serve          # http://127.0.0.1:4173
# optional: point at another RPC
npm run serve -- --rpc http://127.0.0.1:8545
```

The dashboard is read-only and shows:

- the ChallengeSponsor vault and the A/B/C budgets (`remainingBudgetWei`),
- an interactive preflight form (simulation, gas-limit sanity, optional policy quote),
- fee attribution for any transaction hashes,
- the evidence files in `submission/evidence/` with explorer links.

No wallet or private key is needed to use it; it never sends transactions.

## CLI

```bash
npx tsx cli/src/index.ts --help
```

### preflight - before broadcasting

```bash
npx tsx cli/src/index.ts preflight \
  --from 0x... --to 0x... --data 0x... --gas-limit 32000 \
  --sponsor 0x... --rpc http://127.0.0.1:8545
```

Checks: `estimateGas`, `eth_call` simulation, gas-limit vs estimate (Pharos charges by
gas_limit), sponsor pause state, allowlist for `(target, selector)`, remaining quota and a
`quote()` dry run. Exit code 1 when a blocking issue is found.

### attribute - after inclusion

```bash
npx tsx cli/src/index.ts attribute <txHash...> --sponsor 0x... --rpc http://127.0.0.1:8545
```

For each tx it prints gas limit/used, price, the Pharos-style charge (`gasLimit x price`),
the Ethereum-style charge (`gasUsed x price`) for comparison, sender/sponsor balance deltas
and a verdict (`SENDER PAID`, `SPONSOR PAID`, `REVERTED (quota consumed)`, ...).

### pool - quota dashboard

```bash
npx tsx cli/src/index.ts pool --sponsor 0x... \
  --accounts 0xA,0xB,0xC --rpc http://127.0.0.1:8545
```

### report - submission evidence

```bash
npx tsx cli/src/index.ts report <txHash...> \
  --sponsor 0x... --accounts 0xA,0xB,0xC --out report.md
```

Renders a markdown report with the sponsor policy snapshot, quota table, fee-attribution
table, per-tx details, unresolved hashes, the required evidence checklist and the exact
command to reproduce it.

### voucher - sign an EIP-712 authorization

```bash
npx tsx cli/src/index.ts voucher \
  --sponsor 0x... --target 0x... --selector 0x55241077 \
  --max-gas 150000 --valid-until 9999999999 --nonce 1 \
  --payer 0xA --private-key 0x...
```

Prints the `payerData` payload (abi.encode(voucher) ++ 65-byte signature) to attach to a
sponsored transaction; feed it to `preflight --payer-data 0x...` or the policy's `quote()`.
The private key can come from `VOUCHER_PRIVATE_KEY` instead of the flag.

## QuotaGuardPolicy

`willPay(PaymentContext)` (official 8-field context, selector `0x1e0cf379`) approves only
when all guards pass:

- `ctx.sender == msg.sender` (identity comes from `msg.sender`, never the context alone)
- exactly one call in `ctx.calls`
- `(target, selector)` allowlisted
- `call.value == 0`
- `gasLimit <= maxGasPerCall`
- if `requireVoucher` is on: a valid EIP-712 `SponsorshipVoucher` in `payerData`
  (matches sender/target/selector, respects `maxGasLimit` and `maxFeePerGas`, single-use
  nonce, signed by `voucherSigner`)
- per-sender quota for `gasLimit * maxFeePerGas`
- per-sender call count limit

The policy is deterministic (no `block.timestamp`/`block.number`) and rejected requests
never consume quota. Inside the challenge this maps to boundary test A (identity/call
isolation) and test B (fee attribution) with Account B as control.

## Status

- [x] CLI preflight / attribute / pool / report / voucher
- [x] Reference policy contract + tests (20)
- [x] EIP-712 voucher authorization in the policy
- [x] Official `PaymentContext` (Atlantic v0.19.0) integrated
- [x] Boundary verification script + evidence JSON (21 checks, local)
- [ ] Warmup on Atlantic Testnet (FaucetSponsor) with the starter kit
- [ ] Boundary evidence with assigned A/B/C accounts + Account B control tx
- [ ] Fee-attribution report with confirmed explorer hashes

> The reference starter kit is cloned into `.reference/starter-kit` for local study and is
> gitignored; it is not part of this repository's source.

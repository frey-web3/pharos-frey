# CLI reference

Run everything through `npx tsx cli/src/index.ts <command>` (or the npm scripts).
Default RPC: `https://atlantic.dplabs-internal.com` (override with `--rpc` or `RPC_URL`).

## `preflight`

Checks a transaction before broadcast.

```bash
doctor preflight --from 0xA --to 0xT --data 0x... \
  [--value 0] [--gas-limit 120000] [--sponsor 0xS] \
  [--payer-data 0x...] [--nonce 0] [--rpc URL] [--json]
```

| Flag | Meaning |
|---|---|
| `--from` | sender (required) |
| `--to` | target contract (required) |
| `--data` | calldata (default `0x`) |
| `--value` | native value in PHRS (default `0`) |
| `--gas-limit` | gas limit to validate; if omitted it suggests `estimate + 20%` |
| `--sponsor` | sponsor policy address; enables allowlist/quota/quote checks |
| `--payer-data` | voucher payload from `doctor voucher` (default `0x`) |
| `--nonce` | context nonce (default `0`) |
| `--priority-fee` | `effectivePriorityFeePerGas` (default `0`) |
| `--json` | machine-readable output |

Findings are `PASS`, `WARN` or `FAIL`; exit code is 1 when anything fails.

## `attribute`

Reconciles fees after inclusion.

```bash
doctor attribute <txHash...> [--sponsor 0xS] [--rpc URL] [--json]
```

Per transaction it prints gas limit/used, price, the Pharos charge
(`gasLimit × price`), the Ethereum-style charge (`gasUsed × price`), sender/sponsor
balance deltas and a verdict. Pass `--sponsor` to include the sponsor contract's
balance delta.

## `pool`

Sponsor quota dashboard.

```bash
doctor pool --sponsor 0xS [--accounts 0xA,0xB,0xC] [--rpc URL]
```

Shows `paused`, `maxGasPerCall`, rate limit and per-account `limit / used / remaining`.

## `report`

Markdown evidence document for the submission.

```bash
doctor report <txHash...> [--sponsor 0xS] [--accounts 0xA,0xB,0xC] \
  [--out report.md] [--title "..."] [--rpc URL]
```

Prints to stdout unless `--out` is given.

## `voucher`
Signs an EIP-712 `SponsorshipVoucher` and prints the `payerData` payload
(`abi.encode(voucher) ++ 65-byte signature`, 257 bytes).

```bash
doctor voucher --sponsor 0xS --target 0xT --selector 0x55241077 \
  --max-gas 150000 --max-fee 2000000000 [--nonce 0] [--sender 0xA] \
  [--private-key 0x.. | VOUCHER_PRIVATE_KEY env] [--chain-id 688689]
```

Never commit the private key; pass it at runtime or via the environment.

## `serve`

Live read-only dashboard at `http://127.0.0.1:4173`.

```bash
doctor serve [--port 4173] [--rpc URL]
```

Serves the files in `ui/` and a small JSON API (`/api/overview`, `/api/preflight`,
`/api/attribute`, `/api/evidence`). It never sends transactions and needs no key.

## Help

```bash
npx tsx cli/src/index.ts --help
```

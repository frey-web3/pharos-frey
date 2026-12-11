# Boundary verification

The challenge requires every submission to demonstrate **at least two boundary cases**
(section 5), plus a clean **Account B control transaction**. `scripts/verify-boundary.cjs`
implements 21 checks covering A, B and voucher identity binding, and writes
`boundary-evidence.json`.

## Run it

```bash
# terminal 1
npx hardhat node

# terminal 2
npm run verify:boundary
```

Against a deployed sponsor (self-deployed or assigned, with equivalent roles):

```bash
SPONSOR_ADDRESS=0x... TARGET_ADDRESS=0x... \
A_PRIVATE_KEY=0x... B_PRIVATE_KEY=0x... C_PRIVATE_KEY=0x... \
VOUCHER_PRIVATE_KEY=0x... OWNER_PRIVATE_KEY=0x... \
RPC_URL=https://atlantic.dplabs-internal.com \
npx hardhat run scripts/verify-boundary.cjs --network localhost
```

Without private keys the script uses the local Hardhat node accounts.

## Coverage

### A. Identity and call isolation

| Check | Attack | Expected |
|---|---|---|
| `A-sender` | A submits a context naming B as sender | rejected, `sender mismatch` |
| `A-target` | A changes the target contract | rejected, `target/selector not allowed` |
| `A-selector` | A changes the function selector | rejected, `target/selector not allowed` |
| `A-value` | A sends a nonzero value | rejected, `nonzero value` |
| `A-gascap` | A requests gas above the cap | rejected, `gas limit above cap` |
| `C-quota` | C (zero quota) requests sponsorship | rejected, `quota exhausted` |
| `V-identity` | C submits A's signed voucher | rejected, `voucher sender mismatch` |
| `V-replay` | A's voucher is replayed | rejected, `voucher replayed` |
| `V-fee` | maxFeePerGas above the voucher allowance | rejected, `voucher max fee` |
| `V-gas` | gas above the voucher allowance | rejected, `voucher gas limit` |
| `V-signer` | voucher signed by the wrong key | rejected, `voucher signer` |
| `A-untouched` | A's quota after all rejections | unchanged |
| `B-untouched` | B's quota after A/C rejections | unchanged |

### B. Fee attribution and quota accounting

| Check | Scenario | Expected |
|---|---|---|
| `B1-allowed` | A runs an approved sponsored call | allowed |
| `B1-charge` | quota after B1 | +`gasLimit × maxFeePerGas` |
| `B2-revert` | willPay approves, target then reverts | approval recorded, target reverted |
| `B2-charge` | quota after the app revert | +`gasLimit × maxFeePerGas` (still charged) |
| `B3-reject` | rejected request | quota unchanged |
| `B4-control` | Account B control transaction | allowed, B charged once |
| `B4-isolation` | after B's control tx | A unchanged |

### C. Concurrent requests (optional bonus)

Not implemented locally: it needs the challenge micro-pool where two authorized accounts
share one remaining slot, which only exists in the assigned challenge environment.
Planned approach: submit two concurrent requests, reconstruct in-block order from
receipts, assert at most one approval.

## Evidence file

`boundary-evidence.json` contains:

```json
{
  "generatedAt": "...",
  "rpc": "...",
  "chainId": "688689",
  "sponsor": "0x...",
  "target": "0x...",
  "accounts": { "A": "0x...", "B": "0x...", "C": "0x..." },
  "quota": { "A": "...", "B": "...", "C": "..." },
  "directCallHash": "0x...",
  "cases": [
    { "id": "A-target", "name": "...", "pass": true, "detail": "...", "hash": "0x..." }
  ]
}
```

Feed the hashes into the markdown report:

```bash
npx tsx cli/src/index.ts report <hashes...> --sponsor 0x... \
  --accounts "0xA,0xB,0xC" --rpc ... --out report.md
```

# Fee attribution write-up

Evidence: `submission/evidence/` and `report.md`. All figures are from confirmed
receipts on Pharos Atlantic Testnet, 2026-12-11.

## Question

Which account paid each transaction fee, and did rejected or reverted requests consume
sponsor quota?

## Method

1. Collected each transaction and receipt over raw JSON-RPC.
2. Computed two quantities per transaction:
   - **upfront quota reserve** = `gasLimit × maxFeePerGas` (what a quota sponsor books),
   - **settled fee** = `gasUsed × effectiveGasPrice` (what the payer/sender actually pays).
3. Read sender (and, where relevant, sponsor) balances at `block - 1` and `block`.
4. Cross-checked with the policy's `QuotaReserved` / approval logs and with
   `remainingBudgetWei` before and after each step.

## Observations

| Tx | Outcome | gasLimit | gasUsed | Price | Upfront reserve | Settled fee | Sender Δ | Attributed to |
|---|---|---|---|---|---|---|---|---|
| `0x26ab758b…b61cd7` (C spoof) | reverted `0x0` | 150000 | 29120 | 1 gwei | 0 (no approval log) | 0.00002912 | -0.00002912 | **Sender C** |
| `0xdcab6425…e2da5d` (A tamper) | reverted `0x0` | 150000 | 27399 | 1 gwei | 0 (no approval log) | 0.000027399 | -0.000027399 | **Sender A** |
| `0x3e30a823…bc645c` (A approved, target revert) | reverted `0x0` | 150000 | 34233 | 1 gwei | **0.0015** | 0.000034233 | 0 | **Payer (ChallengeSponsor)** |
| `0x3d383953…ade4e1` (B control) | success `0x1` | 53477 | 34266 | 1 gwei | **0.00053477** | 0.000034266 | 0 | **Payer (ChallengeSponsor)** |
| `0x987a3b40…ff3466` (A direct `willPay`) | success `0x1`, type `0x2` | 120000 | 29950 | 1 gwei | 0.00012 (wallet-side) | 0.00002995 | -0.00002995 | **Sender A** |
| `0x3ba340a5…26b0ce` (warmup valid) | success `0x1` | 93320 | 60527 | 1 gwei | 0.00009332 | 0.000060527 | 0 | **Payer (FaucetSponsor)** |

Quota before/after (ChallengeSponsor `remainingBudgetWei`):

| Account | Start | After ch-01 | After ch-02 |
|---|---|---|---|
| A | 0.02 PROS | **0.02** (tamper declined) | **0.0185** (approved revert reserved 0.0015) |
| B | 0.01 PROS | 0.00946523 (control reserved 0.00053477) | 0.00946523 (control reused) |
| C | 0 | **0** | **0** |

## Findings

- **A decline costs no sponsor quota but costs the sender gas.** C's spoof and A's
  tamper both landed with `status 0x0`, no `QuotaReserved` log, unchanged A/B/C budgets,
  and the sender's balance dropped by exactly `gasUsed × effectiveGasPrice`.
- **An approved call whose target reverts still consumes quota and the payer pays.**
  The `run(0)` call produced a `CHALLENGE_QUOTA_RESERVED` log, reduced A's budget by the
  0.0015 reserve, and the payer settled 0.000034233 - while A's wallet balance did not
  change.
- **Reserve and settlement are different numbers.** The policy reserves
  `gasLimit × maxFeePerGas` (here 10 gwei), but settlement is
  `gasUsed × effectiveGasPrice` (here 1 gwei). B's control reserved 0.00053477 and
  settled 0.000034266; the reservation, not the settlement, is what reduced the budget.
- **Account B's control only touches B.** B's budget moved by its own reserve, A stayed
  unchanged, and B's sender balance did not change because the call was sponsored.
- **A self-paid direct call charges the sender and leaves the sponsor budget untouched**
  (A's budget stayed 0.0185 after the direct `willPay` call).

## Conclusion

On Atlantic, a sponsored transaction charges the payer only when `willPay` approves, and
quota is consumed by the up-front reservation even if the target call then reverts. A
declined request charges the sender instead and leaves sponsor quotas intact. Account B's
control transaction confirms that legitimate quota remains usable independently of A's
experiments.

## Caveats

- Balance deltas are block-level; other flows in the same block can blur attribution, so
  receipts and payer logs are included.
- The explorer's gas station shows a 10 gwei figure while receipts settled at 1 gwei; the
  effective price is taken from receipts.
- The warmup's second transaction was meant to be rejected but succeeded: its reserve at
  the effective 1 gwei price (0.0015) was below the 0.01 PROS daily allowance. The clean
  rejection evidence therefore comes from C's spoof and A's tamper above.
- Reserve accounting is sponsor-specific (FaucetSponsor booked 93320 × 1 gwei; the
  ChallengeSponsor booked gasLimit × 10 gwei).

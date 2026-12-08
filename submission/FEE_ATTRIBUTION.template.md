# Fee attribution write-up

> Template: fill with real values from `report.md` / `boundary-evidence.json`.

## Question

Which account paid each transaction fee, and did rejected or reverted requests consume
sponsor quota?

## Method

1. Collected each transaction and receipt over raw JSON-RPC.
2. Computed two charge models:
   - **Pharos:** `charged = gasLimit × effectiveGasPrice` (fees are charged by gas limit
     at inclusion; refunds do not reduce the charge).
   - **Ethereum-style:** `gasUsed × effectiveGasPrice` (for comparison only).
3. Read sender (and sponsor) balances at `block - 1` and `block` and compared the delta
   with each model.
4. Cross-checked with `CallAllowed` / `CallRejected` events from the policy contract and
   with the quota counters before/after each step.

## Observations

| Tx | Outcome | gasLimit | gasUsed | Charged (PHRS) | Sender Δ | Sponsor Δ | Attributed to |
|---|---|---|---|---|---|---|---|
| `<0x...>` | `<allowed>` | `<...>` | `<...>` | `<...>` | `<...>` | `<...>` | `<A>` |
| `<0x...>` | `<rejected>` | `<...>` | `<...>` | `<...>` | `<...>` | `<...>` | `<none>` |
| `<0x...>` | `<app revert>` | `<...>` | `<...>` | `<...>` | `<...>` | `<...>` | `<A>` |
| `<0x...>` | `<control B>` | `<...>` | `<...>` | `<...>` | `<...>` | `<...>` | `<B>` |

## Findings

- `<An application revert still consumed quota: A went from X to Y.>`
- `<Rejected requests consumed no quota: A stayed at Y.>`
- `<Account B control transaction consumed only B's quota: B X -> Y, A unchanged.>`
- `<Which account paid each fee and how that was established (balance delta + receipt).>`

## Conclusion

`<One paragraph: what this proves about quota protection and fee attribution.>`

## Caveats

- Balance deltas are block-level; other flows in the same block can blur attribution.
- `<Anything the official Quickstart changed or anything not testable yet.>`

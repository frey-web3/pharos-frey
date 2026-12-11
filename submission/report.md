# Gasless Doctor Report

- Network: Pharos Atlantic Testnet (chain ID 688689)
- RPC: `https://atlantic.dplabs-internal.com`
- Generated: 2026-12-11T16:28:23.540Z

## Fee attribution

| Tx | Status | gasLimit | gasUsed | Price (gwei) | Upfront reserve (PROS, gasLimit × price) | Settled fee (PROS, gasUsed × price) | Sender Δ (PROS) | Sponsor Δ (PROS) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| `0x26ab758b…b61cd7` | reverted | 150000 | 29120 | 1 | 0.00015 | 0.00002912 | -0.00002912 | - | REVERTED - SENDER PAID (gasUsed settlement) |
| `0x3ba340a5…26b0ce` | success | 93320 | 60527 | 1 | 0.00009332 | 0.000060527 | 0 | - | NO BALANCE CHANGE - reconcile manually |
| `0x3d383953…ade4e1` | success | 53477 | 34266 | 1 | 0.000053477 | 0.000034266 | 0 | - | NO BALANCE CHANGE - reconcile manually |
| `0x3e30a823…bc645c` | reverted | 150000 | 34233 | 1 | 0.00015 | 0.000034233 | 0 | - | REVERTED - NO BALANCE CHANGE - reconcile manually |
| `0x6b41c4bf…79b125` | success | 1500000 | 43792 | 1 | 0.0015 | 0.000043792 | 0 | - | NO BALANCE CHANGE - reconcile manually |
| `0x987a3b40…ff3466` | success | 120000 | 29950 | 1 | 0.00012 | 0.00002995 | -0.00002995 | - | SENDER PAID (gasUsed settlement) |
| `0xdcab6425…e2da5d` | reverted | 150000 | 27399 | 1 | 0.00015 | 0.000027399 | -0.000027399 | - | REVERTED - SENDER PAID (gasUsed settlement) |

### `0x26ab758bc37e0c874537012ba1bb149ad44795b70b5e6b40216e749658b61cd7`

- Verdict: **REVERTED - SENDER PAID (gasUsed settlement)**
- Upfront quota reserve: 0.00015 PROS (gasLimit × price)
- Settled fee: 0.00002912 PROS (gasUsed × price)

### `0x3ba340a5b2cfbe561605da32772d52e5b0b1400b179d0eef763aef5ee326b0ce`

- Verdict: **NO BALANCE CHANGE - reconcile manually**
- Upfront quota reserve: 0.00009332 PROS (gasLimit × price)
- Settled fee: 0.000060527 PROS (gasUsed × price)

### `0x3d3839539e19a18ad772f9a8c8a34541586c5648c8fb410c81271c3889ade4e1`

- Verdict: **NO BALANCE CHANGE - reconcile manually**
- Upfront quota reserve: 0.000053477 PROS (gasLimit × price)
- Settled fee: 0.000034266 PROS (gasUsed × price)

### `0x3e30a823861c90d26d4399d274ea7abd22011847817ef1011371b5029ebc645c`

- Verdict: **REVERTED - NO BALANCE CHANGE - reconcile manually**
- Upfront quota reserve: 0.00015 PROS (gasLimit × price)
- Settled fee: 0.000034233 PROS (gasUsed × price)

### `0x6b41c4bf2dbc6a3c62e3ea848e896f7d9f20490445746fe61ce525c6eb79b125`

- Verdict: **NO BALANCE CHANGE - reconcile manually**
- Upfront quota reserve: 0.0015 PROS (gasLimit × price)
- Settled fee: 0.000043792 PROS (gasUsed × price)

### `0x987a3b40f676b2850140b0833a710a38ceafad2f7959194f453a9cc727ff3466`

- Verdict: **SENDER PAID (gasUsed settlement)**
- Upfront quota reserve: 0.00012 PROS (gasLimit × price)
- Settled fee: 0.00002995 PROS (gasUsed × price)

### `0xdcab64250a57517f15162d4c068a0e1c4a0c9cc9f767ae05fffd069c98e2da5d`

- Verdict: **REVERTED - SENDER PAID (gasUsed settlement)**
- Upfront quota reserve: 0.00015 PROS (gasLimit × price)
- Settled fee: 0.000027399 PROS (gasUsed × price)

## Required evidence checklist

- [ ] Boundary case 1 (identity / call isolation)
- [ ] Boundary case 2 (fee attribution / quota accounting)
- [ ] Account B control transaction
- [ ] Initial account and quota snapshots
- [ ] Explorer links for every confirmed hash

## Reproduce

```bash
doctor report 0x26ab758bc37e0c874537012ba1bb149ad44795b70b5e6b40216e749658b61cd7 0x3ba340a5b2cfbe561605da32772d52e5b0b1400b179d0eef763aef5ee326b0ce 0x3d3839539e19a18ad772f9a8c8a34541586c5648c8fb410c81271c3889ade4e1 0x3e30a823861c90d26d4399d274ea7abd22011847817ef1011371b5029ebc645c 0x6b41c4bf2dbc6a3c62e3ea848e896f7d9f20490445746fe61ce525c6eb79b125 0x987a3b40f676b2850140b0833a710a38ceafad2f7959194f453a9cc727ff3466 0xdcab64250a57517f15162d4c068a0e1c4a0c9cc9f767ae05fffd069c98e2da5d --rpc https://atlantic.dplabs-internal.com --out report.md
```

> Balance deltas compare block-1 to the tx block; other flows in the same block can blur attribution. Cross-check with receipts.
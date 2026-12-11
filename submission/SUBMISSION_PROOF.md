# Submission Boundary & Fee Attribution Proof

- **Environment**: Pharos Atlantic Testnet (Chain ID `688689`)
- **Secret Scan**: Passed configured-key and assignment checks
- **Attribution Method**: Per-transaction `0x53` envelope, `receipt.gasUsed * effectiveGasPrice`, sender balance delta, and decoded Payer policy logs (independent of shared Vault balance noise).

## Confirmed On-Chain Transactions

| Step / Boundary | Type | Receipt Status | Sender | Actual Gas Fee | Fee Bearer | Explorer Link |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `warmup-1-valid-sponsored-tx` | `0x53` | SUCCESS (0x1) | `0x69aE698f...` | `0.000060527 PROS` | Payer (0x0873E89858D3B08da1B7Bd63a8846a12FfdB1356) via SponsorRegistry | [0x3ba340a5b2...](https://atlantic.pharosscan.xyz/tx/0x3ba340a5b2cfbe561605da32772d52e5b0b1400b179d0eef763aef5ee326b0ce) |
| `warmup-2-over-quota-rejection` | `0x53` | SUCCESS (0x1) | `0x69aE698f...` | `0.000043792 PROS` | Payer (0x0873E89858D3B08da1B7Bd63a8846a12FfdB1356) via SponsorRegistry | [0x6b41c4bf2d...](https://atlantic.pharosscan.xyz/tx/0x6b41c4bf2dbc6a3c62e3ea848e896f7d9f20490445746fe61ce525c6eb79b125) |
| `01-identity-and-call-isolation/cSpoofAttempt` | `0x53` | REVERTED (0x0) | `0x9FbDD61A...` | `0.00002912 PROS` | Sender (0x9FbDD61A5445Cfd4D0d5c6AE315a2E38a5d0eD50) | [0x26ab758bc3...](https://atlantic.pharosscan.xyz/tx/0x26ab758bc37e0c874537012ba1bb149ad44795b70b5e6b40216e749658b61cd7) |
| `01-identity-and-call-isolation/aTamperAttempt` | `0x53` | REVERTED (0x0) | `0x69aE698f...` | `0.000027399 PROS` | Sender (0x69aE698fC96cde9cC06133dc2A5bD13c15B879bE) | [0xdcab64250a...](https://atlantic.pharosscan.xyz/tx/0xdcab64250a57517f15162d4c068a0e1c4a0c9cc9f767ae05fffd069c98e2da5d) |
| `01-identity-and-call-isolation/bControlAttempt` | `0x53` | SUCCESS (0x1) | `0xdd672f93...` | `0.000034266 PROS` | Payer (0xfa219F1493D5ee63cEbC266327E40F0A299D431B) via SponsorRegistry | [0x3d3839539e...](https://atlantic.pharosscan.xyz/tx/0x3d3839539e19a18ad772f9a8c8a34541586c5648c8fb410c81271c3889ade4e1) |
| `02-revert-and-ledger-forensics/aRevertStep` | `0x53` | REVERTED (0x0) | `0x69aE698f...` | `0.000034233 PROS` | Payer (0xfa219F1493D5ee63cEbC266327E40F0A299D431B) via SponsorRegistry | [0x3e30a82386...](https://atlantic.pharosscan.xyz/tx/0x3e30a823861c90d26d4399d274ea7abd22011847817ef1011371b5029ebc645c) |
| `02-revert-and-ledger-forensics/aDirectWillPayStep` | `0x2` | SUCCESS (0x1) | `0x69aE698f...` | `0.00002995 PROS` | Sender (0x69aE698fC96cde9cC06133dc2A5bD13c15B879bE) | [0x987a3b40f6...](https://atlantic.pharosscan.xyz/tx/0x987a3b40f676b2850140b0833a710a38ceafad2f7959194f453a9cc727ff3466) |

## Reproduction Commands

```bash
cp .env.example .env   # Reviewer populates held-back A / B / C test keys
npm ci
./lab preflight
npm run challenge:01 -- --broadcast
npm run challenge:02 -- --broadcast
```

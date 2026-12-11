# Submission checklist

## Code and docs

- [x] Reusable source code included (module, tool or application)
- [x] `README.md` explains what it is, intended use and how to run it
- [x] Verification scripts with exact commands, reproducible by another developer
- [ ] No private keys, seed phrases or credentials anywhere (final scan before submit:
      `git grep -i "private"` and review staged files)

## Evidence

- [x] Boundary case 1 demonstrated with a confirmed receipt (C spoof, A tamper)
- [x] Boundary case 2 demonstrated with a confirmed receipt (approved-then-revert)
- [x] Account B control transaction confirmed on the Atlantic explorer
- [x] Initial account and quota snapshots recorded (`submission/evidence/`)
- [x] Fee-attribution write-up using balances, receipts and settlement evidence
- [x] Every confirmed hash linked on https://atlantic.pharosscan.xyz

## Package

- [x] `README.md` filled from `submission/README.template.md`
- [x] `FEE_ATTRIBUTION.md` filled from `submission/FEE_ATTRIBUTION.template.md`
- [x] `report.md` generated (`doctor report ... --out report.md`)
- [x] Boundary evidence JSON collected (`submission/evidence/`)
- [x] `SUBMISSION_PROOF.md` generated (`./lab proof-pack`, 7 confirmed transactions)

## Registration

- [x] Registered: https://forms.gle/7hU3vY5B9r3NMEKi7
- [x] Official `PaymentContext` (v0.19.0) confirmed against our `ISponsor.sol` via the starter kit skill
- [x] Assigned accounts A/B/C received and pre-activated
- [x] Warmup done on Atlantic (valid `0x53` sent; rejection evidence via C/A)

## Submit

- [ ] Repository made public (or reviewer access granted)
- [ ] Submission form filled before the deadline (Dec 19, 2026, 23:59 UTC+8):
      https://forms.gle/MZh3wVj4VYKg8qb36

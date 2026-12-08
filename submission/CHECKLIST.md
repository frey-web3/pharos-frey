# Submission checklist

## Code and docs

- [ ] Reusable source code included (module, tool or application)
- [ ] `README.md` explains what it is, intended use and how to run it
- [ ] Verification scripts with exact commands, reproducible by another developer
- [ ] No private keys, seed phrases or credentials anywhere (`git grep -i "private.key"`)

## Evidence

- [ ] Boundary case 1 demonstrated with a confirmed receipt
- [ ] Boundary case 2 demonstrated with a confirmed receipt
- [ ] Account B control transaction confirmed on the Atlantic explorer
- [ ] Initial account and quota snapshots recorded
- [ ] Fee-attribution write-up using balances, receipts and settlement evidence
- [ ] Every confirmed hash linked on https://atlantic.pharosscan.xyz

## Package

- [ ] `README.md` filled from `submission/README.template.md`
- [ ] `FEE_ATTRIBUTION.md` filled from `submission/FEE_ATTRIBUTION.template.md`
- [ ] `report.md` generated (`doctor report ... --out report.md`)
- [ ] `boundary-evidence.json` generated (`npm run verify:boundary`)

## Registration

- [ ] Registered: https://forms.gle/7hU3vY5B9r3NMEKi7
- [ ] Quickstart accessed and `PaymentContext` replaced with the official interface
- [ ] Assigned accounts A/B/C received and pre-activated
- [ ] Warmup done on Atlantic (valid sponsored tx + intentionally rejected request)

## Submit

- [ ] Submission form filled before the deadline: https://forms.gle/MZh3wVj4VYKg8qb36

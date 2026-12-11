# Atlantic session plan

Step-by-step plan for the live portion of the challenge once `.env` is filled
(copy `.env.example` to `.env`; never commit it).

## 0. Prerequisites

- `.env` has `PHAROS_RPC_URL`/`RPC_URL`, `PRIVATE_KEY_A/B/C`, and the public sponsor
  addresses.
- A and B wallets are activated (they received funds at least once) and have a small
  PROS balance for declines.
- Keep B clean: it is the mandatory control transaction.

## 1. Sanity checks (read-only)

```bash
# Our pool/status view against ChallengeSponsor (quota exercise sponsor)
npx tsx cli/src/index.ts pool \
  --sponsor 0xfa219F1493D5ee63cEbC266327E40F0A299D431B \
  --accounts "$A,$B,$C"

# Starter kit's own preflight: budgets, vault, warnings
cd .reference/starter-kit && ./lab preflight
```

## 2. Warmup (Step 1)

In the starter kit:

```bash
./lab selfcheck
./lab activate --account warmup --broadcast   # optional if already funded
./lab warmup --account warmup --broadcast     # 1 valid 0x53 + 1 rejected, with predictions
```

## 3. Baseline boundary katas (Step 2)

```bash
npm run challenge:01 -- --broadcast   # C spoof + A tamper declined, B control succeeds
npm run challenge:02 -- --broadcast   # A approved then target reverts, quota still burned
npm run challenge:03 -- --broadcast   # optional bonus: concurrent last-slot race
```

Evidence is written under the kit's `evidence/` folder.

## 4. Our deliverable on top

Deploy `QuotaGuardPolicy` (and a target) to Atlantic, fill `SPONSOR_ADDRESS` /
`TARGET_ADDRESS`, then:

```bash
npm run verify:boundary
# then feed the printed hashes into:
npx tsx cli/src/index.ts report <hashes...> --sponsor $SPONSOR_ADDRESS \
  --accounts "$A,$B,$C" --out report.md
```

## 5. Submission

```bash
./lab proof-pack                          # secret scan + SUBMISSION_PROOF.md
```

Fill `submission/README.template.md` and `submission/FEE_ATTRIBUTION.template.md`,
attach `report.md` + `boundary-evidence.json`, then submit via
https://forms.gle/MZh3wVj4VYKg8qb36.

## Safety

- Never commit or share private keys, seed phrases or `.env`.
- Do not target other participants' wallets or sponsors, and do not flood the RPC.
- Report suspected protocol vulnerabilities privately to code@pharos.xyz first.

# Atlantic Testnet notes

Observations collected while preparing the challenge submission. Everything here comes
from public chain data (RPC + explorer) on 2026-12-09; nothing in this file is an official
Pharos statement.

- Network: Pharos Atlantic Testnet, chain ID `688689`
- RPC: `https://atlantic.dplabs-internal.com`
- Explorer: `https://atlantic.pharosscan.xyz`

## Challenge page

- The public Notion page exposes sections 1-5 and 7 only.
- No public Quickstart and no `PaymentContext` field definitions yet; the interface is
  distributed after registration.
- Registration form: https://forms.gle/7hU3vY5B9r3NMEKi7
- Submission form: https://forms.gle/MZh3wVj4VYKg8qb36

## Sponsor contracts

| Role | Address | Code |
|---|---|---|
| Warmup sponsor (FaucetSponsor proxy) | `0x0873E89858D3B08da1B7Bd63a8846a12FfdB1356` | present |
| Core challenge sponsor | `0x78e4F60a08118F57b63f063bAC296cC38a4adA66` | present |

The warmup sponsor is an EIP-1967 proxy:

- implementation: `0x26851c8d750ba93156cde8c84c5aabe46e45f585`
- registry: `0x6971878d08a820dcd2ac83a879752788ade4f6c5` (small, 268 bytes)
- `lockedBalance()`: `999991901404000000000` wei = **999.991901404 PHRS**
- `currentPeriod()`: `20796`
- Source is **not verified** on the explorer, so the ABI below was reconstructed from the
  dispatcher selectors in the implementation bytecode and matched against 4byte.directory.
  Treat it as best-effort, not official.

Reconstructed selectors (partial):

```
currentPeriod()
setPeriodSeconds(uint32)
allowanceOf(address)
setLimit(uint96)
requestWithdraw()
sweep(address,uint256)
registry()
lockedBalance()
owner() / transferOwnership(address) / renounceOwnership()
proxiableUUID() / upgradeToAndCall(address,bytes) / UPGRADE_INTERFACE_VERSION()
```

### `allowanceOf(address)`

Returns two words `(uint256 allowance, uint256 period)`. For all three challenge accounts:

| Account | Allowance | Period |
|---|---|---|
| A | `10000000000000000` wei (0.01 PHRS) | 20796 |
| B | `10000000000000000` wei (0.01 PHRS) | 20796 |
| C | `10000000000000000` wei (0.01 PHRS) | 20796 |

So the warmup sponsorship allowance is live for these addresses. It is a per-period
allowance from the warmup FaucetSponsor, not the core challenge quota.

## Challenge accounts

Addresses supplied by the participant:

| Role | Address |
|---|---|
| A | `0x69aE698fC96cde9cC06133dc2A5bD13c15B879bE` |
| B | `0xdd672f93c5e20092087C436Ea82264392B06d98A` |
| C | `0x9FbDD61A5445Cfd4D0d5c6AE315a2E38a5d0eD50` |

Observed via RPC:

- Balance: `0.019979 PHRS` each (`0x46facb6df7b000`)
- Nonce: `1` each

Explorer for A (B and C share the same balance and nonce but were not opened individually):

- incoming funding: `0xd818e7d0186ce57717a61b27422266796051cf8e2f24c327c62a28873f2626d6`
  (0.02 PHRS from `0x014de0...2495f4d5`)
- outgoing: `0xfac14f79f5ded8323e21359486057ecd68d0c842281950179f1571ddce4c9828`
  (0-value self-transfer, fee 0.000021 PHRS)

The outgoing self-transfer is consistent with a one-time activation step, but activation
status has not been confirmed through an official method.

## Step 2 update (2026-12-11)

Source: the Step 2 guide gist
(https://gist.github.com/code-tsao/92d422995552b995c03150009f3c9249) plus the starter kit
`github.com/code-tsao/pharos-sponsored-tx-challenge-starter-kit` (`v0.20.0`).

- Network version: Atlantic **v0.19.0**, chain ID `688689`, gas token **PROS**.
- New deadline: **Saturday, Dec 19, 2026, 23:59 UTC+8 (15:59 UTC)**; winners around Dec 26.
- New contracts:
  - ChallengeSponsor: `0xfa219F1493D5ee63cEbC266327E40F0A299D431B` (source verified)
  - ReferenceApp: `0x8C8bd92385A2945b1C9Dc3e6E33b4b24E09c0983` (source verified;
    `run(n)` succeeds for `n > 0`, `run(0)` reverts)
- Sponsors: FaucetSponsor for the warmup, ChallengeSponsor for the A/B/C quota
  exercises, TargetedSponsor `0x78e4...dA66` for sponsoring your own app once allowlisted.
- A/B/C budgets on ChallengeSponsor: **A 0.02 PROS** (experiments), **B 0.01 PROS**
  (clean control), **C 0** (rejections). Each approved call reserves
  `gasLimit × maxFeePerGas`; a decline is still included (`status 0x0`) and the sender
  pays gas.
- Official `PaymentContext` (8 fields): `chainId, sender, nonce, gasLimit, maxFeePerGas,
  effectivePriorityFeePerGas, calls[], payerData`; `willPay` selector `0x1e0cf379`.
  This confirms the dispatcher selector found earlier in the FaucetSponsor bytecode.
- SponsorRegistry `0x6971...f6c5` ABI: `lock`, `lockFor`, `setMaxGasPrice`, `withdraw`,
  `claim`, `lockedBalanceOf`, `maxGasPriceOf`, `withdrawalOf`, `getWithdrawDelayBlocks`.
- The starter kit ships an agent skill at `skills/pharos-sponsored-tx/SKILL.md` and
  track starters, including a preflight guard for Track 2.
- Kit update `1f17005` (after our session) sizes the warmup over-quota step at the
  effective gas price and documents BASEFEE `eth_call` previews - matching what we
  observed (reserve at 1 gwei, not the 10 gwei max fee). `485b298` caps the sponsored
  gas estimate in the Track 2 guard.

Note: the public Notion page still shows older figures (v18.0, `PHRS`, campaign window
07-17 Dec). The gist is newer.

## Implication

The sponsorship infrastructure is deployed and the warmup allowance is funded. The likely
blocker is tooling: ordinary wallets cannot build type `0x53` transactions, and the official
format ships with the Quickstart.

## Safety

Only public addresses are recorded here. Never commit private keys, seed phrases or
credentials.

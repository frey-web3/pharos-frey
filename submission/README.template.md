# <Project name>

> Template: replace every `<...>` and delete this note before submitting.

- **Track:** `<1 | 2 | 3>`
- **Team:** `<names / handles>`
- **Repository / directory:** `<link or path>`
- **Network:** Pharos Atlantic Testnet (chain ID `688689`)

## What it is

`<One paragraph: what you built and the intended use.>`

## Why it is useful

`<Problem it solves for other Pharos developers and why it is reusable.>`

## How it works

`<Short explanation, diagram optional. Mention which challenge boundary cases it addresses.>`

## Requirements

- `<Node / Foundry / etc.>`

## Setup

```bash
<install commands>
```

## Reproduce the evidence

```bash
<exact commands, in order - another developer must be able to follow them>
```

## Boundary evidence (summary)

| # | Case | Expected | Observed | Tx hash |
|---|---|---|---|---|
| 1 | `<identity / call isolation>` | `<rejected>` | `<rejected: reason>` | `<0x...>` |
| 2 | `<fee attribution>` | `<quota consumed>` | `<...>` | `<0x...>` |
| 3 | Account B control | `<allowed>` | `<allowed>` | `<0x...>` |

Full details: `report.md` and `boundary-evidence.json`.

## Account and quota snapshots (initial)

| Account | Purpose | Address | Balance (PHRS) | Quota limit | Quota used |
|---|---|---|---|---|---|
| A | authorized | `<0x...>` | `<...>` | `<...>` | `<...>` |
| B | authorized control | `<0x...>` | `<...>` | `<...>` | `<...>` |
| C | unauthorized | `<0x...>` | `<...>` | `<...>` | `<...>` |

## Fee attribution summary

`<Short version of FEE_ATTRIBUTION.md: who paid what, why, and what it proves.>`

## Explorer links

- Account B control transaction: `<https://atlantic.pharosscan.xyz/tx/0x...>`
- Boundary case 1: `<...>`
- Boundary case 2: `<...>`

## Notes and limitations

`<Honest list: what is assumed, what was not tested, what needs the official Quickstart.>`

## Safety

No private keys, seed phrases or credentials are included in this repository.

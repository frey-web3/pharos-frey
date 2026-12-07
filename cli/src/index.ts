#!/usr/bin/env node
import { runPreflight } from "./preflight.js";
import { runAttribute } from "./attribute.js";
import { runPool } from "./pool.js";
import { runReport } from "./report.js";

const HELP = `gasless-doctor - preflight + fee attribution for Pharos sponsored (0x53) transactions

Usage:
  doctor preflight --from 0x.. --to 0x.. [--data 0x..] [--value 0] [--gas-limit N] [--sponsor 0x..] [--rpc URL] [--json]
  doctor attribute <txHash...> [--sponsor 0x..] [--rpc URL] [--json]
  doctor pool --sponsor 0x.. [--accounts 0x..,0x..] [--rpc URL]
  doctor report <txHash...> [--sponsor 0x..] [--accounts 0x..,0x..] [--out report.md] [--rpc URL]

Env:
  RPC_URL   default https://atlantic.dplabs-internal.com
`;

async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);

  switch (command) {
    case "preflight":
      await runPreflight(rest);
      break;
    case "attribute":
      await runAttribute(rest);
      break;
    case "pool":
      await runPool(rest);
      break;
    case "report":
      await runReport(rest);
      break;
    case undefined:
    case "help":
    case "--help":
    case "-h":
      console.log(HELP);
      break;
    default:
      console.error(`unknown command: ${command}\n`);
      console.log(HELP);
      process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});

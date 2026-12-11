import { parseArgs } from "node:util";
import { type Address } from "viem";
import { getClient, shortError } from "./client.js";
import { readPolicyConfig, readQuotas } from "./policy-reader.js";

export async function runPool(argv: string[]): Promise<void> {
  const { values } = parseArgs({
    args: argv,
    options: {
      rpc: { type: "string" },
      sponsor: { type: "string" },
      accounts: { type: "string" },
    },
  });

  if (!values.sponsor) {
    throw new Error("pool: --sponsor is required");
  }

  const client = getClient(values.rpc);
  const sponsor = values.sponsor as Address;
  const accounts = (values.accounts ?? "")
    .split(/[,\s]+/)
    .map((a) => a.trim())
    .filter(Boolean) as Address[];

  try {
    const [config, quotas] = await Promise.all([
      readPolicyConfig(client, sponsor),
      readQuotas(client, sponsor, accounts),
    ]);

    console.log(`sponsor ${sponsor}`);
    console.log(`  paused:            ${config.paused}`);
    console.log(`  maxGasPerCall:     ${config.maxGasPerCall}`);
    console.log(`  maxCallsPerSender: ${config.maxCallsPerSender}`);

    if (accounts.length === 0) {
      console.log("\n(no --accounts 0x..,0x.. provided; showing policy config only)");
      return;
    }

    console.log("\naccount                                     limit           used            remaining       calls");
    for (const q of quotas) {
      console.log(
        `${q.account}  ${q.limit.toString().padEnd(14)}  ${q.used.toString().padEnd(14)}  ${q.remaining.toString().padEnd(14)}  ${q.callsUsed}`,
      );
    }
  } catch (e) {
    throw new Error(`pool: cannot read sponsor ${sponsor}: ${shortError(e)}`);
  }
}

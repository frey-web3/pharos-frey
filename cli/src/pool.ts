import { parseArgs } from "node:util";
import { type Address } from "viem";
import { getClient, shortError } from "./client.js";
import { policyAbi } from "./abi.js";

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
    const [paused, maxGas, window, calls] = await Promise.all([
      client.readContract({ address: sponsor, abi: policyAbi, functionName: "paused" }),
      client.readContract({ address: sponsor, abi: policyAbi, functionName: "maxGasPerCall" }),
      client.readContract({ address: sponsor, abi: policyAbi, functionName: "rateLimitWindow" }),
      client.readContract({ address: sponsor, abi: policyAbi, functionName: "rateLimitCalls" }),
    ]);

    console.log(`sponsor ${sponsor}`);
    console.log(`  paused:            ${paused}`);
    console.log(`  maxGasPerCall:     ${maxGas}`);
    console.log(`  rate limit:        ${calls} calls / ${window}s`);

    if (accounts.length === 0) {
      console.log("\n(no --accounts 0x..,0x.. provided; showing policy config only)");
      return;
    }

    console.log("\naccount                                     limit       used        remaining");
    for (const account of accounts) {
      const [limit, used] = await Promise.all([
        client.readContract({
          address: sponsor,
          abi: policyAbi,
          functionName: "quotaLimit",
          args: [account],
        }),
        client.readContract({
          address: sponsor,
          abi: policyAbi,
          functionName: "quotaUsed",
          args: [account],
        }),
      ]);
      const remaining = limit > used ? limit - used : 0n;
      console.log(
        `${account}  ${limit.toString().padEnd(10)}  ${used.toString().padEnd(10)}  ${remaining}`,
      );
    }
  } catch (e) {
    throw new Error(`pool: cannot read sponsor ${sponsor}: ${shortError(e)}`);
  }
}

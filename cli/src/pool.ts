import { parseArgs } from "node:util";
import { type Address, formatGwei } from "viem";
import { getClient, shortError } from "./client.js";
import { policyAbi, registryAbi } from "./abi.js";

type Client = ReturnType<typeof getClient>;

async function isRegistry(client: Client, address: Address): Promise<boolean> {
  try {
    await client.readContract({
      address,
      abi: registryAbi,
      functionName: "lockedBalanceOf",
      args: ["0x0000000000000000000000000000000000000000"],
    });
    return true;
  } catch {
    return false;
  }
}

async function runRegistryMode(
  client: Client,
  registry: Address,
  accounts: Address[],
): Promise<void> {
  const [paused, delay] = await Promise.all([
    client.readContract({ address: registry, abi: registryAbi, functionName: "paused" }),
    client.readContract({ address: registry, abi: registryAbi, functionName: "getWithdrawDelayBlocks" }),
  ]);

  console.log(`SponsorRegistry ${registry}`);
  console.log(`  paused:              ${paused}`);
  console.log(`  withdraw delay:      ${delay} blocks`);

  if (accounts.length === 0) {
    console.log("\n(no --accounts 0x..,0x.. provided; showing registry config only)");
    return;
  }

  console.log(
    "\naccount                                     locked (wei)        maxGasPrice (gwei)  pending exit",
  );
  for (const account of accounts) {
    const [locked, maxGasPrice, withdrawal] = await Promise.all([
      client.readContract({
        address: registry,
        abi: registryAbi,
        functionName: "lockedBalanceOf",
        args: [account],
      }),
      client.readContract({
        address: registry,
        abi: registryAbi,
        functionName: "maxGasPriceOf",
        args: [account],
      }),
      client.readContract({
        address: registry,
        abi: registryAbi,
        functionName: "withdrawalOf",
        args: [account],
      }),
    ]);
    const [amount, readyBlock] = withdrawal;
    console.log(
      `${account}  ${locked.toString().padEnd(20)}  ${formatGwei(maxGasPrice).padEnd(20)}  ${
        amount === 0n ? "none" : `${amount} wei (ready ${readyBlock})`
      }`,
    );
  }
}

async function runPolicyMode(
  client: Client,
  sponsor: Address,
  accounts: Address[],
): Promise<void> {
  const [paused, maxGasPerCall, maxCallsPerSender] = await Promise.all([
    client.readContract({ address: sponsor, abi: policyAbi, functionName: "paused" }),
    client.readContract({ address: sponsor, abi: policyAbi, functionName: "maxGasPerCall" }),
    client.readContract({ address: sponsor, abi: policyAbi, functionName: "maxCallsPerSender" }),
  ]);

  console.log(`sponsor ${sponsor}`);
  console.log(`  paused:            ${paused}`);
  console.log(`  maxGasPerCall:     ${maxGasPerCall}`);
  console.log(`  maxCallsPerSender: ${maxCallsPerSender}`);

  if (accounts.length === 0) {
    console.log("\n(no --accounts 0x..,0x.. provided; showing policy config only)");
    return;
  }

  console.log(
    "\naccount                                     limit           used            remaining       calls",
  );
  for (const account of accounts) {
    const [limit, used, callsUsed] = await Promise.all([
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
      client.readContract({
        address: sponsor,
        abi: policyAbi,
        functionName: "callsUsed",
        args: [account],
      }),
    ]);
    const remaining = limit > used ? limit - used : 0n;
    console.log(
      `${account}  ${limit.toString().padEnd(14)}  ${used.toString().padEnd(14)}  ${remaining
        .toString()
        .padEnd(14)}  ${callsUsed}`,
    );
  }
}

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
    // Auto-detect: SponsorRegistry has lockedBalanceOf(address), a policy does not.
    if (await isRegistry(client, sponsor)) {
      await runRegistryMode(client, sponsor, accounts);
    } else {
      await runPolicyMode(client, sponsor, accounts);
    }
  } catch (e) {
    throw new Error(`pool: cannot read ${sponsor}: ${shortError(e)}`);
  }
}

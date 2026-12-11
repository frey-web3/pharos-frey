import type { Address } from "viem";
import { getClient } from "./client.js";
import { policyAbi } from "./abi.js";

type Client = ReturnType<typeof getClient>;

export type PolicyConfig = {
  paused: boolean;
  maxGasPerCall: bigint;
  maxCallsPerSender: bigint;
};

export type QuotaRow = {
  account: Address;
  limit: bigint;
  used: bigint;
  remaining: bigint;
  callsUsed: bigint;
};

export async function readPolicyConfig(
  client: Client,
  sponsor: Address,
): Promise<PolicyConfig> {
  const [paused, maxGasPerCall, maxCallsPerSender] = await Promise.all([
    client.readContract({ address: sponsor, abi: policyAbi, functionName: "paused" }),
    client.readContract({ address: sponsor, abi: policyAbi, functionName: "maxGasPerCall" }),
    client.readContract({ address: sponsor, abi: policyAbi, functionName: "maxCallsPerSender" }),
  ]);
  return { paused, maxGasPerCall, maxCallsPerSender };
}

export async function readQuotas(
  client: Client,
  sponsor: Address,
  accounts: Address[],
): Promise<QuotaRow[]> {
  const rows: QuotaRow[] = [];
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
    rows.push({
      account,
      limit,
      used,
      remaining: limit > used ? limit - used : 0n,
      callsUsed,
    });
  }
  return rows;
}

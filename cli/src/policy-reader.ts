import type { Address } from "viem";
import { getClient } from "./client.js";
import { policyAbi } from "./abi.js";

type Client = ReturnType<typeof getClient>;

export type PolicyConfig = {
  paused: boolean;
  maxGasPerCall: bigint;
  rateLimitWindow: bigint;
  rateLimitCalls: bigint;
};

export type QuotaRow = {
  account: Address;
  limit: bigint;
  used: bigint;
  remaining: bigint;
};

export async function readPolicyConfig(
  client: Client,
  sponsor: Address,
): Promise<PolicyConfig> {
  const [paused, maxGasPerCall, rateLimitWindow, rateLimitCalls] = await Promise.all([
    client.readContract({ address: sponsor, abi: policyAbi, functionName: "paused" }),
    client.readContract({ address: sponsor, abi: policyAbi, functionName: "maxGasPerCall" }),
    client.readContract({ address: sponsor, abi: policyAbi, functionName: "rateLimitWindow" }),
    client.readContract({ address: sponsor, abi: policyAbi, functionName: "rateLimitCalls" }),
  ]);
  return { paused, maxGasPerCall, rateLimitWindow, rateLimitCalls };
}

export async function readQuotas(
  client: Client,
  sponsor: Address,
  accounts: Address[],
): Promise<QuotaRow[]> {
  const rows: QuotaRow[] = [];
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
    rows.push({
      account,
      limit,
      used,
      remaining: limit > used ? limit - used : 0n,
    });
  }
  return rows;
}

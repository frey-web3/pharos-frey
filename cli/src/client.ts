import { createPublicClient, defineChain, http } from "viem";

export const pharosAtlantic = defineChain({
  id: 688689,
  name: "Pharos Atlantic Testnet",
  nativeCurrency: { name: "PROS", symbol: "PROS", decimals: 18 },
  rpcUrls: {
    default: { http: ["https://atlantic.dplabs-internal.com"] },
  },
  blockExplorers: {
    default: { name: "PharosScan", url: "https://atlantic.pharosscan.xyz" },
  },
});

export function getClient(rpc?: string) {
  const url = rpc ?? process.env.RPC_URL ?? pharosAtlantic.rpcUrls.default.http[0];
  return createPublicClient({
    chain: pharosAtlantic,
    transport: http(url),
  });
}

export function shortError(e: unknown): string {
  if (e && typeof e === "object") {
    const any = e as Record<string, unknown>;
    if (typeof any.shortMessage === "string") return any.shortMessage;
    if (typeof any.message === "string") return (any.message as string).split("\n")[0];
  }
  return String(e);
}

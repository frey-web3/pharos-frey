/** Pure parsing/classification logic for `doctor attribute`. Kept separate
 * from the CLI so it can be unit tested without an RPC. */

export type RawTx = {
  hash: string;
  from: string;
  to: string | null;
  gas: string;
  gasPrice?: string;
  type?: string;
  blockNumber: string | null;
};

export type RawReceipt = {
  transactionHash: string;
  blockNumber: string;
  from: string;
  to: string | null;
  gasUsed: string;
  effectiveGasPrice?: string;
  status: string;
};

export type FeeBreakdown = {
  gasLimit: bigint;
  gasUsed: bigint;
  price: bigint;
  /** Upfront quota reservation: charged by gas_limit. */
  charged: bigint;
  /** Actual settled fee observed on Atlantic: charged by gas_used. */
  gasUsedStyle: bigint;
};

export function computeFees(tx: RawTx, rc: RawReceipt): FeeBreakdown {
  const gasLimit = BigInt(tx.gas);
  const gasUsed = BigInt(rc.gasUsed);
  const price = BigInt(rc.effectiveGasPrice ?? tx.gasPrice ?? 0);
  return {
    gasLimit,
    gasUsed,
    price,
    charged: gasLimit * price,
    gasUsedStyle: gasUsed * price,
  };
}

/** Relative comparison in basis points (default: 1%). */
export function approxEq(a: bigint, b: bigint, toleranceBps = 100n): boolean {
  const diff = a > b ? a - b : b - a;
  const base = a > b ? a : b;
  if (base === 0n) return diff === 0n;
  return diff * 10_000n <= base * toleranceBps;
}

export type PayerInput = {
  /** Receipt status: "0x1" success, "0x0" reverted. */
  status: string;
  charged: bigint;
  gasUsedStyle: bigint;
  senderDelta: bigint;
  sponsorDelta?: bigint;
};

export function classifyPayer({
  status,
  charged,
  gasUsedStyle,
  senderDelta,
  sponsorDelta,
}: PayerInput): string {
  const prefix = status === "0x0" ? "REVERTED - " : "";
  if (approxEq(-senderDelta, charged)) return `${prefix}SENDER PAID (gasLimit charge)`;
  if (approxEq(-senderDelta, gasUsedStyle)) return `${prefix}SENDER PAID (gasUsed settlement)`;
  if (sponsorDelta !== undefined && approxEq(-sponsorDelta, charged)) {
    return `${prefix}SPONSOR PAID (gasLimit charge)`;
  }
  if (sponsorDelta !== undefined && approxEq(-sponsorDelta, gasUsedStyle)) {
    return `${prefix}SPONSOR PAID (gasUsed settlement)`;
  }
  if (senderDelta === 0n && (sponsorDelta === undefined || sponsorDelta === 0n)) {
    return `${prefix}NO BALANCE CHANGE - reconcile manually`;
  }
  return `${prefix}AMBIGUOUS - reconcile manually`;
}

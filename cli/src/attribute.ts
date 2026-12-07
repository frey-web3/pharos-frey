import { parseArgs } from "node:util";
import { type Address, type Hex, formatEther, formatGwei } from "viem";
import { getClient } from "./client.js";

type RawTx = {
  hash: Hex;
  from: Address;
  to: Address | null;
  gas: Hex;
  gasPrice?: Hex;
  type?: Hex;
  blockNumber: Hex | null;
};

type RawReceipt = {
  transactionHash: Hex;
  blockNumber: Hex;
  from: Address;
  to: Address | null;
  gasUsed: Hex;
  effectiveGasPrice?: Hex;
  status: Hex;
};

type Row = {
  hash: Hex;
  status: string;
  gasLimit: bigint;
  gasUsed: bigint;
  price: bigint;
  charged: bigint;
  gasUsedStyle: bigint;
  senderDelta: bigint;
  sponsorDelta?: bigint;
  verdict: string;
};

function approxEq(a: bigint, b: bigint, toleranceBps = 100n): boolean {
  const diff = a > b ? a - b : b - a;
  const base = a > b ? a : b;
  if (base === 0n) return diff === 0n;
  return diff * 10_000n <= base * toleranceBps;
}

async function balanceAt(
  client: ReturnType<typeof getClient>,
  address: Address,
  blockNumber: bigint,
): Promise<bigint> {
  const hex = await client.request({
    method: "eth_getBalance",
    params: [address, `0x${blockNumber.toString(16)}`],
  });
  return BigInt(hex);
}

export async function runAttribute(argv: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      rpc: { type: "string" },
      sponsor: { type: "string" },
      json: { type: "boolean", default: false },
    },
  });

  if (positionals.length === 0) {
    throw new Error("attribute: provide at least one tx hash");
  }

  const client = getClient(values.rpc);
  const sponsor = values.sponsor as Address | undefined;
  const rows: Row[] = [];

  for (const hash of positionals as Hex[]) {
    const tx = (await client.request({
      method: "eth_getTransactionByHash",
      params: [hash],
    })) as RawTx | null;
    const rc = (await client.request({
      method: "eth_getTransactionReceipt",
      params: [hash],
    })) as RawReceipt | null;

    if (!tx || !rc) {
      console.log(`${hash}: pending or unknown`);
      continue;
    }

    const gasLimit = BigInt(tx.gas);
    const gasUsed = BigInt(rc.gasUsed);
    const price = BigInt(rc.effectiveGasPrice ?? tx.gasPrice ?? 0);
    const charged = gasLimit * price; // Pharos: charged by gas_limit at inclusion
    const gasUsedStyle = gasUsed * price; // Ethereum-style, for comparison
    const block = BigInt(rc.blockNumber);

    const senderAfter = await balanceAt(client, tx.from, block);
    const senderBefore = await balanceAt(client, tx.from, block - 1n);
    const senderDelta = senderAfter - senderBefore;

    let sponsorDelta: bigint | undefined;
    if (sponsor) {
      const sAfter = await balanceAt(client, sponsor, block);
      const sBefore = await balanceAt(client, sponsor, block - 1n);
      sponsorDelta = sAfter - sBefore;
    }

    let verdict: string;
    if (rc.status === "0x0") {
      verdict = "REVERTED (quota consumed)";
    } else if (approxEq(-senderDelta, charged)) {
      verdict = "SENDER PAID (gasLimit charge, Pharos)";
    } else if (approxEq(-senderDelta, gasUsedStyle)) {
      verdict = "SENDER PAID (gasUsed charge, Ethereum-style)";
    } else if (sponsorDelta !== undefined && approxEq(-sponsorDelta, charged)) {
      verdict = "SPONSOR PAID (gasLimit charge, Pharos)";
    } else if (sponsorDelta !== undefined && approxEq(-sponsorDelta, gasUsedStyle)) {
      verdict = "SPONSOR PAID (gasUsed charge, Ethereum-style)";
    } else if (senderDelta === 0n && (sponsorDelta === undefined || sponsorDelta === 0n)) {
      verdict = "NO BALANCE CHANGE - reconcile manually";
    } else {
      verdict = "AMBIGUOUS - reconcile manually";
    }

    rows.push({
      hash,
      status: rc.status === "0x1" ? "success" : "reverted",
      gasLimit,
      gasUsed,
      price,
      charged,
      gasUsedStyle,
      senderDelta,
      sponsorDelta,
      verdict,
    });
  }

  if (values.json) {
    console.log(
      JSON.stringify(
        rows.map((r) => ({
          ...r,
          gasLimit: r.gasLimit.toString(),
          gasUsed: r.gasUsed.toString(),
          price: r.price.toString(),
          charged: r.charged.toString(),
          gasUsedStyle: r.gasUsedStyle.toString(),
          senderDelta: r.senderDelta.toString(),
          sponsorDelta: r.sponsorDelta?.toString(),
        })),
        null,
        2,
      ),
    );
    return;
  }

  for (const r of rows) {
    console.log(`\n${r.hash}`);
    console.log(`  status:            ${r.status}`);
    console.log(`  gasLimit/gasUsed:  ${r.gasLimit} / ${r.gasUsed}`);
    console.log(`  gas price:         ${formatGwei(r.price)} gwei`);
    console.log(`  charged (Pharos):  ${formatEther(r.charged)} PHRS  (gasLimit x price)`);
    console.log(`  ethereum-style:    ${formatEther(r.gasUsedStyle)} PHRS  (gasUsed x price, for comparison)`);
    console.log(`  sender balance Δ:  ${formatEther(r.senderDelta)} PHRS`);
    if (r.sponsorDelta !== undefined) {
      console.log(`  sponsor balance Δ: ${formatEther(r.sponsorDelta)} PHRS`);
    }
    console.log(`  verdict:           ${r.verdict}`);
  }
  console.log(
    "\nNote: balance deltas compare block-1 to the tx block; other flows in the same block can blur attribution. Cross-check with receipts.",
  );
}

import { parseArgs } from "node:util";
import { type Address, type Hex, formatEther, formatGwei } from "viem";
import { getClient } from "./client.js";
import {
  classifyPayer,
  computeFees,
  type RawReceipt,
  type RawTx,
} from "./attribution-core.js";

export type Row = {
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

export type CollectResult = {
  rows: Row[];
  missing: Hex[];
};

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

/** Resolve txs/receipts and attribute fees. Shared by `attribute` and `report`. */
export async function collectRows(
  client: ReturnType<typeof getClient>,
  hashes: Hex[],
  sponsor?: Address,
): Promise<CollectResult> {
  const rows: Row[] = [];
  const missing: Hex[] = [];

  for (const hash of hashes) {
    const tx = (await client.request({
      method: "eth_getTransactionByHash",
      params: [hash],
    })) as RawTx | null;
    const rc = (await client.request({
      method: "eth_getTransactionReceipt",
      params: [hash],
    })) as RawReceipt | null;

    if (!tx || !rc) {
      missing.push(hash);
      continue;
    }

    const fees = computeFees(tx, rc);
    const block = BigInt(rc.blockNumber);

    const senderAfter = await balanceAt(client, tx.from as Address, block);
    const senderBefore = await balanceAt(client, tx.from as Address, block - 1n);
    const senderDelta = senderAfter - senderBefore;

    let sponsorDelta: bigint | undefined;
    if (sponsor) {
      const sAfter = await balanceAt(client, sponsor, block);
      const sBefore = await balanceAt(client, sponsor, block - 1n);
      sponsorDelta = sAfter - sBefore;
    }

    rows.push({
      hash,
      status: rc.status === "0x1" ? "success" : "reverted",
      ...fees,
      senderDelta,
      sponsorDelta,
      verdict: classifyPayer({
        status: rc.status,
        charged: fees.charged,
        gasUsedStyle: fees.gasUsedStyle,
        senderDelta,
        sponsorDelta,
      }),
    });
  }

  return { rows, missing };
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
  const { rows, missing } = await collectRows(client, positionals as Hex[], sponsor);

  for (const hash of missing) {
    console.log(`${hash}: pending or unknown`);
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
    console.log(`  upfront reserve:   ${formatEther(r.charged)} PROS  (gasLimit x price, quota reservation)`);
    console.log(`  settled fee:       ${formatEther(r.gasUsedStyle)} PROS  (gasUsed x price, actual charge)`);
    console.log(`  sender balance Δ:  ${formatEther(r.senderDelta)} PROS`);
    if (r.sponsorDelta !== undefined) {
      console.log(`  sponsor balance Δ: ${formatEther(r.sponsorDelta)} PROS`);
    }
    console.log(`  verdict:           ${r.verdict}`);
  }
  console.log(
    "\nNote: balance deltas compare block-1 to the tx block; other flows in the same block can blur attribution. Cross-check with receipts.",
  );
}

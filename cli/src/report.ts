import { parseArgs } from "node:util";
import { writeFileSync } from "node:fs";
import { type Address, type Hex, formatEther, formatGwei } from "viem";
import { getClient } from "./client.js";
import { collectRows, type Row } from "./attribute.js";
import { readPolicyConfig, readQuotas, type PolicyConfig, type QuotaRow } from "./policy-reader.js";

export type ReportInput = {
  title: string;
  generatedAt: string;
  rpcUrl: string;
  sponsor?: Address;
  policy?: PolicyConfig;
  quotas?: QuotaRow[];
  rows: Row[];
  missing: Hex[];
  command: string;
};

function shortHash(hash: string): string {
  return `${hash.slice(0, 10)}…${hash.slice(-6)}`;
}

/** Pure markdown renderer, unit tested separately from the RPC calls. */
export function renderReport(input: ReportInput): string {
  const lines: string[] = [];

  lines.push(`# ${input.title}`, "");
  lines.push(`- Network: Pharos Atlantic Testnet (chain ID 688689)`);
  lines.push(`- RPC: \`${input.rpcUrl}\``);
  lines.push(`- Generated: ${input.generatedAt}`);
  if (input.sponsor) lines.push(`- Sponsor: \`${input.sponsor}\``);
  lines.push("");

  if (input.policy) {
    lines.push("## Sponsor policy snapshot", "");
    lines.push(`- paused: \`${input.policy.paused}\``);
    lines.push(`- maxGasPerCall: \`${input.policy.maxGasPerCall}\``);
    lines.push(`- maxCallsPerSender: \`${input.policy.maxCallsPerSender}\``);
    lines.push("");

    if (input.quotas && input.quotas.length > 0) {
      lines.push("| Account | Quota limit (wei) | Used (wei) | Remaining (wei) | Calls |");
      lines.push("|---|---|---|---|---|");
      for (const q of input.quotas) {
        lines.push(
          `| \`${q.account}\` | ${q.limit} | ${q.used} | ${q.remaining} | ${q.callsUsed} |`,
        );
      }
      lines.push("");
    }
  }

  lines.push("## Fee attribution", "");
  if (input.rows.length === 0) {
    lines.push("_No transactions resolved._", "");
  } else {
    lines.push(
      "| Tx | Status | gasLimit | gasUsed | Price (gwei) | Charged (PHRS, gasLimit × price) | Ethereum-style (PHRS) | Sender Δ (PHRS) | Sponsor Δ (PHRS) | Verdict |",
    );
    lines.push("|---|---|---|---|---|---|---|---|---|---|");
    for (const r of input.rows) {
      lines.push(
        `| \`${shortHash(r.hash)}\` | ${r.status} | ${r.gasLimit} | ${r.gasUsed} | ${formatGwei(r.price)} | ${formatEther(r.charged)} | ${formatEther(r.gasUsedStyle)} | ${formatEther(r.senderDelta)} | ${r.sponsorDelta !== undefined ? formatEther(r.sponsorDelta) : "-"} | ${r.verdict} |`,
      );
    }
    lines.push("");

    for (const r of input.rows) {
      lines.push(`### \`${r.hash}\``, "");
      lines.push(`- Verdict: **${r.verdict}**`);
      lines.push(`- Charged by Pharos model: ${formatEther(r.charged)} PHRS (gasLimit × price)`);
      lines.push(
        `- Ethereum-style for comparison: ${formatEther(r.gasUsedStyle)} PHRS (gasUsed × price)`,
      );
      lines.push("");
    }
  }

  if (input.missing.length > 0) {
    lines.push("## Unresolved hashes", "");
    for (const h of input.missing) lines.push(`- \`${h}\` (pending or unknown)`);
    lines.push("");
  }

  lines.push("## Required evidence checklist", "");
  lines.push("- [ ] Boundary case 1 (identity / call isolation)");
  lines.push("- [ ] Boundary case 2 (fee attribution / quota accounting)");
  lines.push("- [ ] Account B control transaction");
  lines.push("- [ ] Initial account and quota snapshots");
  lines.push("- [ ] Explorer links for every confirmed hash");
  lines.push("");

  lines.push("## Reproduce", "", "```bash", input.command, "```", "");
  lines.push(
    "> Balance deltas compare block-1 to the tx block; other flows in the same block can blur attribution. Cross-check with receipts.",
  );

  return lines.join("\n");
}

export async function runReport(argv: string[]): Promise<void> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      rpc: { type: "string" },
      sponsor: { type: "string" },
      accounts: { type: "string" },
      out: { type: "string" },
      title: { type: "string", default: "Gasless Doctor Report" },
    },
  });

  if (positionals.length === 0) {
    throw new Error("report: provide at least one tx hash");
  }

  const client = getClient(values.rpc);
  const sponsor = values.sponsor as Address | undefined;
  const accounts = (values.accounts ?? "")
    .split(/[,\s]+/)
    .map((a) => a.trim())
    .filter(Boolean) as Address[];

  const [{ rows, missing }, policy, quotas] = await Promise.all([
    collectRows(client, positionals as Hex[], sponsor),
    sponsor ? readPolicyConfig(client, sponsor) : Promise.resolve(undefined),
    sponsor ? readQuotas(client, sponsor, accounts) : Promise.resolve(undefined),
  ]);

  const rpcUrl = values.rpc ?? process.env.RPC_URL ?? "https://atlantic.dplabs-internal.com";
  const markdown = renderReport({
    title: values.title,
    generatedAt: new Date().toISOString(),
    rpcUrl,
    sponsor,
    policy,
    quotas,
    rows,
    missing,
    command: `doctor report ${argv.join(" ")}`,
  });

  if (values.out) {
    writeFileSync(values.out, markdown);
    console.log(`report written to ${values.out}`);
  } else {
    console.log(markdown);
  }
}

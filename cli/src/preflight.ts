import { parseArgs } from "node:util";
import { type Address, type Hex, formatEther, formatGwei, parseEther } from "viem";
import { getClient, shortError } from "./client.js";
import { policyAbi } from "./abi.js";

export type Finding = { level: "pass" | "warn" | "fail"; check: string; detail: string };

export type InspectParams = {
  from: Address;
  to: Address;
  data: Hex;
  value: bigint;
  gasLimit?: bigint;
  sponsor?: Address;
  payerData?: Hex;
  nonce?: bigint;
  priorityFee?: bigint;
};

export type InspectResult = {
  from: Address;
  to: Address;
  estimate?: bigint;
  gasLimit?: bigint;
  gasPrice?: bigint;
  worstCaseFee?: bigint;
  findings: Finding[];
};

/** Shared by `doctor preflight` and the live UI server. */
export async function inspectTransaction(
  client: ReturnType<typeof getClient>,
  params: InspectParams,
): Promise<InspectResult> {
  const { from, to, data, value, gasLimit, sponsor, payerData, nonce, priorityFee } = params;
  const findings: Finding[] = [];

  let estimate: bigint | undefined;
  try {
    estimate = await client.estimateGas({ account: from, to, value, data });
    findings.push({ level: "pass", check: "estimateGas", detail: `${estimate} gas` });
  } catch (e) {
    findings.push({
      level: "fail",
      check: "simulation",
      detail: `reverts: ${shortError(e)}. An included app-level revert STILL consumes sponsor quota on Pharos.`,
    });
  }

  try {
    await client.call({ account: from, to, value, data });
    findings.push({ level: "pass", check: "eth_call", detail: "executes without revert" });
  } catch (e) {
    findings.push({ level: "fail", check: "eth_call", detail: `reverts: ${shortError(e)}` });
  }

  if (gasLimit === undefined) {
    findings.push({
      level: "warn",
      check: "gasLimit",
      detail:
        estimate !== undefined
          ? `not provided. Suggested ${estimate + estimate / 5n} (estimate + 20%)`
          : "not provided",
    });
  } else if (estimate !== undefined) {
    if (gasLimit < estimate) {
      findings.push({
        level: "fail",
        check: "gasLimit",
        detail: `${gasLimit} < estimate ${estimate}: out-of-gas risk`,
      });
    } else if (gasLimit > (estimate * 12n) / 10n) {
      findings.push({
        level: "warn",
        check: "gasLimit",
        detail: `${gasLimit} is >20% above estimate ${estimate}: the sponsor reserves quota upfront by gas_limit`,
      });
    } else {
      findings.push({
        level: "pass",
        check: "gasLimit",
        detail: `${gasLimit} within 20% of estimate ${estimate}`,
      });
    }
  }

  let gasPrice: bigint | undefined;
  try {
    gasPrice = await client.getGasPrice();
  } catch {
    gasPrice = undefined;
  }

  if (sponsor) {
    const selector = (data.length >= 10 ? data.slice(0, 10) : "0x00000000") as Hex;

    try {
      const [paused, maxGas, allowed, limit, used] = await Promise.all([
        client.readContract({ address: sponsor, abi: policyAbi, functionName: "paused" }),
        client.readContract({ address: sponsor, abi: policyAbi, functionName: "maxGasPerCall" }),
        client.readContract({
          address: sponsor,
          abi: policyAbi,
          functionName: "allowedCall",
          args: [to, selector],
        }),
        client.readContract({
          address: sponsor,
          abi: policyAbi,
          functionName: "quotaLimit",
          args: [from],
        }),
        client.readContract({
          address: sponsor,
          abi: policyAbi,
          functionName: "quotaUsed",
          args: [from],
        }),
      ]);

      findings.push({
        level: paused ? "fail" : "pass",
        check: "policy.paused",
        detail: paused ? "sponsor is paused" : "sponsor active",
      });
      findings.push({
        level: allowed ? "pass" : "fail",
        check: "policy.allowlist",
        detail: allowed
          ? `target ${to} selector ${selector} allowed`
          : `target ${to} selector ${selector} NOT allowed`,
      });

      const remaining = limit > used ? limit - used : 0n;
      findings.push({
        level: remaining > 0n ? "pass" : "fail",
        check: "policy.quota",
        detail: `limit ${limit}, used ${used}, remaining ${remaining}`,
      });

      if (gasLimit !== undefined) {
        const [ok, reason, remainingQuote] = await client.readContract({
          address: sponsor,
          abi: policyAbi,
          functionName: "quote",
          account: from,
          args: [
            {
              chainId: BigInt(client.chain.id),
              sender: from,
              nonce: nonce ?? 0n,
              gasLimit: BigInt(gasLimit),
              maxFeePerGas: gasPrice ?? 0n,
              effectivePriorityFeePerGas: priorityFee ?? 0n,
              calls: [{ to, value, data }],
              payerData: payerData ?? "0x",
            },
          ],
        });
        findings.push({
          level: ok ? "pass" : "fail",
          check: "policy.quote",
          detail: ok
            ? `would approve, remaining after: ${remainingQuote > gasLimit ? remainingQuote - gasLimit : 0n}`
            : `would REJECT: ${reason}`,
        });
      } else {
        findings.push({
          level: "warn",
          check: "policy.quote",
          detail: "skipped (provide --gas-limit)",
        });
      }

      if (gasLimit !== undefined && gasLimit > maxGas) {
        findings.push({
          level: "fail",
          check: "policy.maxGasPerCall",
          detail: `${gasLimit} > sponsor cap ${maxGas}`,
        });
      }
    } catch (e) {
      findings.push({
        level: "fail",
        check: "policy",
        detail: `cannot read sponsor ${sponsor}: ${shortError(e)}`,
      });
    }
  }

  const worstCaseFee =
    gasLimit !== undefined && gasPrice !== undefined ? gasLimit * gasPrice : undefined;

  return { from, to, estimate, gasLimit, gasPrice, worstCaseFee, findings };
}

export async function runPreflight(argv: string[]): Promise<void> {
  const { values } = parseArgs({
    args: argv,
    options: {
      rpc: { type: "string" },
      from: { type: "string" },
      to: { type: "string" },
      data: { type: "string", default: "0x" },
      value: { type: "string", default: "0" },
      "gas-limit": { type: "string" },
      sponsor: { type: "string" },
      "payer-data": { type: "string", default: "0x" },
      nonce: { type: "string", default: "0" },
      "priority-fee": { type: "string", default: "0" },
      json: { type: "boolean", default: false },
    },
  });

  if (!values.from || !values.to) {
    throw new Error("preflight: --from and --to are required");
  }

  const client = getClient(values.rpc);
  const result = await inspectTransaction(client, {
    from: values.from as Address,
    to: values.to as Address,
    data: values.data as Hex,
    value: parseEther(values.value),
    gasLimit: values["gas-limit"] ? BigInt(values["gas-limit"]) : undefined,
    sponsor: values.sponsor as Address | undefined,
    payerData: values["payer-data"] as Hex,
    nonce: BigInt(values.nonce),
    priorityFee: BigInt(values["priority-fee"]),
  });

  const failed = result.findings.some((f) => f.level === "fail");
  const warned = result.findings.some((f) => f.level === "warn");

  if (values.json) {
    console.log(
      JSON.stringify(
        {
          from: result.from,
          to: result.to,
          estimate: result.estimate?.toString(),
          gasLimit: result.gasLimit?.toString(),
          gasPrice: result.gasPrice?.toString(),
          worstCaseFee: result.worstCaseFee?.toString(),
          findings: result.findings,
        },
        null,
        2,
      ),
    );
  } else {
    console.log(`preflight ${result.from} -> ${result.to}`);
    for (const f of result.findings) {
      console.log(`  [${f.level.toUpperCase()}] ${f.check}: ${f.detail}`);
    }
    if (result.gasPrice !== undefined) {
      console.log(`  gas price: ${formatGwei(result.gasPrice)} gwei`);
    }
    if (result.worstCaseFee !== undefined) {
      console.log(
        `  worst-case upfront reserve: ${formatEther(result.worstCaseFee)} PROS (gasLimit x gasPrice; quota is reserved upfront, fees settle by gasUsed)`,
      );
    }
    console.log(
      failed
        ? "\nRESULT: BLOCK - fix failures before broadcasting"
        : warned
          ? "\nRESULT: OK with warnings"
          : "\nRESULT: OK",
    );
  }

  if (failed) process.exitCode = 1;
}

import { parseArgs } from "node:util";
import { type Address, type Hex, formatEther, formatGwei, parseEther } from "viem";
import { getClient, shortError } from "./client.js";
import { policyAbi } from "./abi.js";

type Finding = { level: "pass" | "warn" | "fail"; check: string; detail: string };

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
  const from = values.from as Address;
  const to = values.to as Address;
  const value = parseEther(values.value);
  const data = values.data as Hex;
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

  const gasLimit = values["gas-limit"] ? BigInt(values["gas-limit"]) : undefined;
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
        detail: `${gasLimit} is >20% above estimate ${estimate}: Pharos charges fees by gas_limit at inclusion and refunds do not reduce the charge`,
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

  if (values.sponsor) {
    const sponsor = values.sponsor as Address;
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
              nonce: BigInt(values.nonce),
              gasLimit: BigInt(gasLimit),
              maxFeePerGas: gasPrice ?? 0n,
              effectivePriorityFeePerGas: BigInt(values["priority-fee"] ?? "0"),
              calls: [{ to, value, data }],
              payerData: values["payer-data"] as Hex,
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

  const worstCaseFee = gasLimit !== undefined && gasPrice !== undefined ? gasLimit * gasPrice : undefined;
  const failed = findings.some((f) => f.level === "fail");
  const warned = findings.some((f) => f.level === "warn");

  if (values.json) {
    console.log(
      JSON.stringify(
        {
          from,
          to,
          estimate: estimate?.toString(),
          gasLimit: gasLimit?.toString(),
          gasPrice: gasPrice?.toString(),
          worstCaseFee: worstCaseFee?.toString(),
          findings,
        },
        null,
        2,
      ),
    );
  } else {
    console.log(`preflight ${from} -> ${to}`);
    for (const f of findings) {
      console.log(`  [${f.level.toUpperCase()}] ${f.check}: ${f.detail}`);
    }
    if (gasPrice !== undefined) {
      console.log(`  gas price: ${formatGwei(gasPrice)} gwei`);
    }
    if (worstCaseFee !== undefined) {
      console.log(
        `  worst-case upfront reserve: ${formatEther(worstCaseFee)} PROS (gasLimit x gasPrice; quota is reserved upfront, fees settle by gasUsed)`,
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

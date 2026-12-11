import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { type Address, type Hex, parseEther } from "viem";
import { getClient, shortError } from "./client.js";
import { inspectTransaction } from "./preflight.js";
import { collectRows } from "./attribute.js";
import { challengeSponsorAbi } from "./abi.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const UI_DIR = path.join(ROOT, "ui");

const DEFAULT_CHALLENGE_SPONSOR =
  process.env.PHAROS_CHALLENGE_SPONSOR ?? "0xfa219F1493D5ee63cEbC266327E40F0A299D431B";
const DEFAULT_ACCOUNTS = (
  process.env.CHALLENGE_ACCOUNTS ??
  "0x69aE698fC96cde9cC06133dc2A5bD13c15B879bE,0xdd672f93c5e20092087C436Ea82264392B06d98A,0x9FbDD61A5445Cfd4D0d5c6AE315a2E38a5d0eD50"
)
  .split(/[,\s]+/)
  .filter(Boolean) as Address[];

const STATIC: Record<string, { file: string; mime: string }> = {
  "/": { file: "index.html", mime: "text/html; charset=utf-8" },
  "/index.html": { file: "index.html", mime: "text/html; charset=utf-8" },
  "/app.js": { file: "app.js", mime: "text/javascript; charset=utf-8" },
  "/style.css": { file: "style.css", mime: "text/css; charset=utf-8" },
};

function json(res: ServerResponse, code: number, body: unknown): void {
  res.writeHead(code, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2));
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  return raw ? JSON.parse(raw) : {};
}

function splitAccounts(input: string | null | undefined): Address[] {
  if (!input) return DEFAULT_ACCOUNTS;
  return input
    .split(/[,\s]+/)
    .map((a) => a.trim())
    .filter(Boolean) as Address[];
}

async function overview(url: URL) {
  const client = getClient(url.searchParams.get("rpc") ?? undefined);
  const sponsor = (url.searchParams.get("sponsor") ?? DEFAULT_CHALLENGE_SPONSOR) as Address;
  const accounts = splitAccounts(url.searchParams.get("accounts"));

  const [paused, target, selector, maxGas, vault, blockNumber] = await Promise.all([
    client.readContract({ address: sponsor, abi: challengeSponsorAbi, functionName: "paused" }),
    client.readContract({ address: sponsor, abi: challengeSponsorAbi, functionName: "allowedTarget" }),
    client.readContract({ address: sponsor, abi: challengeSponsorAbi, functionName: "allowedSelector" }),
    client.readContract({ address: sponsor, abi: challengeSponsorAbi, functionName: "maxGasLimitPerTx" }),
    client.readContract({ address: sponsor, abi: challengeSponsorAbi, functionName: "vaultStatus" }),
    client.getBlockNumber(),
  ]);

  const rows = [];
  for (const account of accounts) {
    const [remaining, granted] = await Promise.all([
      client.readContract({
        address: sponsor,
        abi: challengeSponsorAbi,
        functionName: "remainingBudgetWei",
        args: [account],
      }),
      client.readContract({
        address: sponsor,
        abi: challengeSponsorAbi,
        functionName: "granted",
        args: [account],
      }),
    ]);
    rows.push({ address: account, remaining, granted });
  }

  return {
    rpc: client.chain.rpcUrls.default.http[0],
    blockNumber,
    sponsor,
    paused,
    target,
    selector,
    maxGas,
    vault: {
      locked: vault[0],
      maxGasPrice: vault[1],
      pendingExit: vault[2],
      exitReadyBlock: vault[3],
    },
    accounts: rows,
  };
}

async function preflight(body: Record<string, unknown>) {
  const client = getClient((body.rpc as string) ?? undefined);
  const result = await inspectTransaction(client, {
    from: body.from as Address,
    to: body.to as Address,
    data: ((body.data as string) ?? "0x") as Hex,
    value: parseEther(String(body.value ?? "0")),
    gasLimit: body.gasLimit ? BigInt(body.gasLimit as string) : undefined,
    sponsor: body.sponsor ? (body.sponsor as Address) : undefined,
    payerData: ((body.payerData as string) ?? "0x") as Hex,
    nonce: body.nonce ? BigInt(body.nonce as string) : 0n,
  });
  return result;
}

async function attribute(url: URL) {
  const client = getClient(url.searchParams.get("rpc") ?? undefined);
  const hashes = (url.searchParams.get("hashes") ?? "")
    .split(/[,\s]+/)
    .filter(Boolean) as Hex[];
  if (hashes.length === 0) throw new Error("attribute: hashes query param is required");
  const sponsor = (url.searchParams.get("sponsor") as Address | null) ?? undefined;
  const { rows, missing } = await collectRows(client, hashes, sponsor);
  return { rows, missing };
}

type EvidenceTx = {
  label: string;
  hash: string;
  status: string;
  fee: string;
  bearer: string;
  url: string;
};

function collectEvidenceTxs(node: unknown, out: EvidenceTx[], label = ""): void {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    node.forEach((v, i) => collectEvidenceTxs(v, out, `${label}[${i}]`));
    return;
  }
  const obj = node as Record<string, unknown>;
  const forensics = obj.forensics as Record<string, unknown> | undefined;
  if (forensics?.found) {
    out.push({
      label: label || String(obj.label ?? ""),
      hash: String(forensics.txHash),
      status: String(forensics.status),
      fee: String(forensics.actualGasFeePros ?? ""),
      bearer: String(forensics.feeBearer ?? ""),
      url: String(forensics.explorerUrl),
    });
  } else if (obj.txHash && obj.explorerUrl) {
    out.push({
      label: String(obj.label ?? label),
      hash: String(obj.txHash),
      status: String(obj.status ?? ""),
      fee: String(obj.actualGasFeePros ?? ""),
      bearer: String(obj.feeBearer ?? ""),
      url: String(obj.explorerUrl),
    });
  }
  for (const [k, v] of Object.entries(obj)) {
    if (k === "forensics") continue;
    collectEvidenceTxs(v, out, label ? `${label}.${k}` : k);
  }
}

async function evidence() {
  const dir = path.join(ROOT, "submission", "evidence");
  const names = (await readFileNames(dir)).filter((n) => n.endsWith(".json"));
  const files = [];
  for (const name of names) {
    const data = JSON.parse(await readFile(path.join(dir, name), "utf8"));
    const txs: EvidenceTx[] = [];
    collectEvidenceTxs(data, txs);
    const seen = new Set<string>();
    const unique = txs.filter((t) => (seen.has(t.hash) ? false : (seen.add(t.hash), true)));
    files.push({ name, verdict: data.verdict ?? null, txs: unique });
  }
  return { files };
}

async function readFileNames(dir: string): Promise<string[]> {
  const fs = await import("node:fs/promises");
  return fs.readdir(dir);
}

async function staticFile(res: ServerResponse, entry: { file: string; mime: string }): Promise<void> {
  const content = await readFile(path.join(UI_DIR, entry.file));
  res.writeHead(200, { "content-type": entry.mime });
  res.end(content);
}

export async function runServe(argv: string[]): Promise<void> {
  const { values } = parseArgs({
    args: argv,
    options: {
      port: { type: "string", default: "4173" },
      rpc: { type: "string" },
    },
  });

  const port = Number(values.port);
  const rpc = values.rpc;

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", `http://localhost:${port}`);
      const entry = STATIC[url.pathname];

      if (req.method === "GET" && entry) {
        await staticFile(res, entry);
      } else if (req.method === "GET" && url.pathname === "/api/overview") {
        if (rpc) url.searchParams.set("rpc", rpc);
        json(res, 200, await overview(url));
      } else if (req.method === "POST" && url.pathname === "/api/preflight") {
        const body = await readJson(req);
        if (rpc && !body.rpc) body.rpc = rpc;
        json(res, 200, await preflight(body));
      } else if (req.method === "GET" && url.pathname === "/api/attribute") {
        if (rpc) url.searchParams.set("rpc", rpc);
        json(res, 200, await attribute(url));
      } else if (req.method === "GET" && url.pathname === "/api/evidence") {
        json(res, 200, await evidence());
      } else {
        res.writeHead(404, { "content-type": "text/plain" });
        res.end("not found");
      }
    } catch (e) {
      json(res, 500, { error: shortError(e) });
    }
  });

  server.listen(port, () => {
    console.log(`gasless-doctor UI on http://127.0.0.1:${port}${rpc ? ` (rpc ${rpc})` : ""}`);
  });
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  runServe(process.argv.slice(2)).catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  });
}

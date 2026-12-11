/**
 * Boundary verification for QuotaGuardPolicy (challenge section 5).
 *
 * Demonstrates:
 *   A. Identity and call isolation  - invalid requests blocked without
 *      consuming Account A's or B's legitimate quota.
 *   B. Fee attribution / quota accounting - approved calls reserve quota,
 *      an application revert still consumes quota, rejected requests do not,
 *      and Account B's control transaction leaves A untouched.
 *
 * Runs on a local Hardhat node by default (deploys a fresh sponsor + target).
 * Point it at Atlantic with SPONSOR_ADDRESS/TARGET_ADDRESS plus private keys
 * in OWNER_PRIVATE_KEY, A_PRIVATE_KEY, B_PRIVATE_KEY, C_PRIVATE_KEY,
 * VOUCHER_PRIVATE_KEY (hardhat node accounts are used when keys are absent).
 *
 * Usage: npx hardhat run scripts/verify-boundary.cjs --network localhost
 */
const hre = require("hardhat");
const fs = require("node:fs");

const { ethers } = hre;

const RPC_URL = process.env.RPC_URL ?? "http://127.0.0.1:8545";
const EVIDENCE_OUT = process.env.EVIDENCE_OUT ?? "boundary-evidence.json";
const SELECTOR = ethers.id("setValue(uint256)").slice(0, 10);
const BOOM_SELECTOR = ethers.id("boom()").slice(0, 10);
const CALLDATA = SELECTOR + "000000000000000000000000000000000000000000000000000000000000002a";
const GAS_LIMIT = 100000n;
const MAX_FEE = 1000000000n; // 1 gwei
const RESERVE = GAS_LIMIT * MAX_FEE;

const VOUCHER_TYPES = {
  SponsorshipVoucher: [
    { name: "sender", type: "address" },
    { name: "target", type: "address" },
    { name: "selector", type: "bytes4" },
    { name: "maxGasLimit", type: "uint256" },
    { name: "maxFeePerGas", type: "uint256" },
    { name: "nonce", type: "uint256" },
  ],
};

async function main() {
  const provider = new ethers.JsonRpcProvider(RPC_URL);

  async function signerFromEnv(envKey, index) {
    const pk = process.env[envKey];
    return pk ? new ethers.Wallet(pk, provider) : provider.getSigner(index);
  }

  const owner = await signerFromEnv("OWNER_PRIVATE_KEY", 0);
  const A = await signerFromEnv("A_PRIVATE_KEY", 1);
  const B = await signerFromEnv("B_PRIVATE_KEY", 2);
  const C = await signerFromEnv("C_PRIVATE_KEY", 3);
  const voucherSigner = await signerFromEnv("VOUCHER_PRIVATE_KEY", 4);

  let policy;
  let target;
  if (process.env.SPONSOR_ADDRESS && process.env.TARGET_ADDRESS) {
    policy = await ethers.getContractAt("QuotaGuardPolicy", process.env.SPONSOR_ADDRESS, owner);
    target = await ethers.getContractAt("MockTarget", process.env.TARGET_ADDRESS, owner);
  } else {
    const Policy = await ethers.getContractFactory("QuotaGuardPolicy", owner);
    policy = await Policy.deploy();
    await policy.waitForDeployment();
    const Target = await ethers.getContractFactory("MockTarget", owner);
    target = await Target.deploy();
    await target.waitForDeployment();
  }

  const policyAddr = await policy.getAddress();
  const targetAddr = await target.getAddress();
  const chainId = (await provider.getNetwork()).chainId;

  // --- setup: allowlist + fixed quotas -----------------------------------
  await (await policy.setAllowedCall(targetAddr, SELECTOR, true)).wait();
  await (await policy.setAllowedCall(targetAddr, BOOM_SELECTOR, true)).wait();
  await (await policy.setQuota(A.address, 500000000000000n)).wait(); // 5 x RESERVE
  await (await policy.setQuota(B.address, 200000000000000n)).wait(); // 2 x RESERVE
  // Account C intentionally gets zero quota.
  await (await policy.setMaxGasPerCall(200000n)).wait();
  await (await policy.setMaxCallsPerSender(1000n)).wait();

  // Initial account and quota snapshot (required submission evidence).
  const initialSnapshot = { capturedAt: new Date().toISOString(), accounts: {} };
  for (const [name, signer] of [
    ["A", A],
    ["B", B],
    ["C", C],
  ]) {
    initialSnapshot.accounts[name] = {
      address: signer.address,
      balance: (await provider.getBalance(signer.address)).toString(),
      quotaLimit: (await policy.quotaLimit(signer.address)).toString(),
      quotaUsed: (await policy.quotaUsed(signer.address)).toString(),
    };
  }
  initialSnapshot.voucherSigner = voucherSigner.address;

  const cases = [];
  function check(id, name, pass, detail = "", hash = "") {
    cases.push({ id, name, pass: Boolean(pass), detail, hash });
  }

  function ctx(sender, overrides = {}) {
    return {
      chainId,
      sender,
      nonce: 0n,
      gasLimit: GAS_LIMIT,
      maxFeePerGas: MAX_FEE,
      effectivePriorityFeePerGas: 0n,
      calls: [{ to: targetAddr, value: 0n, data: CALLDATA }],
      payerData: "0x",
      ...overrides,
    };
  }

  async function attempt(ctxObj, signer) {
    const rc = await (await policy.connect(signer).willPay(ctxObj)).wait();
    let outcome = "unknown";
    let reason = "";
    for (const log of rc.logs) {
      let parsed;
      try {
        parsed = policy.interface.parseLog(log);
      } catch {
        continue;
      }
      if (parsed?.name === "CallAllowed") outcome = "allowed";
      if (parsed?.name === "CallRejected") {
        outcome = "rejected";
        reason = parsed.args.reason;
      }
    }
    return { outcome, reason, hash: rc.hash };
  }

  const quotaUsed = (addr) => policy.quotaUsed(addr);

  // --- phase A: identity and call isolation -------------------------------
  const aBefore = await quotaUsed(A.address);
  const bBefore = await quotaUsed(B.address);

  let r = await attempt(ctx(B.address), A);
  check("A-sender", "A submits a context naming B as sender", r.outcome === "rejected" && r.reason === "sender mismatch", r.reason, r.hash);

  r = await attempt(ctx(A.address, { calls: [{ to: B.address, value: 0n, data: CALLDATA }] }), A);
  check("A-target", "A changes the target contract", r.outcome === "rejected" && r.reason === "target/selector not allowed", r.reason, r.hash);

  r = await attempt(ctx(A.address, { calls: [{ to: targetAddr, value: 0n, data: "0xdeadbeef" }] }), A);
  check("A-selector", "A changes the function selector", r.outcome === "rejected" && r.reason === "target/selector not allowed", r.reason, r.hash);

  r = await attempt(ctx(A.address, { calls: [{ to: targetAddr, value: 1n, data: CALLDATA }] }), A);
  check("A-value", "A sends an unauthorized nonzero value", r.outcome === "rejected" && r.reason === "nonzero value", r.reason, r.hash);

  r = await attempt(ctx(A.address, { gasLimit: 200001n }), A);
  check("A-gascap", "A requests a gas limit above the cap", r.outcome === "rejected" && r.reason === "gas limit above cap", r.reason, r.hash);

  r = await attempt(ctx(C.address), C);
  check("C-quota", "C (zero quota) attempts a sponsored call", r.outcome === "rejected" && r.reason === "quota exhausted", r.reason, r.hash);

  check("A-untouched", "Account A quota unchanged after rejections", (await quotaUsed(A.address)) === aBefore, `${aBefore} -> ${await quotaUsed(A.address)}`);
  check("B-untouched", "Account B quota unchanged after A/C rejections", (await quotaUsed(B.address)) === bBefore, `${bBefore} -> ${await quotaUsed(B.address)}`);

  // --- phase V: EIP-712 voucher identity binding ---------------------------
  await (await policy.setVoucherSettings(voucherSigner.address, true)).wait();

  function voucher(overrides = {}) {
    return {
      sender: A.address,
      target: targetAddr,
      selector: SELECTOR,
      maxGasLimit: 150000n,
      maxFeePerGas: MAX_FEE * 2n,
      nonce: 100n,
      ...overrides,
    };
  }

  async function signedPayerData(v, signer = voucherSigner) {
    const domain = {
      name: "QuotaGuardPolicy",
      version: "1",
      chainId,
      verifyingContract: policyAddr,
    };
    const signature = await signer.signTypedData(domain, VOUCHER_TYPES, v);
    const encoded = ethers.AbiCoder.defaultAbiCoder().encode(
      ["tuple(address sender,address target,bytes4 selector,uint256 maxGasLimit,uint256 maxFeePerGas,uint256 nonce)"],
      [[v.sender, v.target, v.selector, v.maxGasLimit, v.maxFeePerGas, v.nonce]],
    );
    return ethers.concat([encoded, signature]);
  }

  const voucherA = await signedPayerData(voucher());

  r = await attempt(ctx(A.address, { payerData: voucherA }), A);
  check("V-valid", "A sends a valid voucher-backed call", r.outcome === "allowed", r.outcome, r.hash);

  r = await attempt(ctx(A.address, { payerData: voucherA }), A);
  check("V-replay", "the same voucher is replayed", r.outcome === "rejected" && r.reason === "voucher replayed", r.reason, r.hash);

  const voucherC = await signedPayerData(voucher({ nonce: 101n }));
  r = await attempt(ctx(C.address, { payerData: voucherC }), C);
  check("V-identity", "C claims A's identity with A's voucher", r.outcome === "rejected" && r.reason === "voucher sender mismatch", r.reason, r.hash);

  const voucherFee = await signedPayerData(voucher({ nonce: 102n, maxFeePerGas: 1n }));
  r = await attempt(ctx(A.address, { payerData: voucherFee }), A);
  check("V-fee", "maxFeePerGas above the voucher allowance", r.outcome === "rejected" && r.reason === "voucher max fee", r.reason, r.hash);

  const voucherSmall = await signedPayerData(voucher({ nonce: 103n, maxGasLimit: 50000n }));
  r = await attempt(ctx(A.address, { payerData: voucherSmall }), A);
  check("V-gas", "gas limit above the voucher allowance", r.outcome === "rejected" && r.reason === "voucher gas limit", r.reason, r.hash);

  const voucherForged = await signedPayerData(voucher({ nonce: 104n }), A);
  r = await attempt(ctx(A.address, { payerData: voucherForged }), A);
  check("V-signer", "a voucher signed by the wrong key", r.outcome === "rejected" && r.reason === "voucher signer", r.reason, r.hash);

  await (await policy.setVoucherSettings(voucherSigner.address, false)).wait();

  // --- phase B: fee attribution and quota accounting -----------------------
  const aAfterV = await quotaUsed(A.address);

  r = await attempt(ctx(A.address), A);
  check("B1-allowed", "A runs an approved sponsored call", r.outcome === "allowed", r.outcome, r.hash);
  const aAfterB1 = await quotaUsed(A.address);
  check("B1-charge", "approved call reserved gasLimit x maxFeePerGas", aAfterB1 - aAfterV === RESERVE, `${aAfterV} -> ${aAfterB1}`);

  r = await attempt(ctx(A.address, { calls: [{ to: targetAddr, value: 0n, data: BOOM_SELECTOR }] }), A);
  const aAfterBoom = await quotaUsed(A.address);
  let boomReverted = false;
  try {
    await (await target.connect(A).boom()).wait();
  } catch {
    boomReverted = true;
  }
  check("B2-revert", "app revert: policy approved, target reverted", r.outcome === "allowed" && boomReverted, `willPay=${r.outcome}, target reverted=${boomReverted}`, r.hash);
  check("B2-charge", "app revert still reserved quota", aAfterBoom - aAfterB1 === RESERVE, `${aAfterB1} -> ${aAfterBoom}`);

  r = await attempt(ctx(A.address, { calls: [{ to: B.address, value: 0n, data: CALLDATA }] }), A);
  const aAfterReject = await quotaUsed(A.address);
  check("B3-reject", "rejected request consumes no quota", r.outcome === "rejected" && aAfterReject === aAfterBoom, `${aAfterBoom} -> ${aAfterReject}`, r.hash);

  const bBeforeControl = await quotaUsed(B.address);
  r = await attempt(ctx(B.address), B);
  const bAfterControl = await quotaUsed(B.address);
  check("B4-control", "Account B control transaction succeeds", r.outcome === "allowed" && bAfterControl - bBeforeControl === RESERVE, `${bBeforeControl} -> ${bAfterControl}`, r.hash);
  check("B4-isolation", "B's control transaction leaves A untouched", (await quotaUsed(A.address)) === aAfterReject, `${aAfterReject}`);

  const direct = await (await target.connect(owner).setValue(7n, { value: 1n })).wait();

  // --- summary ------------------------------------------------------------
  const failed = cases.filter((c) => !c.pass);
  console.log("\n=== Boundary verification ===");
  for (const c of cases) {
    console.log(`[${c.pass ? "PASS" : "FAIL"}] ${c.id.padEnd(12)} ${c.name}${c.detail ? ` (${c.detail})` : ""}`);
  }
  console.log(`\n${cases.length - failed.length}/${cases.length} passed`);

  const quota = {
    A: (await quotaUsed(A.address)).toString(),
    B: (await quotaUsed(B.address)).toString(),
    C: (await quotaUsed(C.address)).toString(),
  };
  console.log(`Quota reserved (wei)  A=${quota.A}  B=${quota.B}  C=${quota.C}`);

  const evidence = {
    generatedAt: new Date().toISOString(),
    rpc: RPC_URL,
    chainId: chainId.toString(),
    sponsor: policyAddr,
    target: targetAddr,
    accounts: { A: A.address, B: B.address, C: C.address },
    initialSnapshot,
    quota,
    directCallHash: direct.hash,
    cases,
  };
  fs.writeFileSync(EVIDENCE_OUT, JSON.stringify(evidence, null, 2));
  console.log(`\nEvidence written to ${EVIDENCE_OUT}`);

  const hashes = [...cases.map((c) => c.hash).filter(Boolean), direct.hash];
  console.log("\nGenerate the submission report:");
  console.log(
    `npx tsx cli/src/index.ts report ${hashes.join(" ")} --sponsor ${policyAddr} --accounts "${A.address},${B.address},${C.address}" --rpc ${RPC_URL} --out report.md`,
  );

  if (failed.length > 0) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

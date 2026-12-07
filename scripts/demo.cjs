const hre = require("hardhat");

async function main() {
  const [owner, alice, bob] = await hre.ethers.getSigners();

  const Policy = await hre.ethers.getContractFactory("QuotaGuardPolicy");
  const policy = await Policy.deploy();
  await policy.waitForDeployment();

  const Target = await hre.ethers.getContractFactory("MockTarget");
  const target = await Target.deploy();
  await target.waitForDeployment();

  const policyAddr = await policy.getAddress();
  const targetAddr = await target.getAddress();
  const selector = hre.ethers.id("setValue(uint256)").slice(0, 10);
  const data = selector + "000000000000000000000000000000000000000000000000000000000000002a";

  await policy.setAllowedCall(targetAddr, selector, true);
  await policy.setQuota(alice.address, 500000n);
  await policy.setQuota(bob.address, 200000n);
  await policy.setMaxGasPerCall(200000n);
  await policy.setRateLimit(60n, 10n);

  const ctx = (payer, targetAddr_, nonce, gasLimit) => ({
    payer,
    target: targetAddr_,
    selector,
    value: 0n,
    gasLimit,
    maxFeePerGas: 1n,
    payerData: "0x",
    nonce,
  });

  // allowed sponsored call (Account A)
  const r1 = await (await policy.connect(alice).willPay(ctx(alice.address, targetAddr, 0n, 100000n))).wait();
  // rejected request (bad target) - must not consume quota
  const r2 = await (await policy.connect(alice).willPay(ctx(alice.address, bob.address, 1n, 100000n))).wait();
  // Account B control transaction
  const r3 = await (await policy.connect(bob).willPay(ctx(bob.address, targetAddr, 0n, 100000n))).wait();
  console.log("A allowed:", r1.status === 1, "| A rejected:", r2.status === 1, "| B control:", r3.status === 1);

  // a plain on-chain tx for the attribution demo
  const tx = await target.connect(owner).setValue(7n, { value: 1n });
  const rc = await tx.wait();

  console.log("POLICY=" + policyAddr);
  console.log("TARGET=" + targetAddr);
  console.log("ALICE=" + alice.address);
  console.log("BOB=" + bob.address);
  console.log("SELECTOR=" + selector);
  console.log("DATA=" + data);
  console.log("TX=" + rc.hash);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

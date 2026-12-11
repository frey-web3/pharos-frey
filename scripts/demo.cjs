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
  await policy.setQuota(alice.address, 500000000000000n);
  await policy.setQuota(bob.address, 200000000000000n);
  await policy.setMaxGasPerCall(200000n);
  await policy.setMaxCallsPerSender(10n);

  const ctx = (sender, nonce, gasLimit) => ({
    chainId: 688689n,
    sender,
    nonce,
    gasLimit,
    maxFeePerGas: 1000000000n,
    effectivePriorityFeePerGas: 0n,
    calls: [{ to: targetAddr, value: 0n, data }],
    payerData: "0x",
  });

  // allowed sponsored call (Account A)
  const r1 = await (await policy.connect(alice).willPay(ctx(alice.address, 0n, 100000n))).wait();
  // rejected request (gas above cap) - must not consume quota
  const r2 = await (await policy.connect(alice).willPay(ctx(alice.address, 1n, 999999n))).wait();
  // Account B control transaction
  const r3 = await (await policy.connect(bob).willPay(ctx(bob.address, 0n, 100000n))).wait();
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

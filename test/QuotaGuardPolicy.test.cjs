const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("QuotaGuardPolicy", function () {
  let policy, target, owner, alice, bob, carol;
  let targetAddr;
  const SELECTOR = "0x60fe47b1"; // setValue(uint256)

  beforeEach(async () => {
    [owner, alice, bob, carol] = await ethers.getSigners();

    const Policy = await ethers.getContractFactory("QuotaGuardPolicy");
    policy = await Policy.deploy();

    const Target = await ethers.getContractFactory("MockTarget");
    target = await Target.deploy();
    targetAddr = await target.getAddress();

    await policy.setAllowedCall(targetAddr, SELECTOR, true);
    await policy.setQuota(alice.address, 1000n);
    await policy.setQuota(bob.address, 500n);
    await policy.setMaxGasPerCall(200n);
    await policy.setRateLimit(60n, 3n);
  });

  function ctx(payer, overrides = {}) {
    return {
      payer,
      target: targetAddr,
      selector: SELECTOR,
      value: 0n,
      gasLimit: 100n,
      maxFeePerGas: 1n,
      payerData: "0x",
      nonce: 0n,
      ...overrides,
    };
  }

  it("approves an allowed call and consumes quota", async () => {
    await expect(policy.connect(alice).willPay(ctx(alice.address)))
      .to.emit(policy, "CallAllowed")
      .withArgs(alice.address, targetAddr, SELECTOR, 100n, 100n);

    expect(await policy.quotaUsed(alice.address)).to.equal(100n);
  });

  it("rejects a non-allowlisted target without consuming quota", async () => {
    await expect(policy.connect(alice).willPay(ctx(alice.address, { target: bob.address })))
      .to.emit(policy, "CallRejected")
      .withArgs(alice.address, bob.address, SELECTOR, "target/selector not allowed");

    expect(await policy.quotaUsed(alice.address)).to.equal(0n);
  });

  it("rejects a non-allowlisted selector without consuming quota", async () => {
    await policy.connect(alice).willPay(ctx(alice.address, { selector: "0xdeadbeef" }));
    expect(await policy.quotaUsed(alice.address)).to.equal(0n);
  });

  it("rejects a gas limit above the per-call cap", async () => {
    await policy.connect(alice).willPay(ctx(alice.address, { gasLimit: 201n }));
    expect(await policy.quotaUsed(alice.address)).to.equal(0n);
  });

  it("rejects a nonzero value", async () => {
    await policy.connect(alice).willPay(ctx(alice.address, { value: 1n }));
    expect(await policy.quotaUsed(alice.address)).to.equal(0n);
  });

  it("rejects when quota is exhausted", async () => {
    await policy.setQuota(alice.address, 250n);
    await policy.connect(alice).willPay(ctx(alice.address, { gasLimit: 200n }));
    await policy.connect(alice).willPay(ctx(alice.address, { gasLimit: 100n }));
    expect(await policy.quotaUsed(alice.address)).to.equal(200n);
  });

  it("enforces the rate limit", async () => {
    for (let i = 0; i < 3; i++) {
      await policy.connect(alice).willPay(ctx(alice.address));
    }
    await policy.connect(alice).willPay(ctx(alice.address));
    expect(await policy.quotaUsed(alice.address)).to.equal(300n);
  });

  it("keeps Account B usable after A's rejected requests", async () => {
    await policy.connect(alice).willPay(ctx(alice.address, { gasLimit: 999n }));
    await policy.connect(alice).willPay(ctx(alice.address, { target: carol.address }));

    await expect(policy.connect(bob).willPay(ctx(bob.address)))
      .to.emit(policy, "CallAllowed");

    expect(await policy.quotaUsed(bob.address)).to.equal(100n);
    expect(await policy.quotaUsed(alice.address)).to.equal(0n);
  });

  it("rejects everything while paused", async () => {
    await policy.setPaused(true);
    await policy.connect(alice).willPay(ctx(alice.address));
    expect(await policy.quotaUsed(alice.address)).to.equal(0n);
  });

  it("quote mirrors willPay without touching state", async () => {
    const [ok, reason, remaining] = await policy.quote(ctx(alice.address));
    expect(ok).to.equal(true);
    expect(reason).to.equal("");
    expect(remaining).to.equal(1000n);
    expect(await policy.quotaUsed(alice.address)).to.equal(0n);
  });
});

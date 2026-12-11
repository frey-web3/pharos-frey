const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("QuotaGuardPolicy", function () {
  let policy, target, owner, alice, bob, carol, voucherSigner;
  let targetAddr;
  const SELECTOR = ethers.id("setValue(uint256)").slice(0, 10);
  const BOOM_SELECTOR = ethers.id("boom()").slice(0, 10);
  const CALLDATA = SELECTOR + "000000000000000000000000000000000000000000000000000000000000002a";
  const RESERVE = 100000n * 1000000000n; // gasLimit 100000 * maxFeePerGas 1 gwei

  beforeEach(async () => {
    [owner, alice, bob, carol, voucherSigner] = await ethers.getSigners();

    const Policy = await ethers.getContractFactory("QuotaGuardPolicy");
    policy = await Policy.deploy();

    const Target = await ethers.getContractFactory("MockTarget");
    target = await Target.deploy();
    targetAddr = await target.getAddress();

    await policy.setAllowedCall(targetAddr, SELECTOR, true);
    await policy.setAllowedCall(targetAddr, BOOM_SELECTOR, true);
    await policy.setQuota(alice.address, 500000000000000n); // 5 calls
    await policy.setQuota(bob.address, 200000000000000n); // 2 calls
    await policy.setMaxGasPerCall(200000n);
    await policy.setMaxCallsPerSender(3n);
  });

  function ctx(sender, overrides = {}) {
    return {
      chainId: 688689n,
      sender,
      nonce: 0n,
      gasLimit: 100000n,
      maxFeePerGas: 1000000000n,
      effectivePriorityFeePerGas: 0n,
      calls: [{ to: targetAddr, value: 0n, data: CALLDATA }],
      payerData: "0x",
      ...overrides,
    };
  }

  it("approves an allowed call and reserves worst-case quota", async () => {
    await expect(policy.connect(alice).willPay(ctx(alice.address)))
      .to.emit(policy, "CallAllowed")
      .withArgs(alice.address, targetAddr, SELECTOR, 100000n, RESERVE, RESERVE);

    expect(await policy.quotaUsed(alice.address)).to.equal(RESERVE);
    expect(await policy.callsUsed(alice.address)).to.equal(1n);
  });

  it("rejects when ctx.sender is not msg.sender", async () => {
    await expect(policy.connect(alice).willPay(ctx(bob.address)))
      .to.emit(policy, "CallRejected")
      .withArgs(bob.address, "sender mismatch");

    expect(await policy.quotaUsed(bob.address)).to.equal(0n);
  });

  it("rejects a non-allowlisted target without consuming quota", async () => {
    await policy
      .connect(alice)
      .willPay(ctx(alice.address, { calls: [{ to: bob.address, value: 0n, data: CALLDATA }] }));
    expect(await policy.quotaUsed(alice.address)).to.equal(0n);
  });

  it("rejects a non-allowlisted selector without consuming quota", async () => {
    await policy
      .connect(alice)
      .willPay(ctx(alice.address, { calls: [{ to: targetAddr, value: 0n, data: "0xdeadbeef" }] }));
    expect(await policy.quotaUsed(alice.address)).to.equal(0n);
  });

  it("rejects a nonzero call value", async () => {
    await policy
      .connect(alice)
      .willPay(ctx(alice.address, { calls: [{ to: targetAddr, value: 1n, data: CALLDATA }] }));
    expect(await policy.quotaUsed(alice.address)).to.equal(0n);
  });

  it("rejects a gas limit above the per-call cap", async () => {
    await policy.connect(alice).willPay(ctx(alice.address, { gasLimit: 200001n }));
    expect(await policy.quotaUsed(alice.address)).to.equal(0n);
  });

  it("rejects more than one call", async () => {
    const call = { to: targetAddr, value: 0n, data: CALLDATA };
    await expect(policy.connect(alice).willPay(ctx(alice.address, { calls: [call, call] })))
      .to.emit(policy, "CallRejected")
      .withArgs(alice.address, "exactly one call required");
  });

  it("rejects when quota is exhausted", async () => {
    await policy.setQuota(alice.address, RESERVE + RESERVE / 2n);
    await policy.connect(alice).willPay(ctx(alice.address));
    await policy.connect(alice).willPay(ctx(alice.address));
    expect(await policy.quotaUsed(alice.address)).to.equal(RESERVE);
  });

  it("enforces the per-sender call count limit", async () => {
    for (let i = 0; i < 3; i++) {
      await policy.connect(alice).willPay(ctx(alice.address));
    }
    await expect(policy.connect(alice).willPay(ctx(alice.address)))
      .to.emit(policy, "CallRejected")
      .withArgs(alice.address, "call count limit");
    expect(await policy.callsUsed(alice.address)).to.equal(3n);
  });

  it("keeps Account B usable after A's rejected requests", async () => {
    await policy
      .connect(alice)
      .willPay(ctx(alice.address, { calls: [{ to: bob.address, value: 0n, data: CALLDATA }] }));
    await policy.connect(alice).willPay(ctx(alice.address, { gasLimit: 999999n }));

    await expect(policy.connect(bob).willPay(ctx(bob.address))).to.emit(policy, "CallAllowed");

    expect(await policy.quotaUsed(bob.address)).to.equal(RESERVE);
    expect(await policy.quotaUsed(alice.address)).to.equal(0n);
  });

  it("rejects everything while paused", async () => {
    await policy.setPaused(true);
    await policy.connect(alice).willPay(ctx(alice.address));
    expect(await policy.quotaUsed(alice.address)).to.equal(0n);
  });

  it("quote mirrors willPay without touching state", async () => {
    const [ok, reason, remaining] = await policy.connect(alice).quote(ctx(alice.address));
    expect(ok).to.equal(true);
    expect(reason).to.equal("");
    expect(remaining).to.equal(500000000000000n);
    expect(await policy.quotaUsed(alice.address)).to.equal(0n);
  });

  // --- EIP-712 voucher authorization ------------------------------------

  const TYPES = {
    SponsorshipVoucher: [
      { name: "sender", type: "address" },
      { name: "target", type: "address" },
      { name: "selector", type: "bytes4" },
      { name: "maxGasLimit", type: "uint256" },
      { name: "maxFeePerGas", type: "uint256" },
      { name: "nonce", type: "uint256" },
    ],
  };

  function voucher(overrides = {}) {
    return {
      sender: alice.address,
      target: targetAddr,
      selector: SELECTOR,
      maxGasLimit: 150000n,
      maxFeePerGas: 2000000000n,
      nonce: 1n,
      ...overrides,
    };
  }

  async function signedPayerData(v, signer = voucherSigner) {
    const domain = {
      name: "QuotaGuardPolicy",
      version: "1",
      chainId: (await ethers.provider.getNetwork()).chainId,
      verifyingContract: await policy.getAddress(),
    };
    const sig = await signer.signTypedData(domain, TYPES, v);
    const encoded = ethers.AbiCoder.defaultAbiCoder().encode(
      [
        "tuple(address sender,address target,bytes4 selector,uint256 maxGasLimit,uint256 maxFeePerGas,uint256 nonce)",
      ],
      [[v.sender, v.target, v.selector, v.maxGasLimit, v.maxFeePerGas, v.nonce]],
    );
    return ethers.concat([encoded, sig]);
  }

  it("approves a call with a valid EIP-712 voucher and burns the nonce", async () => {
    await policy.setVoucherSettings(voucherSigner.address, true);
    const payerData = await signedPayerData(voucher());

    await expect(policy.connect(alice).willPay(ctx(alice.address, { payerData })))
      .to.emit(policy, "CallAllowed");

    expect(await policy.voucherUsed(alice.address, 1n)).to.equal(true);
    expect(await policy.quotaUsed(alice.address)).to.equal(RESERVE);
  });

  it("rejects a replayed voucher without consuming more quota", async () => {
    await policy.setVoucherSettings(voucherSigner.address, true);
    const payerData = await signedPayerData(voucher());
    await policy.connect(alice).willPay(ctx(alice.address, { payerData }));

    await expect(policy.connect(alice).willPay(ctx(alice.address, { payerData })))
      .to.emit(policy, "CallRejected")
      .withArgs(alice.address, "voucher replayed");

    expect(await policy.quotaUsed(alice.address)).to.equal(RESERVE);
  });

  it("rejects a voucher signed by the wrong key", async () => {
    await policy.setVoucherSettings(voucherSigner.address, true);
    const payerData = await signedPayerData(voucher(), alice);
    await policy.connect(alice).willPay(ctx(alice.address, { payerData }));
    expect(await policy.quotaUsed(alice.address)).to.equal(0n);
  });

  it("rejects a voucher issued for a different sender", async () => {
    await policy.setVoucherSettings(voucherSigner.address, true);
    const payerData = await signedPayerData(voucher({ sender: alice.address }));

    await expect(policy.connect(carol).willPay(ctx(carol.address, { payerData })))
      .to.emit(policy, "CallRejected")
      .withArgs(carol.address, "voucher sender mismatch");

    expect(await policy.quotaUsed(carol.address)).to.equal(0n);
  });

  it("rejects a voucher issued for a different target", async () => {
    await policy.setVoucherSettings(voucherSigner.address, true);
    const payerData = await signedPayerData(voucher({ target: bob.address }));
    await policy.connect(alice).willPay(ctx(alice.address, { payerData }));
    expect(await policy.quotaUsed(alice.address)).to.equal(0n);
  });

  it("rejects when maxFeePerGas exceeds the voucher allowance", async () => {
    await policy.setVoucherSettings(voucherSigner.address, true);
    const payerData = await signedPayerData(voucher({ maxFeePerGas: 1n }));

    await expect(policy.connect(alice).willPay(ctx(alice.address, { payerData })))
      .to.emit(policy, "CallRejected")
      .withArgs(alice.address, "voucher max fee");
  });

  it("rejects a malformed voucher payload", async () => {
    await policy.setVoucherSettings(voucherSigner.address, true);

    await expect(policy.connect(alice).willPay(ctx(alice.address, { payerData: "0x1234" })))
      .to.emit(policy, "CallRejected")
      .withArgs(alice.address, "voucher payload malformed");
  });

  it("ignores payerData when vouchers are not required", async () => {
    await expect(policy.connect(alice).willPay(ctx(alice.address, { payerData: "0x1234" })))
      .to.emit(policy, "CallAllowed");
  });
});

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  approxEq,
  classifyPayer,
  computeFees,
  type PayerInput,
  type RawReceipt,
  type RawTx,
} from "../src/attribution-core.js";

const GWEI = 1_000_000_000n;

function tx(overrides: Partial<RawTx> = {}): RawTx {
  return {
    hash: "0xabc",
    from: "0xsender",
    to: "0xtarget",
    gas: "0x5208", // 21000
    gasPrice: "0x3b9aca00", // 1 gwei
    blockNumber: "0x10",
    ...overrides,
  };
}

function receipt(overrides: Partial<RawReceipt> = {}): RawReceipt {
  return {
    transactionHash: "0xabc",
    blockNumber: "0x10",
    from: "0xsender",
    to: "0xtarget",
    gasUsed: "0x5000", // 20480
    effectiveGasPrice: "0x3b9aca00", // 1 gwei
    status: "0x1",
    ...overrides,
  };
}

function input(overrides: Partial<PayerInput> = {}): PayerInput {
  return {
    status: "0x1",
    charged: 21_000n * GWEI,
    gasUsedStyle: 20_480n * GWEI,
    senderDelta: -21_000n * GWEI,
    ...overrides,
  };
}

test("computeFees uses gasLimit x price as the Pharos charge", () => {
  const f = computeFees(tx(), receipt());
  assert.equal(f.gasLimit, 21_000n);
  assert.equal(f.gasUsed, 20_480n);
  assert.equal(f.price, GWEI);
  assert.equal(f.charged, 21_000n * GWEI);
  assert.equal(f.gasUsedStyle, 20_480n * GWEI);
});

test("computeFees falls back to tx.gasPrice when the receipt omits effectiveGasPrice", () => {
  const f = computeFees(tx({ gasPrice: "0x1" }), receipt({ effectiveGasPrice: undefined }));
  assert.equal(f.price, 1n);
  assert.equal(f.charged, 21_000n);
});

test("computeFees treats a missing price as zero instead of throwing", () => {
  const f = computeFees(tx({ gasPrice: undefined }), receipt({ effectiveGasPrice: undefined }));
  assert.equal(f.price, 0n);
  assert.equal(f.charged, 0n);
});

test("approxEq accepts exact and within-tolerance values", () => {
  assert.equal(approxEq(1000n, 1000n), true);
  assert.equal(approxEq(1000n, 1005n), true); // 0.5%
  assert.equal(approxEq(1000n, 1010n), true); // 1.0% boundary
  assert.equal(approxEq(1000n, 1020n), false); // 2%
});

test("approxEq handles zero on both sides", () => {
  assert.equal(approxEq(0n, 0n), true);
  assert.equal(approxEq(0n, 1n), false);
  assert.equal(approxEq(1n, 0n), false);
});

test("classifies a reverted no-charge tx explicitly", () => {
  assert.equal(
    classifyPayer(input({ status: "0x0", senderDelta: 0n })),
    "REVERTED - NO BALANCE CHANGE - reconcile manually",
  );
});

test("classifies sender paying the gasLimit charge", () => {
  assert.equal(classifyPayer(input()), "SENDER PAID (gasLimit charge)");
});

test("classifies sender paying the settled gasUsed fee", () => {
  assert.equal(
    classifyPayer(input({ senderDelta: -20_480n * GWEI })),
    "SENDER PAID (gasUsed settlement)",
  );
});

test("classifies sponsor paying the gasLimit charge", () => {
  assert.equal(
    classifyPayer(input({ senderDelta: 0n, sponsorDelta: -21_000n * GWEI })),
    "SPONSOR PAID (gasLimit charge)",
  );
});

test("classifies sponsor paying the settled gasUsed fee", () => {
  assert.equal(
    classifyPayer(input({ senderDelta: 0n, sponsorDelta: -20_480n * GWEI })),
    "SPONSOR PAID (gasUsed settlement)",
  );
});

test("prefers the sender verdict when both deltas match", () => {
  assert.equal(
    classifyPayer(input({ sponsorDelta: -21_000n * GWEI })),
    "SENDER PAID (gasLimit charge)",
  );
});

test("prefixes reverted outcomes with the receipt status", () => {
  assert.equal(
    classifyPayer(input({ status: "0x0", senderDelta: -20_480n * GWEI })),
    "REVERTED - SENDER PAID (gasUsed settlement)",
  );
});

test("reports no balance change separately from ambiguity", () => {
  assert.equal(
    classifyPayer(input({ senderDelta: 0n })),
    "NO BALANCE CHANGE - reconcile manually",
  );
});

test("flags unrelated balance movements as ambiguous", () => {
  assert.equal(
    classifyPayer(input({ senderDelta: -5n * GWEI })),
    "AMBIGUOUS - reconcile manually",
  );
});

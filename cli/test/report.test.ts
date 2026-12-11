import { test } from "node:test";
import assert from "node:assert/strict";
import { renderReport, type ReportInput } from "../src/report.js";
import type { Row } from "../src/attribute.js";

const HASH = "0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef";

function row(overrides: Partial<Row> = {}): Row {
  return {
    hash: HASH,
    status: "success",
    gasLimit: 21_000n,
    gasUsed: 20_000n,
    price: 1_000_000_000n,
    charged: 21_000_000_000_000n,
    gasUsedStyle: 20_000_000_000_000n,
    senderDelta: -21_000_000_000_000n,
    sponsorDelta: 0n,
    verdict: "SENDER PAID (gasLimit charge, Pharos)",
    ...overrides,
  };
}

function input(overrides: Partial<ReportInput> = {}): ReportInput {
  return {
    title: "Test Report",
    generatedAt: "2026-12-07T00:00:00.000Z",
    rpcUrl: "http://localhost:8545",
    rows: [],
    missing: [],
    command: "doctor report 0xabc",
    ...overrides,
  };
}

test("renders the title and network header", () => {
  const md = renderReport(input());
  assert.match(md, /^# Test Report/m);
  assert.match(md, /Pharos Atlantic Testnet \(chain ID 688689\)/);
  assert.match(md, /Generated: 2026-12-07T00:00:00\.000Z/);
});

test("renders the attribution table for a row", () => {
  const md = renderReport(input({ rows: [row()] }));
  assert.match(md, /\| Tx \| Status \| gasLimit/);
  assert.match(md, /SENDER PAID \(gasLimit charge, Pharos\)/);
  assert.match(md, /0x12345678…abcdef/); // short hash
  assert.match(md, /### `0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef`/);
});

test("handles an empty row list explicitly", () => {
  const md = renderReport(input());
  assert.match(md, /_No transactions resolved\._/);
});

test("lists unresolved hashes", () => {
  const md = renderReport(input({ missing: ["0xdead"] }));
  assert.match(md, /## Unresolved hashes/);
  assert.match(md, /`0xdead` \(pending or unknown\)/);
});

test("renders the sponsor snapshot and quota table when provided", () => {
  const md = renderReport(
    input({
      sponsor: "0x00000000000000000000000000000000000000AA",
      policy: {
        paused: false,
        maxGasPerCall: 200_000n,
        maxCallsPerSender: 10n,
      },
      quotas: [
        {
          account: "0x00000000000000000000000000000000000000BB",
          limit: 500_000n,
          used: 100_000n,
          remaining: 400_000n,
          callsUsed: 2n,
        },
      ],
    }),
  );
  assert.match(md, /## Sponsor policy snapshot/);
  assert.match(md, /maxGasPerCall: `200000`/);
  assert.match(md, /\| Account \| Quota limit \(wei\) \| Used \(wei\) \| Remaining \(wei\) \| Calls \|/);
  assert.match(md, /\| `0x00000000000000000000000000000000000000BB` \| 500000 \| 100000 \| 400000 \| 2 \|/);
});

test("includes the evidence checklist and reproduce command", () => {
  const md = renderReport(input());
  assert.match(md, /## Required evidence checklist/);
  assert.match(md, /Account B control transaction/);
  assert.match(md, /## Reproduce/);
  assert.match(md, /doctor report 0xabc/);
});

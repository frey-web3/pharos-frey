import { parseAbi } from "viem";

/** Subset of the QuotaGuardPolicy ABI used by the CLI. */
export const policyAbi = parseAbi([
  "function paused() view returns (bool)",
  "function maxGasPerCall() view returns (uint256)",
  "function rateLimitWindow() view returns (uint256)",
  "function rateLimitCalls() view returns (uint256)",
  "function allowedCall(address target, bytes4 selector) view returns (bool)",
  "function quotaLimit(address account) view returns (uint256)",
  "function quotaUsed(address account) view returns (uint256)",
  "function quote((address payer, address target, bytes4 selector, uint256 value, uint256 gasLimit, uint256 maxFeePerGas, bytes payerData, uint256 nonce) ctx) view returns (bool ok, string reason, uint256 remaining)",
  "function willPay((address payer, address target, bytes4 selector, uint256 value, uint256 gasLimit, uint256 maxFeePerGas, bytes payerData, uint256 nonce) ctx) returns (bool)",
  "event CallAllowed(address indexed payer, address indexed target, bytes4 indexed selector, uint256 gasLimit, uint256 quotaUsedAfter)",
  "event CallRejected(address indexed payer, address indexed target, bytes4 indexed selector, string reason)",
]);

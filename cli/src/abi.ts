import { parseAbi } from "viem";

/** Subset of the QuotaGuardPolicy ABI used by the CLI. */
export const policyAbi = parseAbi([
  "function paused() view returns (bool)",
  "function maxGasPerCall() view returns (uint64)",
  "function maxCallsPerSender() view returns (uint256)",
  "function allowedCall(address target, bytes4 selector) view returns (bool)",
  "function quotaLimit(address account) view returns (uint256)",
  "function quotaUsed(address account) view returns (uint256)",
  "function callsUsed(address account) view returns (uint256)",
  "function quote((uint256 chainId, address sender, uint64 nonce, uint64 gasLimit, uint256 maxFeePerGas, uint256 effectivePriorityFeePerGas, (address to, uint256 value, bytes data)[] calls, bytes payerData) ctx) view returns (bool ok, string reason, uint256 remaining)",
  "function willPay((uint256 chainId, address sender, uint64 nonce, uint64 gasLimit, uint256 maxFeePerGas, uint256 effectivePriorityFeePerGas, (address to, uint256 value, bytes data)[] calls, bytes payerData) ctx) returns (bool)",
  "event CallAllowed(address indexed sender, address indexed target, bytes4 indexed selector, uint64 gasLimit, uint256 reservedWei, uint256 quotaUsedAfter)",
  "event CallRejected(address indexed sender, string reason)",
]);

/** Official SponsorRegistry (Atlantic v0.19.0). */
export const registryAbi = parseAbi([
  "function paused() view returns (bool)",
  "function lockedBalanceOf(address sponsor) view returns (uint256)",
  "function maxGasPriceOf(address sponsor) view returns (uint256)",
  "function withdrawalOf(address sponsor) view returns (uint256 amount, uint256 readyBlock)",
  "function getWithdrawDelayBlocks() view returns (uint256)",
]);

/** ChallengeSponsor (A/B/C quota sponsor, Atlantic v0.19.0). */
export const challengeSponsorAbi = parseAbi([
  "function paused() view returns (bool)",
  "function allowedTarget() view returns (address)",
  "function allowedSelector() view returns (bytes4)",
  "function maxGasLimitPerTx() view returns (uint64)",
  "function remainingBudgetWei(address account) view returns (uint256)",
  "function granted(address account) view returns (bool)",
  "function vaultStatus() view returns (uint256 lockedWei, uint256 maxGasPriceWei, uint256 pendingExitWei, uint256 exitReadyBlock)",
]);

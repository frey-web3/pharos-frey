import { parseArgs } from "node:util";
import { concatHex, encodeAbiParameters, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const voucherComponents = [
  { name: "sender", type: "address" },
  { name: "target", type: "address" },
  { name: "selector", type: "bytes4" },
  { name: "maxGasLimit", type: "uint256" },
  { name: "maxFeePerGas", type: "uint256" },
  { name: "nonce", type: "uint256" },
] as const;

const voucherTuple = { type: "tuple", components: voucherComponents } as const;

const voucherTypes = {
  SponsorshipVoucher: voucherComponents,
} as const;

export async function runVoucher(argv: string[]): Promise<void> {
  const { values } = parseArgs({
    args: argv,
    options: {
      sponsor: { type: "string" },
      "chain-id": { type: "string", default: "688689" },
      "private-key": { type: "string" },
      sender: { type: "string" },
      target: { type: "string" },
      selector: { type: "string" },
      "max-gas": { type: "string" },
      "max-fee": { type: "string" },
      nonce: { type: "string", default: "0" },
    },
  });

  const pk = values["private-key"] ?? process.env.VOUCHER_PRIVATE_KEY;
  if (!pk) {
    throw new Error("voucher: --private-key or VOUCHER_PRIVATE_KEY is required");
  }
  if (
    !values.sponsor ||
    !values.target ||
    !values.selector ||
    !values["max-gas"] ||
    !values["max-fee"]
  ) {
    throw new Error(
      "voucher: --sponsor, --target, --selector, --max-gas and --max-fee are required",
    );
  }

  const account = privateKeyToAccount(pk as Hex);
  const voucher = {
    sender: (values.sender ?? account.address) as Address,
    target: values.target as Address,
    selector: values.selector as Hex,
    maxGasLimit: BigInt(values["max-gas"]),
    maxFeePerGas: BigInt(values["max-fee"]),
    nonce: BigInt(values.nonce),
  };

  const signature = await account.signTypedData({
    domain: {
      name: "QuotaGuardPolicy",
      version: "1",
      chainId: BigInt(values["chain-id"]),
      verifyingContract: values.sponsor as Address,
    },
    types: voucherTypes,
    primaryType: "SponsorshipVoucher",
    message: voucher,
  });

  const payerData = concatHex([encodeAbiParameters([voucherTuple], [voucher]), signature]);

  console.log(`signer:    ${account.address}`);
  console.log(`sender:    ${voucher.sender}`);
  console.log(`bytes:     ${(payerData.length - 2) / 2}`);
  console.log(`payerData: ${payerData}`);
}

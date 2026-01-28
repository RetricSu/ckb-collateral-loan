import {
  numFromBytes,
  numToBytes,
  BytesLike,
  mol,
} from "@ckb-js-std/core";
import * as bindings from "@ckb-js-std/bindings";

export type Hex = `0x${string}`;

// 20-byte codec for addresses/hashes
export const Bytes20Codec: mol.Codec<string, Hex> = mol.Codec.from({
  byteLength: 20,
  encode: (hex: string) => bindings.hex.decode(hex),
  decode: (bytes: BytesLike) => bindings.hex.encode(bytes) as Hex,
});

// 32-byte codec for type script hash
export const Bytes32Codec: mol.Codec<string, Hex> = mol.Codec.from({
  byteLength: 32,
  encode: (hex: string) => bindings.hex.decode(hex),
  decode: (bytes: BytesLike) => bindings.hex.encode(bytes) as Hex,
});

// 8-byte since codec (little-endian)
export const SinceCodec: mol.Codec<bigint, bigint> = mol.Codec.from({
  byteLength: 8,
  encode: (value: bigint) => numToBytes(value, 8),
  decode: (bytes: BytesLike) => numFromBytes(bytes),
});

// 16-byte UDT amount codec (little-endian u128)
export const Uint128Codec: mol.Codec<bigint, bigint> = mol.Codec.from({
  byteLength: 16,
  encode: (value: bigint) => numToBytes(value, 16),
  decode: (bytes: BytesLike) => numFromBytes(bytes),
});

// Loan Offer parameters (stored in script args)
export interface LoanOfferLike {
  lender: string;            // 20 bytes - lender's lock hash
  borrower: string;          // 20 bytes - borrower's lock hash (0x00... for open offer)
  udtTypeHash: string;       // 32 bytes - UDT type script hash
  udtAmount: bigint;         // 16 bytes - loan amount
  interestAmount: bigint;    // 16 bytes - interest (repay = udtAmount + interest)
  collateralAmount: bigint;  // 8 bytes - required CKB collateral (shannons)
  repayDeadline: bigint;     // 8 bytes - when lender can liquidate
  offerDeadline: bigint;     // 8 bytes - when lender can cancel
}

export interface LoanOffer {
  lender: Hex;
  borrower: Hex;
  udtTypeHash: Hex;
  udtAmount: bigint;
  interestAmount: bigint;
  collateralAmount: bigint;
  repayDeadline: bigint;
  offerDeadline: bigint;
}

export const LoanOfferCodec: mol.Codec<LoanOfferLike, LoanOffer> = mol.table({
  lender: Bytes20Codec,
  borrower: Bytes20Codec,
  udtTypeHash: Bytes32Codec,
  udtAmount: Uint128Codec,
  interestAmount: Uint128Codec,
  collateralAmount: SinceCodec,
  repayDeadline: SinceCodec,
  offerDeadline: SinceCodec,
});

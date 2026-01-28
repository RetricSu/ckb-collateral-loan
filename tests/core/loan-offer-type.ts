/**
 * Loan Offer types and codecs for tests
 */

import { BytesLike, mol, NumLike, hexFrom, bytesFrom } from "@ckb-ccc/core";

export type Hex = `0x${string}`;

export const Bytes20Codec: mol.Codec<string, Hex> = mol.Codec.from({
  byteLength: 20,
  encode: (hex: string) => {
    if (hex.startsWith("0x")) return bytesFrom(hex.slice(2), "hex");
    return bytesFrom(hex, "hex");
  },
  decode: (bytes: BytesLike) => hexFrom(bytes),
});

export const Bytes32Codec: mol.Codec<string, Hex> = mol.Codec.from({
  byteLength: 32,
  encode: (hex: string) => {
    if (hex.startsWith("0x")) return bytesFrom(hex.slice(2), "hex");
    return bytesFrom(hex, "hex");
  },
  decode: (bytes: BytesLike) => hexFrom(bytes),
});

export const Uint128Codec: mol.Codec<bigint, bigint> = mol.Codec.from({
  byteLength: 16,
  encode: (value: bigint) => {
    const buffer = new ArrayBuffer(16);
    const view = new DataView(buffer);
    view.setBigUint64(0, value & BigInt("0xFFFFFFFFFFFFFFFF"), true);
    view.setBigUint64(8, value >> BigInt(64), true);
    return new Uint8Array(buffer);
  },
  decode: (bytes: BytesLike) => {
    const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes as ArrayBuffer);
    const view = new DataView(arr.buffer, arr.byteOffset, arr.byteLength);
    const low = view.getBigUint64(0, true);
    const high = view.getBigUint64(8, true);
    return (high << BigInt(64)) | low;
  },
});

export interface LoanOfferLike {
  lender: string;
  borrower: string;
  udtTypeHash: string;
  udtAmount: bigint;
  interestAmount: bigint;
  collateralAmount: NumLike;
  repayDeadline: NumLike;
  offerDeadline: NumLike;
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
  collateralAmount: mol.Uint64,
  repayDeadline: mol.Uint64,
  offerDeadline: mol.Uint64,
});

export function encodeUdtAmount(amount: bigint): Uint8Array {
  return Uint128Codec.encode(amount);
}

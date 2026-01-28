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

// Loan ID structure (stored in script args)
export interface LoanIdLike {
  borrower: string;      // 20 bytes - borrower's lock hash
  lender: string;        // 20 bytes - lender's lock hash
  udtTypeHash: string;   // 32 bytes - UDT type script hash
  udtAmount: bigint;     // 16 bytes - UDT amount to repay
  since: bigint;         // 8 bytes - deadline in CKB since format
}

export interface LoanId {
  borrower: Hex;
  lender: Hex;
  udtTypeHash: Hex;
  udtAmount: bigint;
  since: bigint;
}

export const LoanIdCodec: mol.Codec<LoanIdLike, LoanId> = mol.table({
  borrower: Bytes20Codec,
  lender: Bytes20Codec,
  udtTypeHash: Bytes32Codec,
  udtAmount: Uint128Codec,
  since: SinceCodec,
});

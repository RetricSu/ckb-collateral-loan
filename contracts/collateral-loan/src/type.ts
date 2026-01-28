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

// 32-byte codec for preimage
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

// Loan ID structure (stored in script args)
export interface LoanIdLike {
  borrower: string;
  lender: string;
  hash: string;
  since: bigint;
}

export interface LoanId {
  borrower: Hex; // 20 bytes - borrower's lock hash
  lender: Hex; // 20 bytes - lender's lock hash
  hash: Hex; // 20 bytes - hash of the secret
  since: bigint; // 8 bytes - deadline in CKB since format
}

export const LoanIdCodec: mol.Codec<LoanIdLike, LoanId> = mol.table({
  borrower: Bytes20Codec,
  lender: Bytes20Codec,
  hash: Bytes20Codec,
  since: SinceCodec,
});

// Unlock proof (stored in witness for repay path)
export interface UnlockProofLike {
  preimage: string;
}

export interface UnlockProof {
  preimage: Hex; // 32 bytes - the secret preimage
}

export const UnlockProofCodec: mol.Codec<UnlockProofLike, UnlockProof> =
  mol.table({
    preimage: Bytes32Codec,
  });

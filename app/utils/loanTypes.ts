/**
 * Loan types and codecs for the collateral-loan contract
 * These are used in the frontend to encode/decode loan parameters
 */

import { mol, hexFrom, bytesFrom, NumLike, BytesLike, hashCkb } from "@ckb-ccc/connector-react";

export type Hex = `0x${string}`;

// 20-byte codec for addresses/hashes
export const Bytes20Codec: mol.Codec<string, Hex> = mol.Codec.from({
  byteLength: 20,
  encode: (hex: string) => {
    if (hex.startsWith("0x")) {
      return bytesFrom(hex.slice(2), "hex");
    }
    return bytesFrom(hex, "hex");
  },
  decode: (bytes: BytesLike) => hexFrom(bytes) as Hex,
});

// 32-byte codec for preimage
export const Bytes32Codec: mol.Codec<string, Hex> = mol.Codec.from({
  byteLength: 32,
  encode: (hex: string) => {
    if (hex.startsWith("0x")) {
      return bytesFrom(hex.slice(2), "hex");
    }
    return bytesFrom(hex, "hex");
  },
  decode: (bytes: BytesLike) => hexFrom(bytes) as Hex,
});

// Loan ID structure (stored in script args)
export interface LoanIdLike {
  borrower: string;
  lender: string;
  hash: string;
  since: NumLike;
}

export interface LoanId {
  borrower: Hex;
  lender: Hex;
  hash: Hex;
  since: bigint;
}

export const LoanIdCodec: mol.Codec<LoanIdLike, LoanId> = mol.table({
  borrower: Bytes20Codec,
  lender: Bytes20Codec,
  hash: Bytes20Codec,
  since: mol.Uint64,
});

// Unlock proof (stored in witness for repay path)
export interface UnlockProofLike {
  preimage: string;
}

export interface UnlockProof {
  preimage: Hex;
}

export const UnlockProofCodec: mol.Codec<UnlockProofLike, UnlockProof> =
  mol.table({
    preimage: Bytes32Codec,
  });

/**
 * Hash a preimage using blake2b and return first 20 bytes
 */
export function hashPreimage(preimage: string): string {
  const hash = hashCkb(bytesFrom(preimage));
  // Return first 20 bytes (40 hex chars) without 0x prefix
  return hash.slice(2, 42);
}

/**
 * Shared type codecs for tests
 * These are duplicated from the contract because tests run in Node.js
 * while contracts run in ckb-js-vm
 */

import { BytesLike, mol, NumLike, hexFrom, bytesFrom } from "@ckb-ccc/core";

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
  decode: (bytes: BytesLike) => hexFrom(bytes),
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
  decode: (bytes: BytesLike) => hexFrom(bytes),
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

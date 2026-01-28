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

// 32-byte codec for type script hash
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

// 16-byte UDT amount codec (little-endian u128)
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

// Loan ID structure (stored in script args)
export interface LoanIdLike {
  borrower: string;      // 20 bytes - borrower's lock hash
  lender: string;        // 20 bytes - lender's lock hash
  udtTypeHash: string;   // 32 bytes - UDT type script hash
  udtAmount: bigint;     // 16 bytes - UDT amount to repay
  since: NumLike;        // 8 bytes - deadline in CKB since format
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
  since: mol.Uint64,
});

/**
 * Encode UDT amount as cell data (16 bytes little-endian)
 */
export function encodeUdtAmount(amount: bigint): Uint8Array {
  return Uint128Codec.encode(amount);
}

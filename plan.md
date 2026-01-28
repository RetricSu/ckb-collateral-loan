# Collateral Loan Demo - Implementation Plan

A simple HTLC-based collateral loan contract on CKB blockchain (UTXO model).

## Overview

This demo implements a collateral loan system where:
- **Borrower** deposits CKB as collateral
- **Lender** provides the loan (off-chain or via separate mechanism)
- Borrower must repay before deadline to reclaim collateral
- If deadline passes, lender can claim the collateral

## Core Logic (HTLC-style)

```
IF
  Before deadline T
  AND borrower provides correct secret (preimage)
  → Borrower can reclaim collateral
ELSE
  After deadline T
  → Lender can claim collateral (liquidation)
```

## Contract Architecture

### Lock Script: `collateral-loan-lock`

A single lock script that guards the collateral cell with two unlock paths.

#### Script Args Structure

| Field | Size | Description |
|-------|------|-------------|
| `borrower` | 20 bytes | Borrower's lock hash (can reclaim with secret) |
| `lender` | 20 bytes | Lender's lock hash (can claim after timeout) |
| `hash` | 20 bytes | Blake2b hash of the secret (truncated to 20 bytes) |
| `since` | 8 bytes | Deadline in CKB since format |

**Total args size:** 68 bytes (+ 35 bytes js-vm header = 103 bytes)

### Unlock Paths

| Path | Trigger | Validation Rules |
|------|---------|------------------|
| **Repay** | `witness.lock` contains preimage | 1. `blake2b(preimage)[0:20] == hash` <br> 2. First output goes to `borrower` lock |
| **Liquidate** | `witness.lock` is empty | 1. `input.since >= since` (deadline passed) <br> 2. Second input has `lender` lock hash (proves identity) |

## File Structure

```
contracts/
└── collateral-loan/
    └── src/
        ├── index.ts      # Main contract logic
        ├── type.ts       # Molecule codecs (LoanId, UnlockProof)
        └── since.ts      # Since utility (based on ckb-js-vm PR #97)

tests/
├── collateral-loan.mock.test.ts   # Mock tests (no node required)
└── core/
    └── loan-type.ts               # Shared type codecs for tests
```

## Implementation Details

### 1. Molecule Serialization (`type.ts`)

```typescript
import { mol, BytesLike, bigintFromBytes } from "@ckb-js-std/core";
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

// 8-byte since codec
export const SinceCodec: mol.Codec<Hex, bigint> = mol.Codec.from({
  byteLength: 8,
  encode: (hex: Hex) => bindings.hex.decode(hex),
  decode: (bytes: BytesLike) => bigintFromBytes(bytes),
});

// Loan ID structure (stored in script args)
export interface LoanId {
  borrower: Hex;  // 20 bytes
  lender: Hex;    // 20 bytes
  hash: Hex;      // 20 bytes
  since: bigint;  // 8 bytes
}

export const LoanIdCodec = mol.table({
  borrower: Bytes20Codec,
  lender: Bytes20Codec,
  hash: Bytes20Codec,
  since: SinceCodec,
});

// Unlock proof (stored in witness)
export interface UnlockProof {
  preimage: Hex;  // 32 bytes
}

export const UnlockProofCodec = mol.table({
  preimage: Bytes32Codec,
});
```

### 2. Since Utility (`since.ts`)

Based on [ckb-js-vm PR #97](https://github.com/nervosnetwork/ckb-js-vm/pull/97):

```typescript
// Since value format (64-bit):
// - Bit 63: Lock type flag (0 = absolute, 1 = relative)
// - Bits 62-61: Metric type (00 = block number, 01 = epoch, 10 = timestamp)
// - Bits 55-0: Value

export class Since {
  static readonly LOCK_TYPE_FLAG = 1n << 63n;
  static readonly METRIC_TYPE_FLAG_MASK = 0x6000_0000_0000_0000n;
  static readonly VALUE_MASK = 0x00ff_ffff_ffff_ffffn;
  static readonly LOCK_BY_BLOCK_NUMBER = 0x0000_0000_0000_0000n;
  static readonly LOCK_BY_EPOCH = 0x2000_0000_0000_0000n;
  static readonly LOCK_BY_TIMESTAMP = 0x4000_0000_0000_0000n;

  constructor(public readonly value: bigint) {}

  static fromBlockNumber(n: bigint, absolute: boolean): Since {
    let value = n & Since.VALUE_MASK;
    if (!absolute) value |= Since.LOCK_TYPE_FLAG;
    return new Since(value);
  }

  static fromTimestamp(ts: bigint, absolute: boolean): Since {
    // ts in seconds
    let value = (ts & Since.VALUE_MASK) | Since.LOCK_BY_TIMESTAMP;
    if (!absolute) value |= Since.LOCK_TYPE_FLAG;
    return new Since(value);
  }

  isAbsolute(): boolean {
    return (this.value & Since.LOCK_TYPE_FLAG) === 0n;
  }

  // Compare two since values (returns true if this >= other)
  gte(other: Since): boolean {
    // Only comparable if same type
    const thisType = this.value & Since.METRIC_TYPE_FLAG_MASK;
    const otherType = other.value & Since.METRIC_TYPE_FLAG_MASK;
    if (thisType !== otherType) return false;

    const thisValue = this.value & Since.VALUE_MASK;
    const otherValue = other.value & Since.VALUE_MASK;
    return thisValue >= otherValue;
  }
}
```

### 3. Main Contract Logic (`index.ts`)

```typescript
import * as bindings from "@ckb-js-std/bindings";
import { HighLevel, log, HasherCkb } from "@ckb-js-std/core";
import { LoanIdCodec, UnlockProofCodec } from "./type";

function hashPreimage(preimage: string): string {
  const hasher = new HasherCkb();
  hasher.update(bindings.hex.decode(preimage));
  const digest = hasher.digest();
  return bindings.hex.encode(digest).slice(0, 40); // first 20 bytes
}

function main(): number {
  log.setLevel(log.LogLevel.Debug);

  const script = HighLevel.loadScript();
  const args = script.args.slice(35); // remove js-vm header

  const loanId = LoanIdCodec.decode(args);
  const { borrower, lender, hash, since } = loanId;

  log.debug(`borrower: ${borrower}`);
  log.debug(`lender: ${lender}`);
  log.debug(`hash: ${hash}`);
  log.debug(`since: ${since}`);

  // Load witness
  let witness = new ArrayBuffer(0);
  try {
    const witnessArgs = HighLevel.loadWitnessArgs(0, bindings.SOURCE_GROUP_INPUT);
    if (witnessArgs.lock) {
      witness = witnessArgs.lock;
    }
  } catch (error) {
    log.debug("No witness args");
  }

  if (witness.byteLength === 0) {
    // ========== LIQUIDATE PATH ==========
    log.debug("Liquidate path");

    // 1. Validate since (deadline must have passed)
    const inputSince = HighLevel.loadInputSince(0, HighLevel.SOURCE_GROUP_INPUT);
    log.debug(`input since: ${inputSince}, required: ${since}`);
    if (inputSince < since) {
      log.error("Deadline not reached");
      return 110; // ERR_DEADLINE_NOT_REACHED
    }

    // 2. Validate lender identity (second input must be lender's cell)
    const lenderLockHash = HighLevel.loadCellLockHash(1, HighLevel.SOURCE_INPUT);
    const lenderLockHashHex = bindings.hex.encode(lenderLockHash).slice(0, 40);
    log.debug(`lender lock hash: ${lenderLockHashHex}`);
    if (lenderLockHashHex !== lender) {
      log.error("Lender identity mismatch");
      return 111; // ERR_LENDER_MISMATCH
    }

    return 0;
  } else {
    // ========== REPAY PATH ==========
    log.debug("Repay path");

    const unlockProof = UnlockProofCodec.decode(witness);
    const preimage = unlockProof.preimage;
    log.debug(`preimage: ${preimage}`);

    // 1. Validate preimage hash
    const computedHash = hashPreimage(preimage);
    log.debug(`computed hash: ${computedHash}`);
    if (computedHash !== hash) {
      log.error("Invalid preimage");
      return 100; // ERR_INVALID_PREIMAGE
    }

    // 2. Validate output goes to borrower
    const outputLockHash = HighLevel.loadCellLockHash(0, HighLevel.SOURCE_OUTPUT);
    const outputLockHashHex = bindings.hex.encode(outputLockHash).slice(0, 40);
    log.debug(`output lock hash: ${outputLockHashHex}`);
    if (outputLockHashHex !== borrower) {
      log.error("Output not to borrower");
      return 101; // ERR_OUTPUT_NOT_TO_BORROWER
    }

    return 0;
  }
}

bindings.exit(main());
```

## Error Codes

| Code | Name | Description |
|------|------|-------------|
| 0 | SUCCESS | Transaction valid |
| 100 | ERR_INVALID_PREIMAGE | Preimage hash doesn't match |
| 101 | ERR_OUTPUT_NOT_TO_BORROWER | Repay output not sent to borrower |
| 110 | ERR_DEADLINE_NOT_REACHED | Trying to liquidate before deadline |
| 111 | ERR_LENDER_MISMATCH | Liquidator is not the lender |

## Test Cases

### Mock Tests (`collateral-loan.mock.test.ts`)

1. **Repay Valid** - Borrower provides correct preimage, output to borrower
2. **Repay Invalid Preimage** - Wrong preimage, should fail with code 100
3. **Repay Wrong Output** - Correct preimage but output to wrong address, should fail with code 101
4. **Liquidate Valid** - After deadline, lender claims collateral
5. **Liquidate Before Deadline** - Before deadline, should fail with code 110
6. **Liquidate Wrong Lender** - After deadline but wrong identity, should fail with code 111

## Flow Diagram

```
┌─────────────────────────────────────────────────────────────────┐
│                       CREATE LOAN                                │
│                                                                  │
│  Borrower creates cell with:                                     │
│  - Lock: collateral-loan-lock                                    │
│  - Args: { borrower, lender, hash, since }                       │
│  - Capacity: collateral amount                                   │
│                                                                  │
│  (Lender provides loan off-chain or via separate tx)             │
└─────────────────────────────────────────────────────────────────┘
                              │
                              ▼
          ┌───────────────────┴───────────────────┐
          │                                       │
          ▼                                       ▼
┌─────────────────────┐                 ┌─────────────────────┐
│   REPAY (before T)  │                 │ LIQUIDATE (after T) │
│                     │                 │                     │
│ Input:              │                 │ Input[0]:           │
│   - Collateral cell │                 │   - Collateral cell │
│                     │                 │   - since >= T      │
│ Witness:            │                 │ Input[1]:           │
│   - preimage        │                 │   - Lender's cell   │
│                     │                 │                     │
│ Output:             │                 │ Witness:            │
│   - To borrower     │                 │   - empty           │
│                     │                 │                     │
│ Result:             │                 │ Output:             │
│   Borrower reclaims │                 │   - To lender       │
│   collateral        │                 │                     │
└─────────────────────┘                 │ Result:             │
                                        │   Lender claims     │
                                        │   collateral        │
                                        └─────────────────────┘
```

## Implementation Steps

### Phase 1: Contract Setup
- [ ] Create contract scaffold: `pnpm run add-contract collateral-loan`
- [ ] Implement `type.ts` with molecule codecs
- [ ] Implement `since.ts` utility

### Phase 2: Core Logic
- [ ] Implement main contract logic in `index.ts`
- [ ] Add proper error handling and logging

### Phase 3: Testing
- [ ] Create mock test file
- [ ] Implement all test cases
- [ ] Verify all paths work correctly

### Phase 4: (Optional) Frontend Integration
- [ ] Add UI for creating loan
- [ ] Add UI for repaying loan
- [ ] Add UI for liquidating loan

## References

- [simple-htlc](https://github.com/RetricSu/simple-htlc) - HTLC implementation reference
- [ckb-js-vm PR #97](https://github.com/nervosnetwork/ckb-js-vm/pull/97) - Since utility reference
- [CKB RFC: Transaction Since](https://github.com/nervosnetwork/rfcs/blob/master/rfcs/0017-tx-valid-since/0017-tx-valid-since.md) - Since field specification

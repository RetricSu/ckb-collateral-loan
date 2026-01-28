---
title: Token Sum Validation for UDT
impact: HIGH
impactDescription: Prevents token inflation attacks
tags: token, udt, validation, security
---

## Token Sum Validation for UDT

For fungible tokens (UDT - User Defined Token), validate that output amounts don't exceed input amounts to prevent inflation.

**Use Case:**

Simple fungible token with transfer validation.

**Incorrect (no balance check):**

```typescript
// Bad: Allows creating tokens from nothing
function main(): number {
  // Only checking data format, not amounts
  let index = 0;
  while (true) {
    try {
      const data = bindings.loadCellData(index, bindings.SOURCE_GROUP_OUTPUT);
      if (data.length < 16) return 1;
      index++;
    } catch { break; }
  }
  return 0;
}
```

**Correct (sum validation):**

```typescript
import * as bindings from '@ckb-js-std/bindings';
import { log } from '@ckb-js-std/core';

// Helper: Read u128 from Uint8Array (little-endian)
function readU128LE(data: Uint8Array): bigint {
  let result = 0n;
  for (let i = 0; i < 16 && i < data.length; i++) {
    result |= BigInt(data[i]) << BigInt(i * 8);
  }
  return result;
}

function main(): number {
  log.setLevel(log.LogLevel.Debug);
  
  // Sum input amounts
  let inputSum = 0n;
  let index = 0;
  while (true) {
    let data: Uint8Array;
    try {
      data = bindings.loadCellData(index, bindings.SOURCE_GROUP_INPUT);
    } catch {
      break;
    }
    
    if (data.length >= 16) {
      inputSum += readU128LE(data);
    }
    index++;
  }
  
  // Sum output amounts
  let outputSum = 0n;
  index = 0;
  while (true) {
    let data: Uint8Array;
    try {
      data = bindings.loadCellData(index, bindings.SOURCE_GROUP_OUTPUT);
    } catch {
      break;
    }
    
    if (data.length >= 16) {
      outputSum += readU128LE(data);
    }
    index++;
  }
  
  log.debug(`Input sum: ${inputSum}, Output sum: ${outputSum}`);
  
  // Validate: output cannot exceed input (no minting)
  if (outputSum > inputSum) {
    log.debug('Error: Output exceeds input');
    return 1;
  }
  
  return 0;
}

bindings.exit(main());
```

## Key Points

- Store token amounts as u128 (16 bytes) in little-endian format
- Sum inputs and outputs in the script's group
- Prevent inflation by checking `output <= input`
- For minting capability, add owner validation logic
- Use `bigint` for safe large number arithmetic

Reference: [CKB UDT Standard](https://github.com/nervosnetwork/rfcs/blob/master/rfcs/0025-simple-udt/0025-simple-udt.md)

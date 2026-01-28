---
title: Iterate Cells with Try/Catch Loop
impact: HIGH
impactDescription: Essential for processing multiple cells
tags: validation, cells, iteration
---

## Iterate Cells with Try/Catch Loop

CKB contracts often need to iterate through multiple cells. Since there's no way to know the count upfront, use a while loop with try/catch to detect when no more cells exist.

**Use Case:**

Validate data in cells during transactions.

**Incorrect (missing error handling):**

```typescript
// Bad: Will crash if cell doesn't exist
for (let i = 0; i < 10; i++) {
  const data = bindings.loadCellData(i, bindings.SOURCE_GROUP_OUTPUT);
  // process data
}
```

**Correct (proper iteration pattern):**

```typescript
import * as bindings from '@ckb-js-std/bindings';
import { log } from '@ckb-js-std/core';

function main(): number {
  log.setLevel(log.LogLevel.Debug);
  
  // Iterate through output cells in same group
  let index = 0;
  while (true) {
    let cellData: Uint8Array;
    try {
      cellData = bindings.loadCellData(index, bindings.SOURCE_GROUP_OUTPUT);
    } catch {
      break; // No more cells
    }
    
    // Validate cell data
    if (cellData.length < 16) {
      log.debug(`Cell ${index}: data too short`);
      return 1; // Validation failed
    }
    
    index++;
  }
  
  return 0;
}

bindings.exit(main());
```

## Key Points

- Use `while (true)` with try/catch for cell iteration
- `loadCellData` throws when cell index doesn't exist
- Use `SOURCE_GROUP_OUTPUT` for output cells with same type script
- Use `SOURCE_GROUP_INPUT` for input cells with same type script
- Return non-zero for validation failures

Reference: [CKB JS VM Documentation](https://nervosnetwork.github.io/ckb-js-vm/)

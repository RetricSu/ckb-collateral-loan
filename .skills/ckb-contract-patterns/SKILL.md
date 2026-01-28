---
name: ckb-contract-patterns
description: CKB smart contract patterns for ckb-js-vm. Use when writing, reviewing, or generating CKB smart contracts in TypeScript/JavaScript. Triggers on tasks involving cell validation, token transfers, lock scripts, or type scripts.
license: MIT
metadata:
  author: ckb-script-app
  version: "1.0.0"
---

# CKB Smart Contract Patterns

Common patterns for writing CKB smart contracts using ckb-js-vm. This skill helps AI assistants generate correct and idiomatic CKB contract code.

## When to Apply

Reference these patterns when:

- Writing new CKB smart contracts
- Implementing cell validation logic
- Creating token (UDT) contracts
- Building lock scripts or type scripts
- Reviewing CKB contract code for correctness

## Rule Categories by Priority

| Priority | Category | Impact | Prefix |
| -------- | -------- | ------ | ------ |
| 1 | Contract Structure | CRITICAL | `structure-` |
| 2 | Cell Validation | HIGH | `validation-` |
| 3 | Token Patterns | HIGH | `token-` |

## Quick Reference

### 1. Contract Structure (CRITICAL)

- `structure-main-function` - Every contract must have main() returning exit code
- `structure-exit-call` - Must call bindings.exit(main()) at the end

### 2. Cell Validation (HIGH)

- `validation-iterate-cells` - Use while loop with try/catch to iterate cells
- `validation-group-source` - Use SOURCE_GROUP_* for cells with same script

### 3. Token Patterns (HIGH)

- `token-sum-validation` - Sum inputs/outputs to prevent inflation
- `token-u128-encoding` - Store amounts as u128 little-endian

## How to Use

Read individual rule files for detailed explanations and code examples:

```
rules/structure-main-function.md
rules/validation-iterate-cells.md
rules/token-sum-validation.md
```

Each rule file contains:

- Brief explanation of why it matters
- Use case description
- Complete code example
- Key points and gotchas

## Contract Template

Every CKB contract follows this structure:

```typescript
import * as bindings from '@ckb-js-std/bindings';
import { log } from '@ckb-js-std/core';

function main(): number {
  log.setLevel(log.LogLevel.Debug);
  
  // Your validation logic here
  // Return 0 for success, non-zero for failure
  
  return 0;
}

bindings.exit(main());
```

## Key CKB Concepts

| Concept | Description |
|---------|-------------|
| Cell | Basic data unit (like UTXO with data) |
| Lock Script | Defines who can spend the cell |
| Type Script | Defines rules for cell creation/destruction |
| SOURCE_GROUP_INPUT | Input cells with same script |
| SOURCE_GROUP_OUTPUT | Output cells with same script |

## Full Compiled Document

For the complete guide with all rules expanded: `AGENTS.md`

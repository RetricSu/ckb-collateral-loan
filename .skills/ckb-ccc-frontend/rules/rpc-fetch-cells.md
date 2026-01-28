---
title: RPC Calls to Fetch Chain Data
impact: MEDIUM
impactDescription: Required for reading blockchain state
tags: rpc, client, query
---

## RPC Calls to Fetch Chain Data

Use CCC client to make RPC calls for fetching cells, transactions, headers, and other chain data.

**Use Case:**

Query the blockchain for cells matching specific scripts or get transaction details.

**Incorrect (manual RPC calls):**

```typescript
// Bad: Manual fetch without CCC abstractions
const response = await fetch("http://localhost:8114", {
  method: "POST",
  body: JSON.stringify({
    jsonrpc: "2.0",
    method: "get_cells",
    params: [...],
  }),
});
```

**Correct (using CCC client):**

```typescript
import { ccc, Hex } from "@ckb-ccc/connector-react";
import { buildClient } from "./ckbClient";
import { getNetwork } from "./env";

// Get CCC client
const client = buildClient(getNetwork());

/**
 * Find cells by lock script
 */
async function findCellsByLock(lockScript: ccc.Script): Promise<ccc.Cell[]> {
  const cells: ccc.Cell[] = [];
  
  // Use collector to iterate through cells
  for await (const cell of client.findCellsByLock(lockScript)) {
    cells.push(cell);
  }
  
  return cells;
}

/**
 * Find cells by type script
 */
async function findCellsByType(typeScript: ccc.Script): Promise<ccc.Cell[]> {
  const cells: ccc.Cell[] = [];
  
  for await (const cell of client.findCellsByType(typeScript)) {
    cells.push(cell);
  }
  
  return cells;
}

/**
 * Get transaction by hash
 */
async function getTransaction(txHash: Hex) {
  const tx = await client.getTransaction(txHash);
  return tx;
}

/**
 * Get cell by out point
 */
async function getCell(txHash: Hex, index: number) {
  const cell = await client.getCell({ txHash, index });
  return cell;
}

/**
 * Get current tip block number
 */
async function getTipBlockNumber(): Promise<bigint> {
  const tip = await client.getTip();
  return tip;
}

/**
 * Wait for transaction confirmation
 */
async function waitForTransaction(txHash: Hex): Promise<void> {
  // Poll until transaction is committed
  while (true) {
    const tx = await client.getTransaction(txHash);
    if (tx?.status === "committed") {
      console.log("Transaction confirmed!");
      return;
    }
    // Wait 3 seconds before next check
    await new Promise(resolve => setTimeout(resolve, 3000));
  }
}

/**
 * Get cells with pagination
 */
async function getCellsWithLimit(
  lockScript: ccc.Script,
  limit: number
): Promise<ccc.Cell[]> {
  const cells: ccc.Cell[] = [];
  
  for await (const cell of client.findCellsByLock(lockScript)) {
    cells.push(cell);
    if (cells.length >= limit) break;
  }
  
  return cells;
}
```

## Key Points

- CCC client provides async iterators for cell queries
- Use `findCellsByLock()` to find cells by lock script
- Use `findCellsByType()` to find cells by type script
- Use `getTransaction()` to fetch full transaction details
- Use `getCell()` to fetch a specific cell by outpoint
- Async iterators allow efficient pagination of large result sets
- Always use the client from `buildClient(getNetwork())` for correct network

Reference: [CKB JSON-RPC](https://github.com/nervosnetwork/ckb/tree/develop/rpc)

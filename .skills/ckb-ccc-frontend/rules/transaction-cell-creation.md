---
title: Create Cells with Lock/Type Scripts
impact: HIGH
impactDescription: Core pattern for contract interactions
tags: transaction, cell, lock, type
---

## Create Cells with Lock/Type Scripts

Build CKB transactions that create output cells with your smart contracts as lock scripts (who can spend) or type scripts (validation rules).

**Use Case:**

Create cells governed by your smart contract logic.

**Incorrect (missing cell deps or wrong structure):**

```typescript
// Bad: Missing cell deps, transaction will fail
const tx = ccc.Transaction.from({
  outputs: [{ lock: myScript }],
});
```

**Correct (complete transaction with cell deps):**

```typescript
import { ccc, Hex } from "@ckb-ccc/connector-react";
import systemScripts from "../deployment/system-scripts.json";
import scripts from "../deployment/scripts.json";
import { NetworkType } from "./env";

export class MyContract {
  // ... constructor from previous rule ...

  /**
   * Create a cell with your contract as TYPE script
   * Type scripts validate cell creation/destruction rules
   */
  async createCellWithTypeScript(
    signer: ccc.Signer,
    data: Hex,
    customArgs: Hex
  ): Promise<string> {
    const tx = ccc.Transaction.from({
      outputs: [
        {
          // Lock script: who can spend this cell (user's default lock)
          lock: await signer.getRecommendedAddressObj().then(addr => addr.script),
          // Type script: your contract validates creation/updates
          type: this.buildScript(customArgs),
        },
      ],
      outputsData: [data],
    });

    // Add cell deps for ckb-js-vm and your contract
    tx.addCellDeps(this.ckbJsVmScript.cellDeps);
    tx.addCellDeps(this.contractScript.cellDeps);

    // Complete inputs to cover capacity
    await tx.completeInputsByCapacity(signer);
    
    // Complete fee
    await tx.completeFeeBy(signer);

    // Send transaction
    return await signer.sendTransaction(tx);
  }

  /**
   * Create a cell with your contract as LOCK script
   * Lock scripts validate who can spend the cell
   */
  async createCellWithLockScript(
    signer: ccc.Signer,
    data: Hex,
    customArgs: Hex,
    capacityCkb: number
  ): Promise<string> {
    const capacity = BigInt(capacityCkb) * 10n ** 8n; // CKB to shannon

    const tx = ccc.Transaction.from({
      outputs: [
        {
          // Lock script: your contract controls spending
          lock: this.buildScript(customArgs),
          capacity: capacity,
        },
      ],
      outputsData: [data],
    });

    // Add cell deps
    tx.addCellDeps(this.ckbJsVmScript.cellDeps);
    tx.addCellDeps(this.contractScript.cellDeps);

    // Complete inputs and fee
    await tx.completeInputsByCapacity(signer);
    await tx.completeFeeBy(signer);

    return await signer.sendTransaction(tx);
  }

  /**
   * Consume (spend) a cell with your contract as lock script
   */
  async consumeCell(
    signer: ccc.Signer,
    cellOutPoint: { txHash: Hex; index: number },
    witnessArgs: Hex
  ): Promise<string> {
    // Fetch the cell to spend
    const cell = await this.client.getCell(cellOutPoint);
    if (!cell) throw new Error("Cell not found");

    const tx = ccc.Transaction.from({
      inputs: [
        {
          previousOutput: cellOutPoint,
        },
      ],
      witnesses: [witnessArgs],
    });

    // Add cell deps
    tx.addCellDeps(this.ckbJsVmScript.cellDeps);
    tx.addCellDeps(this.contractScript.cellDeps);

    // Add output to receive the capacity (minus fee)
    const userLock = await signer.getRecommendedAddressObj().then(addr => addr.script);
    tx.addOutput({ lock: userLock }, "0x");

    await tx.completeFeeBy(signer);

    return await signer.sendTransaction(tx);
  }
}
```

## Key Points

- **Lock Script**: Controls who can spend the cell (like ownership)
- **Type Script**: Validates creation/destruction rules (like ERC-20 rules)
- Always add cell deps for ckb-js-vm AND your contract
- Use `completeInputsByCapacity()` to add capacity inputs automatically
- Use `completeFeeBy()` to calculate and pay transaction fee
- Capacity is in shannon (1 CKB = 10^8 shannon)

Reference: [CKB Cell Model](https://docs.nervos.org/docs/basics/concepts/cell-model)

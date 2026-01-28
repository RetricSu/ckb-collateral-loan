---
title: Build Scripts with ckb-js-vm Args Format
impact: HIGH
impactDescription: Required for ckb-js-vm contract interactions
tags: transaction, script, ckb-js-vm
---

## Build Scripts with ckb-js-vm Args Format

When using ckb-js-vm contracts, the script args must follow a specific format: `0x0000` + contract codeHash + hashType byte + custom args.

**Use Case:**

Build lock or type scripts that execute your ckb-js-vm smart contracts.

**Incorrect (wrong args format):**

```typescript
// Bad: Direct custom args without ckb-js-vm format
const script = ccc.Script.from({
  codeHash: contractCodeHash,
  hashType: "type",
  args: "0x1234", // Wrong - missing ckb-js-vm prefix
});
```

**Correct (proper ckb-js-vm args format):**

```typescript
// utils/contract.ts
import {
  ccc,
  HashType,
  hashTypeToBytes,
  Hex,
  hexFrom,
} from "@ckb-ccc/connector-react";
import scripts from "../deployment/scripts.json";
import systemScripts from "../deployment/system-scripts.json";
import { NetworkType } from "./env";
import { buildClient } from "./ckbClient";

export class MyContract {
  contractScript: (typeof scripts.devnet)["hello-world.bc"];
  ckbJsVmScript: Omit<(typeof systemScripts.devnet)["ckb_js_vm"], "file">;
  client: ccc.Client;
  network: NetworkType;

  constructor(network: NetworkType) {
    this.network = network;
    this.client = buildClient(network);

    // Load ckb-js-vm script (the VM that runs JS contracts)
    this.ckbJsVmScript =
      this.network === "devnet"
        ? systemScripts.devnet["ckb_js_vm"]
        : systemScripts.testnet["ckb_js_vm"];

    // Load your deployed contract script
    this.contractScript =
      network === "devnet"
        ? scripts.devnet["hello-world.bc"]
        : scripts.testnet["hello-world.bc"];
  }

  /**
   * Build script args in ckb-js-vm format:
   * 0x0000 + contractCodeHash + hashTypeByte + customArgs
   */
  buildScriptArgs(customArgs: Hex): Hex {
    return hexFrom(
      "0x0000" + // 2-byte prefix (reserved)
      this.contractScript.codeHash.slice(2) + // 32-byte contract code hash
      hexFrom(hashTypeToBytes(this.contractScript.hashType)).slice(2) + // 1-byte hash type
      customArgs.slice(2) // custom args (remove 0x prefix)
    );
  }

  /**
   * Build a complete Script object for lock or type script
   */
  buildScript(customArgs: Hex): ccc.Script {
    return ccc.Script.from({
      // Use ckb-js-vm as the actual code
      codeHash: this.ckbJsVmScript.script.codeHash as Hex,
      hashType: this.ckbJsVmScript.script.hashType as HashType,
      // Args tell ckb-js-vm which contract to run
      args: this.buildScriptArgs(customArgs),
    });
  }
}

// Usage
const contract = new MyContract("devnet");
const myScript = contract.buildScript("0x1234abcd");
```

## Key Points

- ckb-js-vm script runs the actual JS contract
- Args format: `0x0000` (2 bytes) + `codeHash` (32 bytes) + `hashType` (1 byte) + custom args
- Use `hashTypeToBytes()` to convert "type"/"data" to byte
- The codeHash in args points to your deployed contract bytecode
- Add ckb-js-vm as cell dep when building transactions

Reference: [ckb-js-vm Documentation](https://nervosnetwork.github.io/ckb-js-vm/)

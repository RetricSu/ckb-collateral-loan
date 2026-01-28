---
title: Build Network-Specific CKB Client
impact: CRITICAL
impactDescription: Required for all CKB interactions
tags: network, client, rpc
---

## Build Network-Specific CKB Client

Create a factory function that builds the correct CKB client based on the current network. Devnet requires custom configuration while testnet/mainnet use public endpoints.

**Use Case:**

Initialize CKB RPC client for the target network with proper scripts configuration.

**Incorrect (single network only):**

```typescript
// Bad: Only works for testnet
import { ccc } from "@ckb-ccc/connector-react";

const client = new ccc.ClientPublicTestnet();
```

**Correct (multi-network client builder):**

```typescript
// utils/ckbClient.ts
import {
  ccc,
  CellDepInfoLike,
  KnownScript,
  Script,
} from "@ckb-ccc/connector-react";
import systemScripts from "../deployment/system-scripts.json";
import { getNetwork, NetworkType } from "./env";

export type KnownScriptType = Pick<Script, "codeHash" | "hashType"> & {
  cellDeps: CellDepInfoLike[];
};

// Devnet scripts from offckb system-scripts.json
export const DEVNET_SCRIPTS: Record<string, KnownScriptType> = {
  [KnownScript.Secp256k1Blake160]: systemScripts.devnet
    .secp256k1_blake160_sighash_all!.script as KnownScriptType,
  [KnownScript.Secp256k1Multisig]: systemScripts.devnet
    .secp256k1_blake160_multisig_all!.script as KnownScriptType,
  [KnownScript.NervosDao]: systemScripts.devnet.dao!.script as KnownScriptType,
  [KnownScript.AnyoneCanPay]: systemScripts.devnet.anyone_can_pay!
    .script as KnownScriptType,
  [KnownScript.OmniLock]: systemScripts.devnet.omnilock!
    .script as KnownScriptType,
  [KnownScript.XUdt]: systemScripts.devnet.xudt!.script as KnownScriptType,
};

export const buildClient = (network: NetworkType) => {
  switch (network) {
    case "devnet":
      return new ccc.ClientPublicTestnet({
        url: "http://localhost:28114", // offckb devnet RPC URL
        fallbacks: ["http://127.0.0.1:8114"], // fallback URL
        scripts: DEVNET_SCRIPTS, // Register devnet system scripts
      });
    case "testnet":
      return new ccc.ClientPublicTestnet();
    case "mainnet":
      return new ccc.ClientPublicMainnet();

    default:
      throw new Error(`Unsupported network: ${network}`);
  }
};
```

## Key Points

- Devnet uses `offckb` local node at `localhost:28114` (or `8114`)
- Devnet requires registering system scripts from `system-scripts.json`
- Testnet/mainnet use CCC's built-in public endpoints
- The `scripts` option tells CCC where to find known scripts (secp256k1, DAO, etc.)
- Always run `offckb node` before connecting to devnet

Reference: [CCC Documentation](https://docs.ckbccc.com/)

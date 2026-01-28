---
title: Network Environment Setup
impact: CRITICAL
impactDescription: Essential for multi-network support
tags: network, env, configuration
---

## Network Environment Setup

Use environment variables to switch between CKB networks (devnet, testnet, mainnet). This enables the same codebase to work across all environments.

**Use Case:**

Configure your app to connect to different CKB networks without code changes.

**Incorrect (hardcoded network):**

```typescript
// Bad: Hardcoded network, can't switch environments
const client = new ccc.ClientPublicTestnet();
```

**Correct (environment-based network):**

```typescript
// utils/env.ts
export type NetworkType = "devnet" | "testnet" | "mainnet";

// Get network from environment variable, default to "testnet" if not set
export const getNetwork = (): NetworkType => {
  const network = process.env.NEXT_PUBLIC_CKB_NETWORK;

  if (network && isValidNetwork(network)) {
    return network;
  }

  // Default to testnet if not specified or invalid
  return "testnet";
};

// Validate network type
export const isValidNetwork = (network: string): network is NetworkType => {
  return network === "devnet" || network === "testnet" || network === "mainnet";
};
```

**.env.local file:**

```dotenv
# For local development with offckb devnet
NEXT_PUBLIC_CKB_NETWORK=devnet

# For testnet
# NEXT_PUBLIC_CKB_NETWORK=testnet

# For mainnet
# NEXT_PUBLIC_CKB_NETWORK=mainnet
```

## Key Points

- Use `NEXT_PUBLIC_` prefix for client-side access in Next.js
- Always validate environment variable before using
- Provide sensible defaults (testnet is safer than mainnet)
- Create `.env.example` file for documentation

Reference: [Next.js Environment Variables](https://nextjs.org/docs/app/building-your-application/configuring/environment-variables)

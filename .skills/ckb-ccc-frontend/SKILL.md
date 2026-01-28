---
name: ckb-ccc-frontend
description: CKB frontend integration patterns using CCC (Common Chain Connector). Use when building React/Next.js frontends that interact with CKB blockchain, connect wallets, compose transactions, or fetch chain data. Triggers on tasks involving wallet connection, transaction building, RPC calls, or network switching.
license: MIT
metadata:
  author: ckb-script-app
  version: "1.0.0"
---

# CKB Frontend with CCC

Patterns for building CKB blockchain frontends using CCC (Common Chain Connector) library. CCC provides a unified API for wallet connection, transaction composition, and RPC interactions across different CKB networks.

## When to Apply

Reference these patterns when:

- Setting up CCC provider in React/Next.js apps
- Connecting to CKB wallets (JoyID, MetaMask, UniSat, etc.)
- Composing CKB transactions with smart contracts
- Making RPC calls to fetch chain data
- Switching between devnet/testnet/mainnet
- Working with deployed contract scripts

## Rule Categories by Priority

| Priority | Category | Impact | Prefix |
| -------- | -------- | ------ | ------ |
| 1 | Network Configuration | CRITICAL | `network-` |
| 2 | Provider Setup | CRITICAL | `provider-` |
| 3 | Wallet Connection | HIGH | `wallet-` |
| 4 | Transaction Composition | HIGH | `transaction-` |
| 5 | RPC Interactions | MEDIUM | `rpc-` |

## Quick Reference

### 1. Network Configuration (CRITICAL)

- `network-env-setup` - Use .env for network switching
- `network-client-builder` - Build network-specific CKB clients
- `network-script-loading` - Load correct scripts per network

### 2. Provider Setup (CRITICAL)

- `provider-ccc-setup` - Configure CCC Provider with client options
- `provider-devnet-scripts` - Register devnet system scripts

### 3. Wallet Connection (HIGH)

- `wallet-connect-hook` - Use ccc.useCcc() for wallet modal
- `wallet-signer-hook` - Use ccc.useSigner() for signing
- `wallet-balance-address` - Fetch balance and address from signer

### 4. Transaction Composition (HIGH)

- `transaction-script-building` - Build scripts with ckb-js-vm args format
- `transaction-cell-creation` - Create cells with lock/type scripts
- `transaction-send-sign` - Sign and send transactions

### 5. RPC Interactions (MEDIUM)

- `rpc-fetch-cells` - Query cells by lock/type script
- `rpc-get-transaction` - Fetch transaction details

## Key Concepts

| Concept | Description |
|---------|-------------|
| CCC Provider | React context providing CKB client and wallet |
| Signer | Wallet interface for signing transactions |
| Client | RPC client for specific network |
| Script | Lock or Type script (codeHash + hashType + args) |
| Cell Dep | Cell dependency for script execution |

## Network Architecture

```
.env.local
├── NEXT_PUBLIC_CKB_NETWORK=devnet|testnet|mainnet

deployment/
├── scripts.json         # Your deployed contracts per network
└── system-scripts.json  # System scripts (secp256k1, dao, xudt, etc.)
```

## How to Use

Read individual rule files for detailed explanations and code examples:

```
rules/network-env-setup.md
rules/provider-ccc-setup.md
rules/wallet-connect-hook.md
rules/transaction-script-building.md
```

Each rule file contains:

- Brief explanation of why it matters
- Use case description
- Complete code example
- Key points and gotchas

## Full Compiled Document

For the complete guide with all rules expanded: `AGENTS.md`

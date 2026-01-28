# CKB CCC Frontend Patterns

A structured skill for AI assistants to reference when helping users build CKB blockchain frontends using CCC (Common Chain Connector).

## Structure

- `rules/` - Individual rule files (one per pattern)
  - `_sections.md` - Section metadata (titles, impacts, descriptions)
  - `_template.md` - Template for creating new rules
  - `{prefix}-{description}.md` - Individual rule files
- `metadata.json` - Document metadata (version, organization, abstract)
- `SKILL.md` - Skill definition for AI agents
- `AGENTS.md` - Compiled output (generated)

## Available Patterns

### 1. Network Configuration (CRITICAL)

Essential patterns for multi-network support (devnet/testnet/mainnet).

- `network-env-setup.md` - Environment variable configuration
- `network-client-builder.md` - Build network-specific CKB clients
- `network-script-loading.md` - Load correct scripts per network

### 2. Provider Setup (CRITICAL)

CCC Provider configuration in React/Next.js.

- `provider-ccc-setup.md` - Configure CCC Provider with client options

### 3. Wallet Connection (HIGH)

Wallet integration patterns.

- `wallet-connect-hook.md` - Use ccc.useCcc() for wallet modal
- `wallet-signer-hook.md` - Use ccc.useSigner() for signing

### 4. Transaction Composition (HIGH)

Building CKB transactions with smart contracts.

- `transaction-script-building.md` - Build scripts with ckb-js-vm args format
- `transaction-cell-creation.md` - Create cells with lock/type scripts

### 5. RPC Interactions (MEDIUM)

Querying blockchain data.

- `rpc-fetch-cells.md` - Query cells and transactions

## Creating a New Rule

1. Copy `rules/_template.md` to `rules/area-description.md`
2. Choose the appropriate area prefix:
   - `network-` for Network Configuration
   - `provider-` for Provider Setup
   - `wallet-` for Wallet Connection
   - `transaction-` for Transaction Composition
   - `rpc-` for RPC Interactions
3. Fill in the frontmatter and content
4. Include clear code examples from the boilerplate

## Impact Levels

- `CRITICAL` - Required for basic functionality
- `HIGH` - Important for common use cases
- `MEDIUM` - Good practices for advanced scenarios
- `LOW` - Optional optimizations

## Resources

- [CCC Documentation](https://docs.ckbccc.com/)
- [CKB Docs](https://docs.nervos.org/)
- [ckb-js-vm](https://nervosnetwork.github.io/ckb-js-vm/)

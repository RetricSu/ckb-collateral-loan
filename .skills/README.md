# AI Skills

This directory contains AI skills following the [Agent Skills Open Standard](https://github.com/vercel-labs/agent-skills).

## Available Skills

### ckb-contract-patterns

CKB smart contract patterns for ckb-js-vm. Helps AI assistants generate correct and idiomatic CKB contract code.

**Triggers on:**
- "Create a CKB contract"
- "Write a token contract"
- "Implement cell validation"
- Smart contract development tasks

### ckb-ccc-frontend

CKB frontend integration patterns using CCC (Common Chain Connector). Helps AI assistants build React/Next.js frontends that interact with CKB blockchain.

**Triggers on:**
- "Connect to CKB wallet"
- "Build a CKB transaction"
- "Fetch cells from CKB"
- "Switch between devnet and testnet"
- Frontend blockchain integration tasks

## Skill Structure

Each skill follows the standard format:

```
{skill-name}/
├── SKILL.md           # Required: skill definition with frontmatter
├── README.md          # Human-readable documentation
├── metadata.json      # Version and metadata
└── rules/             # Individual rule files
    ├── _sections.md   # Section metadata
    ├── _template.md   # Template for new rules
    └── *.md           # Individual rules
```

## Installation

**For Claude Code:**
```bash
cp -r .skills/ckb-contract-patterns ~/.claude/skills/
```

**For claude.ai:**
Add `SKILL.md` contents to project knowledge or conversation context.

## Adding New Skills

1. Create a new directory under `.skills/`
2. Add `SKILL.md` with proper frontmatter
3. Create `rules/` directory with patterns
4. Add `metadata.json` and `README.md`

See [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills) for more examples.

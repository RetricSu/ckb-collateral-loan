# CKB Contract Patterns

A structured skill for AI assistants to reference when helping users write CKB smart contracts using ckb-js-vm.

## Structure

- `rules/` - Individual rule files (one per pattern)
  - `_sections.md` - Section metadata (titles, impacts, descriptions)
  - `_template.md` - Template for creating new rules
  - `{prefix}-{description}.md` - Individual rule files
- `metadata.json` - Document metadata (version, organization, abstract)
- `SKILL.md` - Skill definition for AI agents
- `AGENTS.md` - Compiled output (generated)

## Available Patterns

### 1. Contract Structure (CRITICAL)

Fundamental patterns for CKB contract structure.

### 2. Cell Validation (HIGH)

Patterns for validating and iterating cells.

### 3. Token Patterns (HIGH)

Patterns for implementing UDT (User Defined Tokens).

## Creating a New Rule

1. Copy `rules/_template.md` to `rules/area-description.md`
2. Choose the appropriate area prefix:
   - `structure-` for Contract Structure
   - `validation-` for Cell Validation
   - `token-` for Token Patterns
3. Fill in the frontmatter and content
4. Include clear code examples

## Impact Levels

- `CRITICAL` - Foundational patterns, causes contract failures if wrong
- `HIGH` - Significant security or correctness implications
- `MEDIUM` - Good practices for maintainable code
- `LOW` - Minor improvements

## Resources

- [The Little Book of ckb-js-vm](https://nervosnetwork.github.io/ckb-js-vm/)
- [CKB JS Quick Start](https://docs.nervos.org/docs/script/js/js-quick-start)
- [CKB RFCs](https://github.com/nervosnetwork/rfcs)

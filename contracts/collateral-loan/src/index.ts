import * as bindings from "@ckb-js-std/bindings";
import { HighLevel, log, HasherCkb } from "@ckb-js-std/core";
import { LoanIdCodec, UnlockProofCodec, Hex } from "./type";

// Error codes
const SUCCESS = 0;
const ERR_INVALID_PREIMAGE = 100;
const ERR_OUTPUT_NOT_TO_BORROWER = 101;
const ERR_DEADLINE_NOT_REACHED = 110;
const ERR_LENDER_MISMATCH = 111;

/**
 * Hash a preimage using blake2b and return first 20 bytes as hex
 */
function hashPreimage(preimage: Hex): string {
  const hasher = new HasherCkb();
  hasher.update(bindings.hex.decode(preimage));
  const digest = hasher.digest();
  // Return first 20 bytes (40 hex chars, no 0x prefix from hex.encode)
  return bindings.hex.encode(digest).slice(0, 40);
}

function main(): number {
  log.setLevel(log.LogLevel.Debug);

  // Load script and extract args
  const script = HighLevel.loadScript();
  // Remove first 35 bytes (js-vm header: 2 bytes flags + 32 bytes code hash + 1 byte hash type)
  const args = script.args.slice(35);

  log.debug(`args: ${bindings.hex.encode(args)}`);

  // Decode loan parameters from args
  const loanId = LoanIdCodec.decode(args);
  const { borrower, lender, hash, since } = loanId;

  log.debug(`borrower: ${borrower}`);
  log.debug(`lender: ${lender}`);
  log.debug(`hash: ${hash}`);
  log.debug(`since: ${since}`);

  // Load witness to determine unlock path
  let witness = new ArrayBuffer(0);
  try {
    const witnessArgs = HighLevel.loadWitnessArgs(
      0,
      bindings.SOURCE_GROUP_INPUT
    );
    if (witnessArgs.lock) {
      witness = witnessArgs.lock;
    }
  } catch (error) {
    log.debug("No witness args found");
  }

  log.debug(`witness length: ${witness.byteLength}`);

  if (witness.byteLength === 0) {
    // ========== LIQUIDATE PATH ==========
    // Lender claims collateral after deadline
    log.debug("=== LIQUIDATE PATH ===");

    // 1. Validate since (deadline must have passed)
    const inputSince = HighLevel.loadInputSince(
      0,
      HighLevel.SOURCE_GROUP_INPUT
    );
    log.debug(`input since: ${inputSince}, required since: ${since}`);

    if (inputSince < since) {
      log.error("Deadline not reached yet");
      return ERR_DEADLINE_NOT_REACHED;
    }

    // 2. Validate lender identity
    // Second input must be a cell owned by the lender (proves lender identity)
    const lenderLockHash = HighLevel.loadCellLockHash(
      1,
      HighLevel.SOURCE_INPUT
    );
    // Get first 20 bytes (40 hex chars)
    const lenderLockHashHex = bindings.hex.encode(lenderLockHash).slice(0, 40);
    log.debug(`lender lock hash from input[1]: ${lenderLockHashHex}`);
    log.debug(`expected lender: ${lender}`);

    if (lenderLockHashHex !== lender) {
      log.error("Lender identity mismatch");
      return ERR_LENDER_MISMATCH;
    }

    log.debug("Liquidation successful");
    return SUCCESS;
  } else {
    // ========== REPAY PATH ==========
    // Borrower reclaims collateral with secret
    log.debug("=== REPAY PATH ===");

    // Decode unlock proof from witness
    const unlockProof = UnlockProofCodec.decode(witness);
    const preimage = unlockProof.preimage;
    log.debug(`preimage: ${preimage}`);

    // 1. Validate preimage hash
    const computedHash = hashPreimage(preimage);
    log.debug(`computed hash: ${computedHash}`);
    log.debug(`expected hash: ${hash}`);

    if (computedHash !== hash) {
      log.error("Invalid preimage - hash mismatch");
      return ERR_INVALID_PREIMAGE;
    }

    // 2. Validate output goes to borrower
    const outputLockHash = HighLevel.loadCellLockHash(
      0,
      HighLevel.SOURCE_OUTPUT
    );
    // Get first 20 bytes (40 hex chars)
    const outputLockHashHex = bindings.hex.encode(outputLockHash).slice(0, 40);
    log.debug(`output lock hash: ${outputLockHashHex}`);
    log.debug(`expected borrower: ${borrower}`);

    if (outputLockHashHex !== borrower) {
      log.error("Output not sent to borrower");
      return ERR_OUTPUT_NOT_TO_BORROWER;
    }

    log.debug("Repayment successful");
    return SUCCESS;
  }
}

bindings.exit(main());

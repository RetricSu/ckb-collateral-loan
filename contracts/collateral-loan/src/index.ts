import * as bindings from "@ckb-js-std/bindings";
import { HighLevel, log, numFromBytes } from "@ckb-js-std/core";
import { LoanIdCodec } from "./type";

// Error codes
const SUCCESS = 0;
const ERR_UDT_OUTPUT_NOT_FOUND = 100;
const ERR_UDT_AMOUNT_INSUFFICIENT = 101;
const ERR_UDT_OUTPUT_NOT_TO_LENDER = 102;
const ERR_CKB_OUTPUT_NOT_TO_BORROWER = 103;
const ERR_DEADLINE_NOT_REACHED = 110;
const ERR_LENDER_MISMATCH = 111;

/**
 * Read UDT amount from cell data (first 16 bytes, little-endian u128)
 */
function readUdtAmount(data: ArrayBuffer): bigint {
  if (data.byteLength < 16) {
    return 0n;
  }
  const bytes = new Uint8Array(data, 0, 16);
  // Manual little-endian u128 parsing
  let result = 0n;
  for (let i = 0; i < 16; i++) {
    result |= BigInt(bytes[i]) << BigInt(i * 8);
  }
  return result;
}

/**
 * Find UDT output to lender and verify amount
 */
function verifyUdtRepayment(
  lenderLockHash: string,
  udtTypeHash: string,
  requiredAmount: bigint
): number {
  let index = 0;
  let totalUdtToLender = 0n;

  // Iterate through all outputs
  while (true) {
    try {
      // Check if output has the correct UDT type script
      const outputTypeHash = HighLevel.loadCellTypeHash(
        index,
        HighLevel.SOURCE_OUTPUT
      );

      if (outputTypeHash) {
        const outputTypeHashHex = bindings.hex.encode(outputTypeHash);
        log.debug(`output[${index}] type hash: ${outputTypeHashHex}`);

        if (outputTypeHashHex === udtTypeHash) {
          // This output has the correct UDT type, check if it goes to lender
          const outputLockHash = HighLevel.loadCellLockHash(
            index,
            HighLevel.SOURCE_OUTPUT
          );
          const outputLockHashHex = bindings.hex
            .encode(outputLockHash)
            .slice(0, 40);
          log.debug(`output[${index}] lock hash: ${outputLockHashHex}`);

          if (outputLockHashHex === lenderLockHash) {
            // Read UDT amount from cell data
            const cellData = bindings.loadCellData(
              index,
              bindings.SOURCE_OUTPUT
            );
            const udtAmount = readUdtAmount(cellData);
            log.debug(`output[${index}] UDT amount: ${udtAmount}`);
            totalUdtToLender += udtAmount;
          }
        }
      }
      index++;
    } catch {
      // No more outputs
      break;
    }
  }

  log.debug(`Total UDT to lender: ${totalUdtToLender}`);
  log.debug(`Required amount: ${requiredAmount}`);

  if (totalUdtToLender < requiredAmount) {
    log.error("Insufficient UDT repayment to lender");
    return ERR_UDT_AMOUNT_INSUFFICIENT;
  }

  return SUCCESS;
}

/**
 * Verify CKB output goes to borrower
 */
function verifyCkbToBorrower(borrowerLockHash: string): number {
  // Check first output goes to borrower (the CKB collateral return)
  const outputLockHash = HighLevel.loadCellLockHash(0, HighLevel.SOURCE_OUTPUT);
  const outputLockHashHex = bindings.hex.encode(outputLockHash).slice(0, 40);

  log.debug(`output[0] lock hash: ${outputLockHashHex}`);
  log.debug(`expected borrower: ${borrowerLockHash}`);

  if (outputLockHashHex !== borrowerLockHash) {
    log.error("CKB output not sent to borrower");
    return ERR_CKB_OUTPUT_NOT_TO_BORROWER;
  }

  return SUCCESS;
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
  const { borrower, lender, udtTypeHash, udtAmount, since } = loanId;

  log.debug(`borrower: ${borrower}`);
  log.debug(`lender: ${lender}`);
  log.debug(`udtTypeHash: ${udtTypeHash}`);
  log.debug(`udtAmount: ${udtAmount}`);
  log.debug(`since: ${since}`);

  // Determine path by checking if there's UDT output to lender
  // Repay path: UDT output exists to lender
  // Liquidate path: No UDT output to lender (lender claims CKB collateral)

  let hasUdtToLender = false;
  let index = 0;

  // Check all outputs for UDT to lender
  while (true) {
    try {
      const outputTypeHash = HighLevel.loadCellTypeHash(
        index,
        HighLevel.SOURCE_OUTPUT
      );

      if (outputTypeHash) {
        const outputTypeHashHex = bindings.hex.encode(outputTypeHash);
        if (outputTypeHashHex === udtTypeHash) {
          // This output has the correct UDT type, check if it goes to lender
          const outputLockHash = HighLevel.loadCellLockHash(
            index,
            HighLevel.SOURCE_OUTPUT
          );
          const outputLockHashHex = bindings.hex
            .encode(outputLockHash)
            .slice(0, 40);

          if (outputLockHashHex === lender) {
            hasUdtToLender = true;
            break;
          }
        }
      }
      index++;
    } catch {
      break;
    }
  }

  log.debug(`Has UDT to lender: ${hasUdtToLender}`);

  if (!hasUdtToLender) {
    // ========== LIQUIDATE PATH ==========
    // Lender claims collateral after deadline
    log.debug("=== LIQUIDATE PATH ===");

    // 1. Validate since (deadline must have passed)
    const inputSince = HighLevel.loadInputSince(0, HighLevel.SOURCE_GROUP_INPUT);
    log.debug(`input since: ${inputSince}, required since: ${since}`);

    if (inputSince < since) {
      log.error("Deadline not reached yet");
      return ERR_DEADLINE_NOT_REACHED;
    }

    // 2. Validate lender identity
    // Second input must be a cell owned by the lender (proves lender identity)
    const lenderLockHash = HighLevel.loadCellLockHash(1, HighLevel.SOURCE_INPUT);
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
    // Borrower repays UDT to get back CKB collateral
    log.debug("=== REPAY PATH ===");

    // 1. Verify UDT output to lender with correct amount
    const udtResult = verifyUdtRepayment(lender, udtTypeHash, udtAmount);
    if (udtResult !== SUCCESS) {
      return udtResult;
    }

    // 2. Verify CKB output goes to borrower
    const ckbResult = verifyCkbToBorrower(borrower);
    if (ckbResult !== SUCCESS) {
      return ckbResult;
    }

    log.debug("Repayment successful");
    return SUCCESS;
  }
}

bindings.exit(main());

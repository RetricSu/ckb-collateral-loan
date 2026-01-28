import * as bindings from "@ckb-js-std/bindings";
import { HighLevel, log, numToBytes, mol, BytesLike } from "@ckb-js-std/core";
import { LoanOfferCodec } from "./type";

// Re-define codecs here for collateral loan verification
const Bytes20Codec: mol.Codec<string, string> = mol.Codec.from({
  byteLength: 20,
  encode: (hex: string) => bindings.hex.decode(hex),
  decode: (bytes: BytesLike) => bindings.hex.encode(bytes),
});

const Bytes32Codec: mol.Codec<string, string> = mol.Codec.from({
  byteLength: 32,
  encode: (hex: string) => bindings.hex.decode(hex),
  decode: (bytes: BytesLike) => bindings.hex.encode(bytes),
});

const Uint128Codec: mol.Codec<bigint, bigint> = mol.Codec.from({
  byteLength: 16,
  encode: (value: bigint) => numToBytes(value, 16),
  decode: (bytes: BytesLike) => {
    const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes as ArrayBuffer);
    let result = 0n;
    for (let i = 0; i < 16; i++) {
      result |= BigInt(arr[i]) << BigInt(i * 8);
    }
    return result;
  },
});

const CollateralLoanIdCodec = mol.table({
  borrower: Bytes20Codec,
  lender: Bytes20Codec,
  udtTypeHash: Bytes32Codec,
  udtAmount: Uint128Codec,
  since: mol.Uint64,
});

// Error codes
const SUCCESS = 0;
const ERR_COLLATERAL_CELL_NOT_FOUND = 100;
const ERR_COLLATERAL_AMOUNT_INSUFFICIENT = 101;
const ERR_COLLATERAL_PARAMS_MISMATCH = 102;
const ERR_UDT_OUTPUT_NOT_TO_BORROWER = 103;
const ERR_BORROWER_MISMATCH = 104;
const ERR_OFFER_DEADLINE_NOT_REACHED = 110;
const ERR_UDT_NOT_RETURNED = 111;

// Zero borrower address (for open offers)
const ZERO_BORROWER = "0000000000000000000000000000000000000000";

function readUdtAmount(data: ArrayBuffer): bigint {
  if (data.byteLength < 16) return 0n;
  const bytes = new Uint8Array(data, 0, 16);
  let result = 0n;
  for (let i = 0; i < 16; i++) {
    result |= BigInt(bytes[i]) << BigInt(i * 8);
  }
  return result;
}

function verifyCollateralCell(
  expectedBorrower: string,
  expectedLender: string,
  expectedUdtTypeHash: string,
  expectedRepayAmount: bigint,
  expectedCollateralAmount: bigint,
  expectedRepayDeadline: bigint,
  collateralLoanCodeHash: string,
  collateralLoanHashType: string
): number {
  let index = 0;
  while (true) {
    try {
      const outputLock = HighLevel.loadCellLock(index, HighLevel.SOURCE_OUTPUT);
      const outputCodeHash = bindings.hex.encode(outputLock.codeHash);
      const outputHashType = outputLock.hashType === 1 ? "type" : "data";

      if (outputCodeHash === collateralLoanCodeHash && outputHashType === collateralLoanHashType) {
        const capacity = HighLevel.loadCellCapacity(index, HighLevel.SOURCE_OUTPUT);
        log.debug(`collateral capacity: ${capacity}`);

        if (capacity < expectedCollateralAmount) {
          log.error(`Collateral insufficient: ${capacity} < ${expectedCollateralAmount}`);
          return ERR_COLLATERAL_AMOUNT_INSUFFICIENT;
        }

        const lockArgs = outputLock.args;
        const loanIdBytes = lockArgs.slice(35);
        const loanId = CollateralLoanIdCodec.decode(loanIdBytes);

        log.debug(`collateral borrower: ${loanId.borrower}`);
        log.debug(`collateral lender: ${loanId.lender}`);

        if (loanId.borrower !== expectedBorrower) {
          log.error(`Borrower mismatch`);
          return ERR_COLLATERAL_PARAMS_MISMATCH;
        }
        if (loanId.lender !== expectedLender) {
          log.error(`Lender mismatch`);
          return ERR_COLLATERAL_PARAMS_MISMATCH;
        }
        if (loanId.udtTypeHash !== expectedUdtTypeHash) {
          log.error(`UDT type hash mismatch`);
          return ERR_COLLATERAL_PARAMS_MISMATCH;
        }
        if (loanId.udtAmount !== expectedRepayAmount) {
          log.error(`Repay amount mismatch: ${loanId.udtAmount} != ${expectedRepayAmount}`);
          return ERR_COLLATERAL_PARAMS_MISMATCH;
        }
        if (loanId.since !== expectedRepayDeadline) {
          log.error(`Deadline mismatch: ${loanId.since} != ${expectedRepayDeadline}`);
          return ERR_COLLATERAL_PARAMS_MISMATCH;
        }

        log.debug("Collateral cell verified");
        return SUCCESS;
      }
      index++;
    } catch {
      break;
    }
  }

  log.error("Collateral cell not found");
  return ERR_COLLATERAL_CELL_NOT_FOUND;
}

function verifyUdtToBorrower(
  borrowerLockHash: string,
  udtTypeHash: string,
  expectedAmount: bigint
): number {
  let index = 0;
  let totalUdt = 0n;

  while (true) {
    try {
      const outputTypeHash = HighLevel.loadCellTypeHash(index, HighLevel.SOURCE_OUTPUT);
      if (outputTypeHash) {
        const typeHashHex = bindings.hex.encode(outputTypeHash);
        if (typeHashHex === udtTypeHash) {
          const lockHash = HighLevel.loadCellLockHash(index, HighLevel.SOURCE_OUTPUT);
          const lockHashHex = bindings.hex.encode(lockHash).slice(0, 40);
          if (lockHashHex === borrowerLockHash) {
            const cellData = bindings.loadCellData(index, bindings.SOURCE_OUTPUT);
            totalUdt += readUdtAmount(cellData);
          }
        }
      }
      index++;
    } catch {
      break;
    }
  }

  log.debug(`UDT to borrower: ${totalUdt}, expected: ${expectedAmount}`);
  if (totalUdt < expectedAmount) {
    log.error("Insufficient UDT to borrower");
    return ERR_UDT_OUTPUT_NOT_TO_BORROWER;
  }
  return SUCCESS;
}

function main(): number {
  log.setLevel(log.LogLevel.Debug);

  const script = HighLevel.loadScript();
  const args = script.args.slice(35);

  const offer = LoanOfferCodec.decode(args);
  const {
    lender, borrower, udtTypeHash, udtAmount,
    interestAmount, collateralAmount, repayDeadline, offerDeadline,
  } = offer;

  log.debug(`lender: ${lender}`);
  log.debug(`borrower: ${borrower}`);
  log.debug(`udtAmount: ${udtAmount}`);
  log.debug(`interestAmount: ${interestAmount}`);

  const totalRepayAmount = udtAmount + interestAmount;

  let totalInputs = 0;
  while (true) {
    try {
      bindings.loadInput(totalInputs, bindings.SOURCE_INPUT);
      totalInputs++;
    } catch {
      break;
    }
  }

  log.debug(`Total inputs: ${totalInputs}`);

  if (totalInputs === 1) {
    // ========== CANCEL PATH ==========
    log.debug("=== CANCEL PATH ===");

    const inputSince = HighLevel.loadInputSince(0, HighLevel.SOURCE_GROUP_INPUT);
    log.debug(`since: ${inputSince}, required: ${offerDeadline}`);

    if (inputSince < offerDeadline) {
      log.error("Offer deadline not reached");
      return ERR_OFFER_DEADLINE_NOT_REACHED;
    }

    let index = 0;
    let udtToLender = 0n;
    while (true) {
      try {
        const typeHash = HighLevel.loadCellTypeHash(index, HighLevel.SOURCE_OUTPUT);
        if (typeHash) {
          const typeHashHex = bindings.hex.encode(typeHash);
          if (typeHashHex === udtTypeHash) {
            const lockHash = HighLevel.loadCellLockHash(index, HighLevel.SOURCE_OUTPUT);
            const lockHashHex = bindings.hex.encode(lockHash).slice(0, 40);
            if (lockHashHex === lender) {
              const cellData = bindings.loadCellData(index, bindings.SOURCE_OUTPUT);
              udtToLender += readUdtAmount(cellData);
            }
          }
        }
        index++;
      } catch {
        break;
      }
    }

    log.debug(`UDT to lender: ${udtToLender}`);
    if (udtToLender < udtAmount) {
      log.error("UDT not returned to lender");
      return ERR_UDT_NOT_RETURNED;
    }

    log.debug("Cancel successful");
    return SUCCESS;
  } else {
    // ========== ACCEPT PATH ==========
    log.debug("=== ACCEPT PATH ===");

    const actualBorrowerHash = HighLevel.loadCellLockHash(1, HighLevel.SOURCE_INPUT);
    const actualBorrower = bindings.hex.encode(actualBorrowerHash).slice(0, 40);
    log.debug(`actual borrower: ${actualBorrower}`);

    if (borrower !== ZERO_BORROWER && actualBorrower !== borrower) {
      log.error(`Borrower mismatch: ${actualBorrower} != ${borrower}`);
      return ERR_BORROWER_MISMATCH;
    }

    const ckbJsVmCodeHash = bindings.hex.encode(script.codeHash);
    const ckbJsVmHashType = script.hashType === 1 ? "type" : "data";

    const collateralResult = verifyCollateralCell(
      actualBorrower, lender, udtTypeHash, totalRepayAmount,
      collateralAmount, repayDeadline, ckbJsVmCodeHash, ckbJsVmHashType
    );
    if (collateralResult !== SUCCESS) return collateralResult;

    const udtResult = verifyUdtToBorrower(actualBorrower, udtTypeHash, udtAmount);
    if (udtResult !== SUCCESS) return udtResult;

    log.debug("Accept successful");
    return SUCCESS;
  }
}

bindings.exit(main());

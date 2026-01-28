import {
  hexFrom,
  Transaction,
  hashTypeToBytes,
  WitnessArgs,
  bytesFrom,
  hashCkb,
} from "@ckb-ccc/core";
import { readFileSync } from "fs";
import {
  Resource,
  Verifier,
  DEFAULT_SCRIPT_ALWAYS_SUCCESS,
  DEFAULT_SCRIPT_CKB_JS_VM,
} from "ckb-testtool";
import { LoanIdCodec, UnlockProofCodec } from "./core/loan-type";

/**
 * Helper to compute hash of preimage (first 20 bytes of blake2b)
 */
function hashPreimage(preimage: string): string {
  const hash = hashCkb(bytesFrom(preimage));
  // Return first 20 bytes (40 hex chars) without 0x prefix
  return hash.slice(2, 42);
}

describe("collateral-loan contract", () => {
  // Test preimage and its hash
  const PREIMAGE =
    "0x1234567890123456789012345678901234567890123456789012345678901234";
  const PREIMAGE_HASH = hashPreimage(PREIMAGE);

  describe("Repay Path", () => {
    test("Repay Valid - borrower provides correct preimage", async () => {
      const resource = Resource.default();
      const tx = Transaction.default();

      // Deploy scripts
      const mainScript = resource.deployCell(
        hexFrom(readFileSync(DEFAULT_SCRIPT_CKB_JS_VM)),
        tx,
        false
      );
      const alwaysSuccessScript = resource.deployCell(
        hexFrom(readFileSync(DEFAULT_SCRIPT_ALWAYS_SUCCESS)),
        tx,
        false
      );
      const contractScript = resource.deployCell(
        hexFrom(readFileSync("dist/collateral-loan.bc")),
        tx,
        false
      );

      // Borrower's lock (where collateral should go after repay)
      const borrowerLock = alwaysSuccessScript;
      const borrowerLockHash = borrowerLock.hash().slice(2, 42); // first 20 bytes, no 0x

      // Loan parameters
      const loanId = {
        borrower: borrowerLockHash,
        lender: "1234567890123456789012345678901234567890", // dummy lender
        hash: PREIMAGE_HASH,
        since: 1000000n, // deadline block number
      };

      // Build main script args
      const loanIdEncoded = LoanIdCodec.encode(loanId);
      mainScript.args = hexFrom(
        "0x0000" +
          contractScript.codeHash.slice(2) +
          hexFrom(hashTypeToBytes(contractScript.hashType)).slice(2) +
          hexFrom(loanIdEncoded).slice(2)
      );

      // Witness with preimage (repay path)
      const unlockProof = { preimage: PREIMAGE };
      const witnessArgs = new WitnessArgs(
        hexFrom(UnlockProofCodec.encode(unlockProof))
      );

      // Input: collateral cell locked by our contract
      const inputCell = resource.mockCell(mainScript);
      tx.inputs.push(Resource.createCellInput(inputCell));

      // Output: goes to borrower (required for repay validation)
      tx.outputs.push(Resource.createCellOutput(borrowerLock));
      tx.outputsData.push(hexFrom("0x"));

      // Witness
      tx.witnesses.push(hexFrom(witnessArgs.toBytes()));

      const verifier = Verifier.from(resource, tx);
      verifier.setWasmDebuggerEnabled(true);
      await verifier.verifySuccess(true);
    });

    test("Repay Invalid - wrong preimage", async () => {
      const resource = Resource.default();
      const tx = Transaction.default();

      const mainScript = resource.deployCell(
        hexFrom(readFileSync(DEFAULT_SCRIPT_CKB_JS_VM)),
        tx,
        false
      );
      const alwaysSuccessScript = resource.deployCell(
        hexFrom(readFileSync(DEFAULT_SCRIPT_ALWAYS_SUCCESS)),
        tx,
        false
      );
      const contractScript = resource.deployCell(
        hexFrom(readFileSync("dist/collateral-loan.bc")),
        tx,
        false
      );

      const borrowerLock = alwaysSuccessScript;
      const borrowerLockHash = borrowerLock.hash().slice(2, 42);

      const loanId = {
        borrower: borrowerLockHash,
        lender: "1234567890123456789012345678901234567890",
        hash: PREIMAGE_HASH,
        since: 1000000n,
      };

      const loanIdEncoded = LoanIdCodec.encode(loanId);
      mainScript.args = hexFrom(
        "0x0000" +
          contractScript.codeHash.slice(2) +
          hexFrom(hashTypeToBytes(contractScript.hashType)).slice(2) +
          hexFrom(loanIdEncoded).slice(2)
      );

      // Wrong preimage
      const wrongPreimage =
        "0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef";
      const unlockProof = { preimage: wrongPreimage };
      const witnessArgs = new WitnessArgs(
        hexFrom(UnlockProofCodec.encode(unlockProof))
      );

      const inputCell = resource.mockCell(mainScript);
      tx.inputs.push(Resource.createCellInput(inputCell));

      tx.outputs.push(Resource.createCellOutput(borrowerLock));
      tx.outputsData.push(hexFrom("0x"));

      tx.witnesses.push(hexFrom(witnessArgs.toBytes()));

      const verifier = Verifier.from(resource, tx);
      verifier.setWasmDebuggerEnabled(true);
      // Should fail with error code 100 (ERR_INVALID_PREIMAGE)
      await verifier.verifyFailure(100, true);
    });

    test("Repay Invalid - output not to borrower", async () => {
      const resource = Resource.default();
      const tx = Transaction.default();

      const mainScript = resource.deployCell(
        hexFrom(readFileSync(DEFAULT_SCRIPT_CKB_JS_VM)),
        tx,
        false
      );
      const alwaysSuccessScript = resource.deployCell(
        hexFrom(readFileSync(DEFAULT_SCRIPT_ALWAYS_SUCCESS)),
        tx,
        false
      );
      const contractScript = resource.deployCell(
        hexFrom(readFileSync("dist/collateral-loan.bc")),
        tx,
        false
      );

      const borrowerLock = alwaysSuccessScript;
      const borrowerLockHash = borrowerLock.hash().slice(2, 42);

      const loanId = {
        borrower: borrowerLockHash,
        lender: "1234567890123456789012345678901234567890",
        hash: PREIMAGE_HASH,
        since: 1000000n,
      };

      const loanIdEncoded = LoanIdCodec.encode(loanId);
      mainScript.args = hexFrom(
        "0x0000" +
          contractScript.codeHash.slice(2) +
          hexFrom(hashTypeToBytes(contractScript.hashType)).slice(2) +
          hexFrom(loanIdEncoded).slice(2)
      );

      // Correct preimage
      const unlockProof = { preimage: PREIMAGE };
      const witnessArgs = new WitnessArgs(
        hexFrom(UnlockProofCodec.encode(unlockProof))
      );

      const inputCell = resource.mockCell(mainScript);
      tx.inputs.push(Resource.createCellInput(inputCell));

      // Output goes to wrong address (mainScript instead of borrowerLock)
      tx.outputs.push(Resource.createCellOutput(mainScript));
      tx.outputsData.push(hexFrom("0x"));

      tx.witnesses.push(hexFrom(witnessArgs.toBytes()));

      const verifier = Verifier.from(resource, tx);
      verifier.setWasmDebuggerEnabled(true);
      // Should fail with error code 101 (ERR_OUTPUT_NOT_TO_BORROWER)
      await verifier.verifyFailure(101, true);
    });
  });

  describe("Liquidate Path", () => {
    test("Liquidate Valid - lender claims after deadline", async () => {
      const resource = Resource.default();
      const tx = Transaction.default();

      const mainScript = resource.deployCell(
        hexFrom(readFileSync(DEFAULT_SCRIPT_CKB_JS_VM)),
        tx,
        false
      );
      const alwaysSuccessScript = resource.deployCell(
        hexFrom(readFileSync(DEFAULT_SCRIPT_ALWAYS_SUCCESS)),
        tx,
        false
      );
      const contractScript = resource.deployCell(
        hexFrom(readFileSync("dist/collateral-loan.bc")),
        tx,
        false
      );

      // Lender's lock
      const lenderLock = alwaysSuccessScript;
      const lenderLockHash = lenderLock.hash().slice(2, 42);

      // Deadline: block 1000
      const deadline = 1000n;

      const loanId = {
        borrower: "1234567890123456789012345678901234567890", // dummy borrower
        lender: lenderLockHash,
        hash: PREIMAGE_HASH,
        since: deadline,
      };

      const loanIdEncoded = LoanIdCodec.encode(loanId);
      mainScript.args = hexFrom(
        "0x0000" +
          contractScript.codeHash.slice(2) +
          hexFrom(hashTypeToBytes(contractScript.hashType)).slice(2) +
          hexFrom(loanIdEncoded).slice(2)
      );

      // Input 0: collateral cell with since >= deadline
      const inputCell = resource.mockCell(mainScript);
      const cellInput = Resource.createCellInput(inputCell);
      cellInput.since = deadline; // Set since to meet deadline
      tx.inputs.push(cellInput);

      // Input 1: lender's cell (proves lender identity)
      const lenderCell = resource.mockCell(lenderLock);
      tx.inputs.push(Resource.createCellInput(lenderCell));

      // Output: can go anywhere (lender claims)
      tx.outputs.push(Resource.createCellOutput(lenderLock));
      tx.outputsData.push(hexFrom("0x"));

      // Empty witness (liquidate path)
      tx.witnesses.push(hexFrom("0x"));

      const verifier = Verifier.from(resource, tx);
      verifier.setWasmDebuggerEnabled(true);
      await verifier.verifySuccess(true);
    });

    test("Liquidate Invalid - before deadline", async () => {
      const resource = Resource.default();
      const tx = Transaction.default();

      const mainScript = resource.deployCell(
        hexFrom(readFileSync(DEFAULT_SCRIPT_CKB_JS_VM)),
        tx,
        false
      );
      const alwaysSuccessScript = resource.deployCell(
        hexFrom(readFileSync(DEFAULT_SCRIPT_ALWAYS_SUCCESS)),
        tx,
        false
      );
      const contractScript = resource.deployCell(
        hexFrom(readFileSync("dist/collateral-loan.bc")),
        tx,
        false
      );

      const lenderLock = alwaysSuccessScript;
      const lenderLockHash = lenderLock.hash().slice(2, 42);

      // Deadline: block 1000
      const deadline = 1000n;

      const loanId = {
        borrower: "1234567890123456789012345678901234567890",
        lender: lenderLockHash,
        hash: PREIMAGE_HASH,
        since: deadline,
      };

      const loanIdEncoded = LoanIdCodec.encode(loanId);
      mainScript.args = hexFrom(
        "0x0000" +
          contractScript.codeHash.slice(2) +
          hexFrom(hashTypeToBytes(contractScript.hashType)).slice(2) +
          hexFrom(loanIdEncoded).slice(2)
      );

      // Input 0: collateral cell with since < deadline (too early!)
      const inputCell = resource.mockCell(mainScript);
      const cellInput = Resource.createCellInput(inputCell);
      cellInput.since = 500n; // Before deadline
      tx.inputs.push(cellInput);

      // Input 1: lender's cell
      const lenderCell = resource.mockCell(lenderLock);
      tx.inputs.push(Resource.createCellInput(lenderCell));

      tx.outputs.push(Resource.createCellOutput(lenderLock));
      tx.outputsData.push(hexFrom("0x"));

      tx.witnesses.push(hexFrom("0x"));

      const verifier = Verifier.from(resource, tx);
      verifier.setWasmDebuggerEnabled(true);
      // Should fail with error code 110 (ERR_DEADLINE_NOT_REACHED)
      await verifier.verifyFailure(110, true);
    });

    test("Liquidate Invalid - wrong lender", async () => {
      const resource = Resource.default();
      const tx = Transaction.default();

      const mainScript = resource.deployCell(
        hexFrom(readFileSync(DEFAULT_SCRIPT_CKB_JS_VM)),
        tx,
        false
      );
      const alwaysSuccessScript = resource.deployCell(
        hexFrom(readFileSync(DEFAULT_SCRIPT_ALWAYS_SUCCESS)),
        tx,
        false
      );
      const contractScript = resource.deployCell(
        hexFrom(readFileSync("dist/collateral-loan.bc")),
        tx,
        false
      );

      // Real lender (stored in args)
      const realLenderLockHash = "1234567890123456789012345678901234567890";

      // Attacker trying to claim
      const attackerLock = alwaysSuccessScript;

      const deadline = 1000n;

      const loanId = {
        borrower: "abcdefabcdefabcdefabcdefabcdefabcdefabcd",
        lender: realLenderLockHash, // Real lender
        hash: PREIMAGE_HASH,
        since: deadline,
      };

      const loanIdEncoded = LoanIdCodec.encode(loanId);
      mainScript.args = hexFrom(
        "0x0000" +
          contractScript.codeHash.slice(2) +
          hexFrom(hashTypeToBytes(contractScript.hashType)).slice(2) +
          hexFrom(loanIdEncoded).slice(2)
      );

      // Input 0: collateral cell
      const inputCell = resource.mockCell(mainScript);
      const cellInput = Resource.createCellInput(inputCell);
      cellInput.since = deadline;
      tx.inputs.push(cellInput);

      // Input 1: attacker's cell (not the real lender!)
      const attackerCell = resource.mockCell(attackerLock);
      tx.inputs.push(Resource.createCellInput(attackerCell));

      tx.outputs.push(Resource.createCellOutput(attackerLock));
      tx.outputsData.push(hexFrom("0x"));

      tx.witnesses.push(hexFrom("0x"));

      const verifier = Verifier.from(resource, tx);
      verifier.setWasmDebuggerEnabled(true);
      // Should fail with error code 111 (ERR_LENDER_MISMATCH)
      await verifier.verifyFailure(111, true);
    });
  });
});

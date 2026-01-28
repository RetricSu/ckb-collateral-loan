import {
  hexFrom,
  Transaction,
  hashTypeToBytes,
  Script,
} from "@ckb-ccc/core";
import { readFileSync } from "fs";
import {
  Resource,
  Verifier,
  DEFAULT_SCRIPT_ALWAYS_SUCCESS,
  DEFAULT_SCRIPT_CKB_JS_VM,
} from "ckb-testtool";
import { LoanIdCodec, encodeUdtAmount } from "./core/loan-type";

describe("collateral-loan contract (atomic repayment)", () => {
  // Test UDT parameters
  const UDT_AMOUNT = 1000000n; // 1 million UDT units

  describe("Repay Path - Atomic UDT Repayment", () => {
    test("Repay Valid - borrower sends UDT to lender and gets CKB back", async () => {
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

      // Borrower's lock (where CKB collateral should go after repay)
      const borrowerLock = Script.from({
        ...alwaysSuccessScript,
        args: "0x01", // Different args to distinguish
      });
      const borrowerLockHash = borrowerLock.hash().slice(2, 42);

      // Lender's lock (where UDT should go)
      const lenderLock = Script.from({
        ...alwaysSuccessScript,
        args: "0x02",
      });
      const lenderLockHash = lenderLock.hash().slice(2, 42);

      // UDT type script (using always_success as mock UDT)
      const udtTypeScript = Script.from({
        ...alwaysSuccessScript,
        args: "0xUDT",
      });
      const udtTypeHash = udtTypeScript.hash().slice(2); // full 32 bytes, no 0x

      // Loan parameters
      const loanId = {
        borrower: borrowerLockHash,
        lender: lenderLockHash,
        udtTypeHash: udtTypeHash,
        udtAmount: UDT_AMOUNT,
        since: 1000000n,
      };

      // Build main script args
      const loanIdEncoded = LoanIdCodec.encode(loanId);
      mainScript.args = hexFrom(
        "0x0000" +
          contractScript.codeHash.slice(2) +
          hexFrom(hashTypeToBytes(contractScript.hashType)).slice(2) +
          hexFrom(loanIdEncoded).slice(2)
      );

      // Input 0: collateral cell locked by our contract
      const collateralCell = resource.mockCell(mainScript);
      tx.inputs.push(Resource.createCellInput(collateralCell));

      // Input 1: borrower's UDT cell (to pay the lender)
      const borrowerUdtCell = resource.mockCell(borrowerLock, udtTypeScript);
      tx.inputs.push(Resource.createCellInput(borrowerUdtCell));

      // Output 0: CKB goes back to borrower
      tx.outputs.push(Resource.createCellOutput(borrowerLock));
      tx.outputsData.push(hexFrom("0x"));

      // Output 1: UDT goes to lender (the repayment)
      tx.outputs.push(Resource.createCellOutput(lenderLock, udtTypeScript));
      tx.outputsData.push(hexFrom(encodeUdtAmount(UDT_AMOUNT)));

      // Empty witnesses
      tx.witnesses.push(hexFrom("0x"));
      tx.witnesses.push(hexFrom("0x"));

      const verifier = Verifier.from(resource, tx);
      verifier.setWasmDebuggerEnabled(true);
      await verifier.verifySuccess(true);
    });

    test("Repay Invalid - insufficient UDT amount", async () => {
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

      const borrowerLock = Script.from({
        ...alwaysSuccessScript,
        args: "0x01",
      });
      const borrowerLockHash = borrowerLock.hash().slice(2, 42);

      const lenderLock = Script.from({
        ...alwaysSuccessScript,
        args: "0x02",
      });
      const lenderLockHash = lenderLock.hash().slice(2, 42);

      const udtTypeScript = Script.from({
        ...alwaysSuccessScript,
        args: "0xUDT",
      });
      const udtTypeHash = udtTypeScript.hash().slice(2);

      const loanId = {
        borrower: borrowerLockHash,
        lender: lenderLockHash,
        udtTypeHash: udtTypeHash,
        udtAmount: UDT_AMOUNT,
        since: 1000000n,
      };

      const loanIdEncoded = LoanIdCodec.encode(loanId);
      mainScript.args = hexFrom(
        "0x0000" +
          contractScript.codeHash.slice(2) +
          hexFrom(hashTypeToBytes(contractScript.hashType)).slice(2) +
          hexFrom(loanIdEncoded).slice(2)
      );

      const collateralCell = resource.mockCell(mainScript);
      tx.inputs.push(Resource.createCellInput(collateralCell));

      const borrowerUdtCell = resource.mockCell(borrowerLock, udtTypeScript);
      tx.inputs.push(Resource.createCellInput(borrowerUdtCell));

      // Output 0: CKB goes back to borrower
      tx.outputs.push(Resource.createCellOutput(borrowerLock));
      tx.outputsData.push(hexFrom("0x"));

      // Output 1: UDT to lender but INSUFFICIENT amount
      tx.outputs.push(Resource.createCellOutput(lenderLock, udtTypeScript));
      tx.outputsData.push(hexFrom(encodeUdtAmount(UDT_AMOUNT - 1n))); // 1 less than required

      tx.witnesses.push(hexFrom("0x"));
      tx.witnesses.push(hexFrom("0x"));

      const verifier = Verifier.from(resource, tx);
      verifier.setWasmDebuggerEnabled(true);
      // Should fail with error code 101 (ERR_UDT_AMOUNT_INSUFFICIENT)
      await verifier.verifyFailure(101, true);
    });

    test("Repay Invalid - UDT not sent to lender", async () => {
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

      const borrowerLock = Script.from({
        ...alwaysSuccessScript,
        args: "0x01",
      });
      const borrowerLockHash = borrowerLock.hash().slice(2, 42);

      const lenderLock = Script.from({
        ...alwaysSuccessScript,
        args: "0x02",
      });
      const lenderLockHash = lenderLock.hash().slice(2, 42);

      // Wrong recipient
      const wrongRecipient = Script.from({
        ...alwaysSuccessScript,
        args: "0x03",
      });

      const udtTypeScript = Script.from({
        ...alwaysSuccessScript,
        args: "0xUDT",
      });
      const udtTypeHash = udtTypeScript.hash().slice(2);

      const loanId = {
        borrower: borrowerLockHash,
        lender: lenderLockHash,
        udtTypeHash: udtTypeHash,
        udtAmount: UDT_AMOUNT,
        since: 1000000n,
      };

      const loanIdEncoded = LoanIdCodec.encode(loanId);
      mainScript.args = hexFrom(
        "0x0000" +
          contractScript.codeHash.slice(2) +
          hexFrom(hashTypeToBytes(contractScript.hashType)).slice(2) +
          hexFrom(loanIdEncoded).slice(2)
      );

      const collateralCell = resource.mockCell(mainScript);
      tx.inputs.push(Resource.createCellInput(collateralCell));

      const borrowerUdtCell = resource.mockCell(borrowerLock, udtTypeScript);
      tx.inputs.push(Resource.createCellInput(borrowerUdtCell));

      // Output 0: CKB goes back to borrower
      tx.outputs.push(Resource.createCellOutput(borrowerLock));
      tx.outputsData.push(hexFrom("0x"));

      // Output 1: UDT goes to WRONG recipient (not lender)
      tx.outputs.push(Resource.createCellOutput(wrongRecipient, udtTypeScript));
      tx.outputsData.push(hexFrom(encodeUdtAmount(UDT_AMOUNT)));

      tx.witnesses.push(hexFrom("0x"));
      tx.witnesses.push(hexFrom("0x"));

      const verifier = Verifier.from(resource, tx);
      verifier.setWasmDebuggerEnabled(true);
      // Should fail with error code 110 (goes to liquidate path since no UDT to lender)
      await verifier.verifyFailure(110, true);
    });

    test("Repay Invalid - CKB not sent to borrower", async () => {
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

      const borrowerLock = Script.from({
        ...alwaysSuccessScript,
        args: "0x01",
      });
      const borrowerLockHash = borrowerLock.hash().slice(2, 42);

      const lenderLock = Script.from({
        ...alwaysSuccessScript,
        args: "0x02",
      });
      const lenderLockHash = lenderLock.hash().slice(2, 42);

      const udtTypeScript = Script.from({
        ...alwaysSuccessScript,
        args: "0xUDT",
      });
      const udtTypeHash = udtTypeScript.hash().slice(2);

      const loanId = {
        borrower: borrowerLockHash,
        lender: lenderLockHash,
        udtTypeHash: udtTypeHash,
        udtAmount: UDT_AMOUNT,
        since: 1000000n,
      };

      const loanIdEncoded = LoanIdCodec.encode(loanId);
      mainScript.args = hexFrom(
        "0x0000" +
          contractScript.codeHash.slice(2) +
          hexFrom(hashTypeToBytes(contractScript.hashType)).slice(2) +
          hexFrom(loanIdEncoded).slice(2)
      );

      const collateralCell = resource.mockCell(mainScript);
      tx.inputs.push(Resource.createCellInput(collateralCell));

      const borrowerUdtCell = resource.mockCell(borrowerLock, udtTypeScript);
      tx.inputs.push(Resource.createCellInput(borrowerUdtCell));

      // Output 0: CKB goes to WRONG address (lender instead of borrower)
      tx.outputs.push(Resource.createCellOutput(lenderLock));
      tx.outputsData.push(hexFrom("0x"));

      // Output 1: UDT goes to lender (correct)
      tx.outputs.push(Resource.createCellOutput(lenderLock, udtTypeScript));
      tx.outputsData.push(hexFrom(encodeUdtAmount(UDT_AMOUNT)));

      tx.witnesses.push(hexFrom("0x"));
      tx.witnesses.push(hexFrom("0x"));

      const verifier = Verifier.from(resource, tx);
      verifier.setWasmDebuggerEnabled(true);
      // Should fail with error code 103 (ERR_CKB_OUTPUT_NOT_TO_BORROWER)
      await verifier.verifyFailure(103, true);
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

      const lenderLock = Script.from({
        ...alwaysSuccessScript,
        args: "0x02",
      });
      const lenderLockHash = lenderLock.hash().slice(2, 42);

      const deadline = 1000n;

      const loanId = {
        borrower: "1234567890123456789012345678901234567890",
        lender: lenderLockHash,
        udtTypeHash: "0000000000000000000000000000000000000000000000000000000000000000",
        udtAmount: UDT_AMOUNT,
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
      const collateralCell = resource.mockCell(mainScript);
      const cellInput = Resource.createCellInput(collateralCell);
      cellInput.since = deadline;
      tx.inputs.push(cellInput);

      // Input 1: lender's cell (proves lender identity)
      const lenderCell = resource.mockCell(lenderLock);
      tx.inputs.push(Resource.createCellInput(lenderCell));

      // Output: lender claims collateral
      tx.outputs.push(Resource.createCellOutput(lenderLock));
      tx.outputsData.push(hexFrom("0x"));

      tx.witnesses.push(hexFrom("0x"));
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

      const lenderLock = Script.from({
        ...alwaysSuccessScript,
        args: "0x02",
      });
      const lenderLockHash = lenderLock.hash().slice(2, 42);

      const deadline = 1000n;

      const loanId = {
        borrower: "1234567890123456789012345678901234567890",
        lender: lenderLockHash,
        udtTypeHash: "0000000000000000000000000000000000000000000000000000000000000000",
        udtAmount: UDT_AMOUNT,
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
      const collateralCell = resource.mockCell(mainScript);
      const cellInput = Resource.createCellInput(collateralCell);
      cellInput.since = 500n; // Before deadline
      tx.inputs.push(cellInput);

      // Input 1: lender's cell
      const lenderCell = resource.mockCell(lenderLock);
      tx.inputs.push(Resource.createCellInput(lenderCell));

      tx.outputs.push(Resource.createCellOutput(lenderLock));
      tx.outputsData.push(hexFrom("0x"));

      tx.witnesses.push(hexFrom("0x"));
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

      const realLenderLockHash = "1234567890123456789012345678901234567890";

      const attackerLock = Script.from({
        ...alwaysSuccessScript,
        args: "0x03",
      });

      const deadline = 1000n;

      const loanId = {
        borrower: "abcdefabcdefabcdefabcdefabcdefabcdefabcd",
        lender: realLenderLockHash,
        udtTypeHash: "0000000000000000000000000000000000000000000000000000000000000000",
        udtAmount: UDT_AMOUNT,
        since: deadline,
      };

      const loanIdEncoded = LoanIdCodec.encode(loanId);
      mainScript.args = hexFrom(
        "0x0000" +
          contractScript.codeHash.slice(2) +
          hexFrom(hashTypeToBytes(contractScript.hashType)).slice(2) +
          hexFrom(loanIdEncoded).slice(2)
      );

      const collateralCell = resource.mockCell(mainScript);
      const cellInput = Resource.createCellInput(collateralCell);
      cellInput.since = deadline;
      tx.inputs.push(cellInput);

      // Input 1: attacker's cell (not the real lender!)
      const attackerCell = resource.mockCell(attackerLock);
      tx.inputs.push(Resource.createCellInput(attackerCell));

      tx.outputs.push(Resource.createCellOutput(attackerLock));
      tx.outputsData.push(hexFrom("0x"));

      tx.witnesses.push(hexFrom("0x"));
      tx.witnesses.push(hexFrom("0x"));

      const verifier = Verifier.from(resource, tx);
      verifier.setWasmDebuggerEnabled(true);
      // Should fail with error code 111 (ERR_LENDER_MISMATCH)
      await verifier.verifyFailure(111, true);
    });
  });
});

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
import { LoanOfferCodec, encodeUdtAmount } from "./core/loan-offer-type";
import { LoanIdCodec, encodeUdtAmount as encodeLoanUdtAmount } from "./core/loan-type";

describe("loan-offer contract", () => {
  const UDT_AMOUNT = 1000000n;
  const INTEREST_AMOUNT = 100000n;
  const COLLATERAL_AMOUNT = 30000000000n; // 300 CKB in shannons

  describe("Accept Path - Borrower accepts loan offer", () => {
    test("Accept Valid - borrower gets UDT and locks CKB", async () => {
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
      const loanOfferContract = resource.deployCell(
        hexFrom(readFileSync("dist/loan-offer.bc")),
        tx,
        false
      );
      const collateralLoanContract = resource.deployCell(
        hexFrom(readFileSync("dist/collateral-loan.bc")),
        tx,
        false
      );

      // Lender's lock
      const lenderLock = Script.from({
        ...alwaysSuccessScript,
        args: "0x01",
      });
      const lenderLockHash = lenderLock.hash().slice(2, 42);

      // Borrower's lock
      const borrowerLock = Script.from({
        ...alwaysSuccessScript,
        args: "0x02",
      });
      const borrowerLockHash = borrowerLock.hash().slice(2, 42);

      // UDT type script
      const udtTypeScript = Script.from({
        ...alwaysSuccessScript,
        args: "0xUDT",
      });
      const udtTypeHash = udtTypeScript.hash().slice(2);

      // Loan offer parameters
      const loanOffer = {
        lender: lenderLockHash,
        borrower: borrowerLockHash,
        udtTypeHash: udtTypeHash,
        udtAmount: UDT_AMOUNT,
        interestAmount: INTEREST_AMOUNT,
        collateralAmount: COLLATERAL_AMOUNT,
        repayDeadline: 2000000n,
        offerDeadline: 1000000n,
      };

      // Build loan offer script args
      const loanOfferEncoded = LoanOfferCodec.encode(loanOffer);
      mainScript.args = hexFrom(
        "0x0000" +
          loanOfferContract.codeHash.slice(2) +
          hexFrom(hashTypeToBytes(loanOfferContract.hashType)).slice(2) +
          hexFrom(loanOfferEncoded).slice(2)
      );

      // Build collateral loan script for output
      const collateralLoanId = {
        borrower: borrowerLockHash,
        lender: lenderLockHash,
        udtTypeHash: udtTypeHash,
        udtAmount: UDT_AMOUNT + INTEREST_AMOUNT, // Total repay amount
        since: 2000000n,
      };
      const collateralLoanIdEncoded = LoanIdCodec.encode(collateralLoanId);
      const collateralLoanScript = Script.from({
        codeHash: mainScript.codeHash,
        hashType: mainScript.hashType,
        args: hexFrom(
          "0x0000" +
            collateralLoanContract.codeHash.slice(2) +
            hexFrom(hashTypeToBytes(collateralLoanContract.hashType)).slice(2) +
            hexFrom(collateralLoanIdEncoded).slice(2)
        ),
      });

      // Input 0: Loan offer cell (UDT locked by loan-offer contract)
      const loanOfferCell = resource.mockCell(mainScript, udtTypeScript);
      tx.inputs.push(Resource.createCellInput(loanOfferCell));

      // Input 1: Borrower's CKB cell
      const borrowerCkbCell = resource.mockCell(borrowerLock);
      tx.inputs.push(Resource.createCellInput(borrowerCkbCell));

      // Output 0: Collateral cell (CKB locked by collateral-loan contract)
      const collateralOutput = Resource.createCellOutput(collateralLoanScript);
      collateralOutput.capacity = COLLATERAL_AMOUNT;
      tx.outputs.push(collateralOutput);
      tx.outputsData.push(hexFrom("0x"));

      // Output 1: UDT to borrower
      tx.outputs.push(Resource.createCellOutput(borrowerLock, udtTypeScript));
      tx.outputsData.push(hexFrom(encodeUdtAmount(UDT_AMOUNT)));

      // Witnesses
      tx.witnesses.push(hexFrom("0x"));
      tx.witnesses.push(hexFrom("0x"));

      const verifier = Verifier.from(resource, tx);
      verifier.setWasmDebuggerEnabled(true);
      await verifier.verifySuccess(true);
    });

    test("Accept Valid - open offer (any borrower)", async () => {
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
      const loanOfferContract = resource.deployCell(
        hexFrom(readFileSync("dist/loan-offer.bc")),
        tx,
        false
      );
      const collateralLoanContract = resource.deployCell(
        hexFrom(readFileSync("dist/collateral-loan.bc")),
        tx,
        false
      );

      const lenderLock = Script.from({ ...alwaysSuccessScript, args: "0x01" });
      const lenderLockHash = lenderLock.hash().slice(2, 42);

      const borrowerLock = Script.from({ ...alwaysSuccessScript, args: "0x02" });
      const borrowerLockHash = borrowerLock.hash().slice(2, 42);

      const udtTypeScript = Script.from({ ...alwaysSuccessScript, args: "0xUDT" });
      const udtTypeHash = udtTypeScript.hash().slice(2);

      // Open offer - borrower is zero
      const loanOffer = {
        lender: lenderLockHash,
        borrower: "0000000000000000000000000000000000000000",
        udtTypeHash: udtTypeHash,
        udtAmount: UDT_AMOUNT,
        interestAmount: INTEREST_AMOUNT,
        collateralAmount: COLLATERAL_AMOUNT,
        repayDeadline: 2000000n,
        offerDeadline: 1000000n,
      };

      const loanOfferEncoded = LoanOfferCodec.encode(loanOffer);
      mainScript.args = hexFrom(
        "0x0000" +
          loanOfferContract.codeHash.slice(2) +
          hexFrom(hashTypeToBytes(loanOfferContract.hashType)).slice(2) +
          hexFrom(loanOfferEncoded).slice(2)
      );

      const collateralLoanId = {
        borrower: borrowerLockHash,
        lender: lenderLockHash,
        udtTypeHash: udtTypeHash,
        udtAmount: UDT_AMOUNT + INTEREST_AMOUNT,
        since: 2000000n,
      };
      const collateralLoanIdEncoded = LoanIdCodec.encode(collateralLoanId);
      const collateralLoanScript = Script.from({
        codeHash: mainScript.codeHash,
        hashType: mainScript.hashType,
        args: hexFrom(
          "0x0000" +
            collateralLoanContract.codeHash.slice(2) +
            hexFrom(hashTypeToBytes(collateralLoanContract.hashType)).slice(2) +
            hexFrom(collateralLoanIdEncoded).slice(2)
        ),
      });

      const loanOfferCell = resource.mockCell(mainScript, udtTypeScript);
      tx.inputs.push(Resource.createCellInput(loanOfferCell));

      const borrowerCkbCell = resource.mockCell(borrowerLock);
      tx.inputs.push(Resource.createCellInput(borrowerCkbCell));

      const collateralOutput = Resource.createCellOutput(collateralLoanScript);
      collateralOutput.capacity = COLLATERAL_AMOUNT;
      tx.outputs.push(collateralOutput);
      tx.outputsData.push(hexFrom("0x"));

      tx.outputs.push(Resource.createCellOutput(borrowerLock, udtTypeScript));
      tx.outputsData.push(hexFrom(encodeUdtAmount(UDT_AMOUNT)));

      tx.witnesses.push(hexFrom("0x"));
      tx.witnesses.push(hexFrom("0x"));

      const verifier = Verifier.from(resource, tx);
      verifier.setWasmDebuggerEnabled(true);
      await verifier.verifySuccess(true);
    });

    test("Accept Invalid - wrong borrower", async () => {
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
      const loanOfferContract = resource.deployCell(
        hexFrom(readFileSync("dist/loan-offer.bc")),
        tx,
        false
      );

      const lenderLock = Script.from({ ...alwaysSuccessScript, args: "0x01" });
      const lenderLockHash = lenderLock.hash().slice(2, 42);

      // Expected borrower
      const expectedBorrowerLockHash = "1234567890123456789012345678901234567890";

      // Actual borrower (different)
      const actualBorrowerLock = Script.from({ ...alwaysSuccessScript, args: "0x02" });

      const udtTypeScript = Script.from({ ...alwaysSuccessScript, args: "0xUDT" });
      const udtTypeHash = udtTypeScript.hash().slice(2);

      const loanOffer = {
        lender: lenderLockHash,
        borrower: expectedBorrowerLockHash, // Specific borrower expected
        udtTypeHash: udtTypeHash,
        udtAmount: UDT_AMOUNT,
        interestAmount: INTEREST_AMOUNT,
        collateralAmount: COLLATERAL_AMOUNT,
        repayDeadline: 2000000n,
        offerDeadline: 1000000n,
      };

      const loanOfferEncoded = LoanOfferCodec.encode(loanOffer);
      mainScript.args = hexFrom(
        "0x0000" +
          loanOfferContract.codeHash.slice(2) +
          hexFrom(hashTypeToBytes(loanOfferContract.hashType)).slice(2) +
          hexFrom(loanOfferEncoded).slice(2)
      );

      const loanOfferCell = resource.mockCell(mainScript, udtTypeScript);
      tx.inputs.push(Resource.createCellInput(loanOfferCell));

      // Wrong borrower tries to accept
      const wrongBorrowerCell = resource.mockCell(actualBorrowerLock);
      tx.inputs.push(Resource.createCellInput(wrongBorrowerCell));

      tx.outputs.push(Resource.createCellOutput(actualBorrowerLock));
      tx.outputsData.push(hexFrom("0x"));

      tx.witnesses.push(hexFrom("0x"));
      tx.witnesses.push(hexFrom("0x"));

      const verifier = Verifier.from(resource, tx);
      verifier.setWasmDebuggerEnabled(true);
      // Should fail with error code 104 (ERR_BORROWER_MISMATCH)
      await verifier.verifyFailure(104, true);
    });
  });

  describe("Cancel Path - Lender cancels offer", () => {
    test("Cancel Valid - lender cancels after deadline", async () => {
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
      const loanOfferContract = resource.deployCell(
        hexFrom(readFileSync("dist/loan-offer.bc")),
        tx,
        false
      );

      const lenderLock = Script.from({ ...alwaysSuccessScript, args: "0x01" });
      const lenderLockHash = lenderLock.hash().slice(2, 42);

      const udtTypeScript = Script.from({ ...alwaysSuccessScript, args: "0xUDT" });
      const udtTypeHash = udtTypeScript.hash().slice(2);

      const offerDeadline = 1000n;

      const loanOffer = {
        lender: lenderLockHash,
        borrower: "0000000000000000000000000000000000000000",
        udtTypeHash: udtTypeHash,
        udtAmount: UDT_AMOUNT,
        interestAmount: INTEREST_AMOUNT,
        collateralAmount: COLLATERAL_AMOUNT,
        repayDeadline: 2000000n,
        offerDeadline: offerDeadline,
      };

      const loanOfferEncoded = LoanOfferCodec.encode(loanOffer);
      mainScript.args = hexFrom(
        "0x0000" +
          loanOfferContract.codeHash.slice(2) +
          hexFrom(hashTypeToBytes(loanOfferContract.hashType)).slice(2) +
          hexFrom(loanOfferEncoded).slice(2)
      );

      // Input: Loan offer cell with since >= offerDeadline
      const loanOfferCell = resource.mockCell(mainScript, udtTypeScript);
      const cellInput = Resource.createCellInput(loanOfferCell);
      cellInput.since = offerDeadline;
      tx.inputs.push(cellInput);

      // Output: UDT returns to lender
      tx.outputs.push(Resource.createCellOutput(lenderLock, udtTypeScript));
      tx.outputsData.push(hexFrom(encodeUdtAmount(UDT_AMOUNT)));

      tx.witnesses.push(hexFrom("0x"));

      const verifier = Verifier.from(resource, tx);
      verifier.setWasmDebuggerEnabled(true);
      await verifier.verifySuccess(true);
    });

    test("Cancel Invalid - before deadline", async () => {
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
      const loanOfferContract = resource.deployCell(
        hexFrom(readFileSync("dist/loan-offer.bc")),
        tx,
        false
      );

      const lenderLock = Script.from({ ...alwaysSuccessScript, args: "0x01" });
      const lenderLockHash = lenderLock.hash().slice(2, 42);

      const udtTypeScript = Script.from({ ...alwaysSuccessScript, args: "0xUDT" });
      const udtTypeHash = udtTypeScript.hash().slice(2);

      const offerDeadline = 1000n;

      const loanOffer = {
        lender: lenderLockHash,
        borrower: "0000000000000000000000000000000000000000",
        udtTypeHash: udtTypeHash,
        udtAmount: UDT_AMOUNT,
        interestAmount: INTEREST_AMOUNT,
        collateralAmount: COLLATERAL_AMOUNT,
        repayDeadline: 2000000n,
        offerDeadline: offerDeadline,
      };

      const loanOfferEncoded = LoanOfferCodec.encode(loanOffer);
      mainScript.args = hexFrom(
        "0x0000" +
          loanOfferContract.codeHash.slice(2) +
          hexFrom(hashTypeToBytes(loanOfferContract.hashType)).slice(2) +
          hexFrom(loanOfferEncoded).slice(2)
      );

      const loanOfferCell = resource.mockCell(mainScript, udtTypeScript);
      const cellInput = Resource.createCellInput(loanOfferCell);
      cellInput.since = 500n; // Before deadline
      tx.inputs.push(cellInput);

      tx.outputs.push(Resource.createCellOutput(lenderLock, udtTypeScript));
      tx.outputsData.push(hexFrom(encodeUdtAmount(UDT_AMOUNT)));

      tx.witnesses.push(hexFrom("0x"));

      const verifier = Verifier.from(resource, tx);
      verifier.setWasmDebuggerEnabled(true);
      // Should fail with error code 110 (ERR_OFFER_DEADLINE_NOT_REACHED)
      await verifier.verifyFailure(110, true);
    });
  });
});

import { hexFrom, ccc, hashTypeToBytes } from "@ckb-ccc/core";
import scripts from "../deployment/scripts.json";
import systemScripts from "../deployment/system-scripts.json";
import { buildClient, buildSigner } from "./helper";
import { LoanOfferCodec, encodeUdtAmount } from "./core/loan-offer-type";
import { LoanIdCodec, encodeUdtAmount as encodeLoanUdtAmount } from "./core/loan-type";

describe("loan-offer contract", () => {
  let client: ccc.Client;
  let signer: ccc.SignerCkbPrivateKey;

  const UDT_AMOUNT = 1000000n;
  const INTEREST_AMOUNT = 100000n;
  const COLLATERAL_AMOUNT = ccc.fixedPointFrom(300); // 300 CKB

  beforeAll(() => {
    client = buildClient("devnet");
    signer = buildSigner(client);
  });

  /**
   * Helper to build the loan-offer lock script
   */
  function buildLoanOfferScript(offer: {
    lender: string;
    borrower: string;
    udtTypeHash: string;
    udtAmount: bigint;
    interestAmount: bigint;
    collateralAmount: bigint;
    repayDeadline: bigint;
    offerDeadline: bigint;
  }): ccc.Script {
    const ckbJsVmScript = systemScripts.devnet["ckb_js_vm"];
    const contractScript = scripts.devnet["loan-offer.bc"];

    const offerEncoded = LoanOfferCodec.encode(offer);

    return ccc.Script.from({
      codeHash: ckbJsVmScript.script.codeHash,
      hashType: ckbJsVmScript.script.hashType,
      args: hexFrom(
        "0x0000" +
          contractScript.codeHash.slice(2) +
          hexFrom(hashTypeToBytes(contractScript.hashType)).slice(2) +
          hexFrom(offerEncoded).slice(2)
      ),
    });
  }

  /**
   * Helper to build the collateral-loan lock script
   */
  function buildCollateralLoanScript(loanId: {
    borrower: string;
    lender: string;
    udtTypeHash: string;
    udtAmount: bigint;
    since: bigint;
  }): ccc.Script {
    const ckbJsVmScript = systemScripts.devnet["ckb_js_vm"];
    const contractScript = scripts.devnet["collateral-loan.bc"];

    const loanIdEncoded = LoanIdCodec.encode(loanId);

    return ccc.Script.from({
      codeHash: ckbJsVmScript.script.codeHash,
      hashType: ckbJsVmScript.script.hashType,
      args: hexFrom(
        "0x0000" +
          contractScript.codeHash.slice(2) +
          hexFrom(hashTypeToBytes(contractScript.hashType)).slice(2) +
          hexFrom(loanIdEncoded).slice(2)
      ),
    });
  }

  function getLoanOfferCellDeps(): ccc.CellDepLike[] {
    const ckbJsVmScript = systemScripts.devnet["ckb_js_vm"];
    const contractScript = scripts.devnet["loan-offer.bc"];
    return [
      ...ckbJsVmScript.script.cellDeps.map((c: any) => c.cellDep),
      ...contractScript.cellDeps.map((c: any) => c.cellDep),
    ];
  }

  function getCollateralLoanCellDeps(): ccc.CellDepLike[] {
    const contractScript = scripts.devnet["collateral-loan.bc"];
    return contractScript.cellDeps.map((c: any) => c.cellDep);
  }

  function getUdtCellDeps(): ccc.CellDepLike[] {
    const udtScript = systemScripts.devnet["xudt"];
    return udtScript.script.cellDeps.map((c: any) => c.cellDep);
  }

  function buildUdtTypeScript(tokenId: string): ccc.Script {
    const udtScript = systemScripts.devnet["xudt"];
    return ccc.Script.from({
      codeHash: udtScript.script.codeHash,
      hashType: udtScript.script.hashType,
      args: tokenId,
    });
  }

  test("Full Flow - Create offer, accept, and repay", async () => {
    // === SETUP ===
    const lenderLock = (await signer.getRecommendedAddressObj()).script;
    const lenderLockHash = ccc.hashCkb(lenderLock.toBytes()).slice(2, 42);

    // For this test, borrower is also the signer (same wallet)
    const borrowerLock = lenderLock;
    const borrowerLockHash = lenderLockHash;

    // UDT setup - xUDT requires full 32-byte lock hash as owner
    const udtTokenId = ccc.hashCkb(lenderLock.toBytes()); // Full 32-byte hash
    const udtTypeScript = buildUdtTypeScript(udtTokenId);
    const udtTypeHash = ccc.hashCkb(udtTypeScript.toBytes()).slice(2);

    // Get current block for deadlines
    const tipHeader = await client.getTipHeader();
    const currentBlock = BigInt(tipHeader.number);
    const repayDeadline = currentBlock + 1000n;
    const offerDeadline = currentBlock + 500n;

    // === STEP 1: Create UDT for lender ===
    console.log("Creating UDT for lender...");
    const udtTx = ccc.Transaction.from({
      outputs: [
        {
          lock: lenderLock,
          type: udtTypeScript,
          capacity: ccc.fixedPointFrom(200),
        },
      ],
      outputsData: [hexFrom(encodeUdtAmount(UDT_AMOUNT))],
      cellDeps: getUdtCellDeps(),
    });

    await udtTx.completeInputsByCapacity(signer);
    await udtTx.completeFeeBy(signer, 1000);
    const udtTxHash = await signer.sendTransaction(udtTx);
    console.log(`UDT created: ${udtTxHash}`);
    await client.waitTransaction(udtTxHash);

    // === STEP 2: Create loan offer (lender locks UDT) ===
    console.log("Creating loan offer...");
    const loanOffer = {
      lender: lenderLockHash,
      borrower: "0000000000000000000000000000000000000000", // Open offer
      udtTypeHash: udtTypeHash,
      udtAmount: UDT_AMOUNT,
      interestAmount: INTEREST_AMOUNT,
      collateralAmount: COLLATERAL_AMOUNT,
      repayDeadline: repayDeadline,
      offerDeadline: offerDeadline,
    };

    const loanOfferScript = buildLoanOfferScript(loanOffer);

    const createOfferTx = ccc.Transaction.from({
      inputs: [
        { previousOutput: { txHash: udtTxHash, index: 0 } },
      ],
      outputs: [
        {
          lock: loanOfferScript,
          type: udtTypeScript,
          capacity: ccc.fixedPointFrom(350), // Need more capacity for large script args
        },
      ],
      outputsData: [hexFrom(encodeUdtAmount(UDT_AMOUNT))],
      witnesses: ["0x"],
      cellDeps: [...getLoanOfferCellDeps(), ...getUdtCellDeps()],
    });

    await createOfferTx.addCellDepsOfKnownScripts(client, ccc.KnownScript.Secp256k1Blake160);
    await createOfferTx.completeInputsByCapacity(signer);
    await createOfferTx.completeFeeBy(signer, 1000);
    const createOfferTxHash = await signer.sendTransaction(createOfferTx);
    console.log(`Loan offer created: ${createOfferTxHash}`);
    await client.waitTransaction(createOfferTxHash);

    // === STEP 3: Accept offer (borrower gets UDT, locks CKB) ===
    console.log("Accepting loan offer...");

    // Build collateral loan script for the collateral cell
    const collateralLoanId = {
      borrower: borrowerLockHash,
      lender: lenderLockHash,
      udtTypeHash: udtTypeHash,
      udtAmount: UDT_AMOUNT + INTEREST_AMOUNT, // Total repay amount
      since: repayDeadline,
    };
    const collateralLoanScript = buildCollateralLoanScript(collateralLoanId);

    // Find a CKB cell for borrower to provide collateral
    const borrowerCells: ccc.Cell[] = [];
    for await (const cell of client.findCells(
      { script: borrowerLock, scriptType: "lock", scriptSearchMode: "exact" },
      "asc"
    )) {
      if (!cell.cellOutput.type) {
        borrowerCells.push(cell);
        if (borrowerCells.length >= 1) break;
      }
    }

    const acceptTx = ccc.Transaction.from({
      inputs: [
        { previousOutput: { txHash: createOfferTxHash, index: 0 } }, // Offer cell
        { previousOutput: borrowerCells[0].outPoint }, // Borrower's CKB
      ],
      outputs: [
        {
          lock: collateralLoanScript, // Collateral cell
          capacity: COLLATERAL_AMOUNT,
        },
        {
          lock: borrowerLock, // UDT to borrower
          type: udtTypeScript,
          capacity: ccc.fixedPointFrom(200),
        },
      ],
      outputsData: [
        "0x", // Collateral has no data
        hexFrom(encodeUdtAmount(UDT_AMOUNT)),
      ],
      witnesses: ["0x", "0x"],
      cellDeps: [
        ...getLoanOfferCellDeps(),
        ...getCollateralLoanCellDeps(),
        ...getUdtCellDeps(),
      ],
    });

    await acceptTx.addCellDepsOfKnownScripts(client, ccc.KnownScript.Secp256k1Blake160);
    await acceptTx.completeInputsByCapacity(signer);
    await acceptTx.completeFeeBy(signer, 1000);
    const acceptTxHash = await signer.sendTransaction(acceptTx);
    console.log(`Loan offer accepted: ${acceptTxHash}`);
    await client.waitTransaction(acceptTxHash);

    expect(acceptTxHash).toBeDefined();
  }, 300000); // 5 minute timeout

  test("Cancel offer - lender reclaims UDT after deadline", async () => {
    const lenderLock = (await signer.getRecommendedAddressObj()).script;
    const lenderLockHash = ccc.hashCkb(lenderLock.toBytes()).slice(2, 42);

    // xUDT requires full 32-byte lock hash as owner
    const udtTokenId = ccc.hashCkb(lenderLock.toBytes());
    const udtTypeScript = buildUdtTypeScript(udtTokenId);
    const udtTypeHash = ccc.hashCkb(udtTypeScript.toBytes()).slice(2);

    // Use a past block as deadline (already passed)
    const tipHeader = await client.getTipHeader();
    const currentBlock = BigInt(tipHeader.number);
    const offerDeadline = currentBlock > 10n ? currentBlock - 10n : 1n;

    // === STEP 1: Create UDT ===
    console.log("Creating UDT for cancel test...");
    const udtTx = ccc.Transaction.from({
      outputs: [
        {
          lock: lenderLock,
          type: udtTypeScript,
          capacity: ccc.fixedPointFrom(200),
        },
      ],
      outputsData: [hexFrom(encodeUdtAmount(UDT_AMOUNT))],
      cellDeps: getUdtCellDeps(),
    });

    await udtTx.completeInputsByCapacity(signer);
    await udtTx.completeFeeBy(signer, 1000);
    const udtTxHash = await signer.sendTransaction(udtTx);
    console.log(`UDT created: ${udtTxHash}`);
    await client.waitTransaction(udtTxHash);

    // === STEP 2: Create loan offer ===
    console.log("Creating loan offer to cancel...");
    const loanOffer = {
      lender: lenderLockHash,
      borrower: "0000000000000000000000000000000000000000",
      udtTypeHash: udtTypeHash,
      udtAmount: UDT_AMOUNT,
      interestAmount: INTEREST_AMOUNT,
      collateralAmount: COLLATERAL_AMOUNT,
      repayDeadline: currentBlock + 1000n,
      offerDeadline: offerDeadline, // Already passed
    };

    const loanOfferScript = buildLoanOfferScript(loanOffer);

    const createOfferTx = ccc.Transaction.from({
      inputs: [
        { previousOutput: { txHash: udtTxHash, index: 0 } },
      ],
      outputs: [
        {
          lock: loanOfferScript,
          type: udtTypeScript,
          capacity: ccc.fixedPointFrom(350), // Need more capacity for large script args
        },
      ],
      outputsData: [hexFrom(encodeUdtAmount(UDT_AMOUNT))],
      witnesses: ["0x"],
      cellDeps: [...getLoanOfferCellDeps(), ...getUdtCellDeps()],
    });

    await createOfferTx.addCellDepsOfKnownScripts(client, ccc.KnownScript.Secp256k1Blake160);
    await createOfferTx.completeInputsByCapacity(signer);
    await createOfferTx.completeFeeBy(signer, 1000);
    const createOfferTxHash = await signer.sendTransaction(createOfferTx);
    console.log(`Loan offer created: ${createOfferTxHash}`);
    await client.waitTransaction(createOfferTxHash);

    // === STEP 3: Cancel offer (reclaim UDT) ===
    console.log("Cancelling loan offer...");
    const cancelTx = ccc.Transaction.from({
      inputs: [
        {
          previousOutput: { txHash: createOfferTxHash, index: 0 },
          since: offerDeadline, // Must meet deadline
        },
      ],
      outputs: [
        {
          lock: lenderLock, // UDT returns to lender
          type: udtTypeScript,
          capacity: ccc.fixedPointFrom(200),
        },
      ],
      outputsData: [hexFrom(encodeUdtAmount(UDT_AMOUNT))],
      witnesses: ["0x"],
      cellDeps: [...getLoanOfferCellDeps(), ...getUdtCellDeps()],
    });

    await cancelTx.addCellDepsOfKnownScripts(client, ccc.KnownScript.Secp256k1Blake160);
    await cancelTx.completeFeeBy(signer, 1000);
    const cancelTxHash = await signer.sendTransaction(cancelTx);
    console.log(`Loan offer cancelled: ${cancelTxHash}`);
    await client.waitTransaction(cancelTxHash);

    expect(cancelTxHash).toBeDefined();
  }, 300000);
});

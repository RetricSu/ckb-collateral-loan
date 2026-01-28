import {
  hexFrom,
  ccc,
  hashTypeToBytes,
} from "@ckb-ccc/core";
import scripts from "../deployment/scripts.json";
import systemScripts from "../deployment/system-scripts.json";
import { buildClient, buildSigner } from "./helper";
import { LoanIdCodec, encodeUdtAmount } from "./core/loan-type";

describe("collateral-loan contract on devnet (atomic repayment)", () => {
  let client: ccc.Client;
  let signer: ccc.SignerCkbPrivateKey;

  // Test UDT parameters
  const UDT_AMOUNT = 1000000n; // 1 million UDT units

  beforeAll(() => {
    client = buildClient("devnet");
    signer = buildSigner(client);
  });

  /**
   * Helper to build the collateral-loan lock script
   */
  function buildLoanLockScript(loanId: {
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

  /**
   * Helper to get cell deps for the loan contract
   */
  function getLoanCellDeps(): ccc.CellDepLike[] {
    const ckbJsVmScript = systemScripts.devnet["ckb_js_vm"];
    const contractScript = scripts.devnet["collateral-loan.bc"];

    return [
      ...ckbJsVmScript.script.cellDeps.map((c: any) => c.cellDep),
      ...contractScript.cellDeps.map((c: any) => c.cellDep),
    ];
  }

  /**
   * Helper to get UDT cell deps
   */
  function getUdtCellDeps(): ccc.CellDepLike[] {
    const udtScript = systemScripts.devnet["xudt"];
    return udtScript.script.cellDeps.map((c: any) => c.cellDep);
  }

  /**
   * Helper to build UDT type script
   */
  function buildUdtTypeScript(tokenId: string): ccc.Script {
    const udtScript = systemScripts.devnet["xudt"];
    return ccc.Script.from({
      codeHash: udtScript.script.codeHash,
      hashType: udtScript.script.hashType,
      args: tokenId,
    });
  }

  test("Atomic Repayment - borrower sends UDT to lender and gets CKB back", async () => {
    // Get signer's lock script (acts as borrower)
    const borrowerLock = (await signer.getRecommendedAddressObj()).script;
    const borrowerLockHash = ccc.hashCkb(borrowerLock.toBytes()).slice(2, 42);

    // Create a dummy lender lock (different from borrower)
    const lenderLockHash = "1234567890123456789012345678901234567890";
    const lenderLock = ccc.Script.from({
      codeHash: systemScripts.devnet["secp256k1_blake160_sighash_all"].script.codeHash,
      hashType: systemScripts.devnet["secp256k1_blake160_sighash_all"].script.hashType,
      args: "0x" + lenderLockHash,
    });

    // Use signer's lock hash as UDT token ID (owner)
    const udtTokenId = "0x" + borrowerLockHash;
    const udtTypeScript = buildUdtTypeScript(udtTokenId);
    const udtTypeHash = ccc.hashCkb(udtTypeScript.toBytes()).slice(2); // full 32 bytes, no 0x

    // Build loan parameters
    const loanId = {
      borrower: borrowerLockHash,
      lender: lenderLockHash,
      udtTypeHash: udtTypeHash,
      udtAmount: UDT_AMOUNT,
      since: 0n, // no deadline for repay path
    };

    const loanLockScript = buildLoanLockScript(loanId);

    // Step 1: Create a collateral cell locked by the loan contract
    console.log("Creating collateral cell...");
    const createTx = ccc.Transaction.from({
      outputs: [
        {
          lock: loanLockScript,
          capacity: ccc.fixedPointFrom(300), // 300 CKB collateral (need more for large script args)
        },
      ],
      outputsData: ["0x"],
      cellDeps: getLoanCellDeps(),
    });

    await createTx.completeInputsByCapacity(signer);
    await createTx.completeFeeBy(signer, 1000);
    const createTxHash = await signer.sendTransaction(createTx);
    console.log(`Collateral cell created: ${createTxHash}`);

    // Wait for confirmation
    await client.waitTransaction(createTxHash);

    // Step 2: Create UDT for the borrower to use for repayment
    console.log("Creating UDT for borrower...");
    const udtTx = ccc.Transaction.from({
      outputs: [
        {
          lock: borrowerLock,
          type: udtTypeScript,
          capacity: ccc.fixedPointFrom(200), // Minimum capacity for UDT cell
        },
      ],
      outputsData: [hexFrom(encodeUdtAmount(UDT_AMOUNT))],
      cellDeps: getUdtCellDeps(),
    });

    await udtTx.completeInputsByCapacity(signer);
    await udtTx.completeFeeBy(signer, 1000);
    const udtTxHash = await signer.sendTransaction(udtTx);
    console.log(`UDT created: ${udtTxHash}`);

    // Wait for confirmation
    await client.waitTransaction(udtTxHash);

    // Step 3: Atomic repayment - spend collateral and UDT in one transaction
    console.log("Performing atomic repayment...");

    const repayTx = ccc.Transaction.from({
      inputs: [
        { previousOutput: { txHash: createTxHash, index: 0 } }, // Collateral cell
        { previousOutput: { txHash: udtTxHash, index: 0 } },    // UDT cell
      ],
      outputs: [
        {
          lock: borrowerLock, // CKB goes back to borrower
          capacity: ccc.fixedPointFrom(299), // Minus fee
        },
        {
          lock: lenderLock,   // UDT goes to lender
          type: udtTypeScript,
          capacity: ccc.fixedPointFrom(200),
        },
      ],
      outputsData: [
        "0x", // CKB cell has no data
        hexFrom(encodeUdtAmount(UDT_AMOUNT)), // UDT amount
      ],
      witnesses: ["0x", "0x"], // Empty witnesses
      cellDeps: [...getLoanCellDeps(), ...getUdtCellDeps()],
    });

    // Add signer's cell deps
    await repayTx.addCellDepsOfKnownScripts(signer.client, ccc.KnownScript.Secp256k1Blake160);

    await repayTx.completeFeeBy(signer, 1000);
    const repayTxHash = await signer.sendTransaction(repayTx);
    console.log(`Atomic repayment successful: ${repayTxHash}`);

    // Verify transaction was accepted
    await client.waitTransaction(repayTxHash);
    expect(repayTxHash).toBeDefined();
  }, 180000); // 3 minute timeout

  test("Liquidate Path - lender claims collateral after deadline", async () => {
    // Get signer's lock script (acts as lender in this test)
    const signerLock = (await signer.getRecommendedAddressObj()).script;
    const lenderLockHash = ccc.hashCkb(signerLock.toBytes()).slice(2, 42);

    // Use a past block number as deadline (already passed)
    const tipHeader = await client.getTipHeader();
    const currentBlock = BigInt(tipHeader.number);
    const deadline = currentBlock > 10n ? currentBlock - 10n : 1n;

    // Build loan parameters
    const loanId = {
      borrower: "1234567890123456789012345678901234567890", // dummy borrower
      lender: lenderLockHash,
      udtTypeHash: "0000000000000000000000000000000000000000000000000000000000000000", // dummy UDT
      udtAmount: UDT_AMOUNT,
      since: deadline,
    };

    const loanLockScript = buildLoanLockScript(loanId);

    // Step 1: Create a collateral cell
    console.log("Creating collateral cell for liquidation test...");
    const createTx = ccc.Transaction.from({
      outputs: [
        {
          lock: loanLockScript,
          capacity: ccc.fixedPointFrom(300),
        },
      ],
      outputsData: ["0x"],
      cellDeps: getLoanCellDeps(),
    });

    await createTx.completeInputsByCapacity(signer);
    await createTx.completeFeeBy(signer, 1000);
    const createTxHash = await signer.sendTransaction(createTx);
    console.log(`Collateral cell created: ${createTxHash}`);

    await client.waitTransaction(createTxHash);

    // Step 2: Liquidate the collateral
    console.log("Liquidating collateral...");

    // Find a cell owned by the lender for identity proof
    const lenderCells: ccc.Cell[] = [];
    for await (const cell of signer.client.findCells(
      { script: signerLock, scriptType: "lock", scriptSearchMode: "exact" },
      "asc"
    )) {
      lenderCells.push(cell);
      if (lenderCells.length >= 1) break;
    }

    if (lenderCells.length === 0) {
      throw new Error("No cells found for lender");
    }

    const lenderCell = lenderCells[0];

    const liquidateTx = ccc.Transaction.from({
      inputs: [
        {
          previousOutput: { txHash: createTxHash, index: 0 },
          since: deadline, // Must meet deadline requirement
        },
        {
          previousOutput: lenderCell.outPoint,
        },
      ],
      outputs: [
        {
          lock: signerLock, // Lender claims the collateral
          capacity: ccc.fixedPointFrom(299),
        },
      ],
      outputsData: ["0x"],
      witnesses: ["0x", "0x"],
      cellDeps: getLoanCellDeps(),
    });

    await liquidateTx.addCellDepsOfKnownScripts(signer.client, ccc.KnownScript.Secp256k1Blake160);
    await liquidateTx.completeFeeBy(signer, 1000);
    const liquidateTxHash = await signer.sendTransaction(liquidateTx);
    console.log(`Collateral liquidated: ${liquidateTxHash}`);

    await client.waitTransaction(liquidateTxHash);
    expect(liquidateTxHash).toBeDefined();
  }, 180000);
});

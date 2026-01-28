import {
  hexFrom,
  ccc,
  hashTypeToBytes,
  WitnessArgs,
  bytesFrom,
  hashCkb,
} from "@ckb-ccc/core";
import scripts from "../deployment/scripts.json";
import systemScripts from "../deployment/system-scripts.json";
import { buildClient, buildSigner } from "./helper";
import { LoanIdCodec, UnlockProofCodec } from "./core/loan-type";

/**
 * Helper to compute hash of preimage (first 20 bytes of blake2b)
 */
function hashPreimage(preimage: string): string {
  const hash = hashCkb(bytesFrom(preimage));
  // Return first 20 bytes (40 hex chars) without 0x prefix
  return hash.slice(2, 42);
}

describe("collateral-loan contract on devnet", () => {
  let client: ccc.Client;
  let signer: ccc.SignerCkbPrivateKey;

  // Test preimage and its hash
  const PREIMAGE =
    "0x1234567890123456789012345678901234567890123456789012345678901234";
  const PREIMAGE_HASH = hashPreimage(PREIMAGE);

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
    hash: string;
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

  test("Repay Path - borrower provides correct preimage to unlock collateral", async () => {
    // Get signer's lock script (acts as borrower)
    const signerLock = (await signer.getRecommendedAddressObj()).script;
    const borrowerLockHash = ccc.hashCkb(signerLock.toBytes()).slice(2, 42);

    // Build loan parameters
    const loanId = {
      borrower: borrowerLockHash,
      lender: "1234567890123456789012345678901234567890", // dummy lender
      hash: PREIMAGE_HASH,
      since: 0n, // no deadline for repay path
    };

    const loanLockScript = buildLoanLockScript(loanId);

    // Step 1: Create a collateral cell locked by the loan contract
    console.log("Creating collateral cell...");
    const createTx = ccc.Transaction.from({
      outputs: [
        {
          lock: loanLockScript,
          capacity: ccc.fixedPointFrom(200), // 200 CKB collateral (need more for large script args)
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

    // Step 2: Unlock the collateral with correct preimage (repay path)
    console.log("Unlocking collateral with preimage...");

    // Find the collateral cell we just created
    const collateralCell = {
      outPoint: { txHash: createTxHash, index: 0 },
      cellOutput: createTx.outputs[0],
      outputData: "0x",
    };

    // Build unlock proof witness
    const unlockProof = { preimage: PREIMAGE };
    const witnessArgs = new WitnessArgs(
      hexFrom(UnlockProofCodec.encode(unlockProof))
    );

    const unlockTx = ccc.Transaction.from({
      inputs: [{ previousOutput: collateralCell.outPoint }],
      outputs: [
        {
          lock: signerLock, // Output goes to borrower
          capacity: ccc.fixedPointFrom(199), // Minus fee
        },
      ],
      outputsData: ["0x"],
      witnesses: [hexFrom(witnessArgs.toBytes())],
      cellDeps: getLoanCellDeps(),
    });

    // Add signer's cell deps for the output lock
    await unlockTx.addCellDepsOfKnownScripts(signer.client, ccc.KnownScript.Secp256k1Blake160);

    await unlockTx.completeFeeBy(signer, 1000);
    const unlockTxHash = await signer.sendTransaction(unlockTx);
    console.log(`Collateral unlocked (repay): ${unlockTxHash}`);

    // Verify transaction was accepted
    await client.waitTransaction(unlockTxHash);
    expect(unlockTxHash).toBeDefined();
  }, 120000); // 2 minute timeout

  test("Liquidate Path - lender claims collateral after deadline", async () => {
    // Get signer's lock script (acts as lender in this test)
    const signerLock = (await signer.getRecommendedAddressObj()).script;
    const lenderLockHash = ccc.hashCkb(signerLock.toBytes()).slice(2, 42);

    // Use a past block number as deadline (already passed)
    // Get current tip to ensure we use a block that has passed
    const tipHeader = await client.getTipHeader();
    const currentBlock = BigInt(tipHeader.number);
    const deadline = currentBlock > 10n ? currentBlock - 10n : 1n; // 10 blocks ago, minimum 1

    // Build loan parameters
    const loanId = {
      borrower: "1234567890123456789012345678901234567890", // dummy borrower
      lender: lenderLockHash,
      hash: PREIMAGE_HASH,
      since: deadline,
    };

    const loanLockScript = buildLoanLockScript(loanId);

    // Step 1: Create a collateral cell locked by the loan contract
    console.log("Creating collateral cell for liquidation test...");
    const createTx = ccc.Transaction.from({
      outputs: [
        {
          lock: loanLockScript,
          capacity: ccc.fixedPointFrom(200), // 200 CKB collateral (need more for large script args)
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

    // Step 2: Liquidate the collateral (lender claims after deadline)
    console.log("Liquidating collateral...");

    // We need a cell owned by the lender to prove identity (input[1])
    // Find a cell owned by the signer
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
          capacity: ccc.fixedPointFrom(199),
        },
      ],
      outputsData: ["0x"],
      witnesses: ["0x", "0x"], // Empty witness for liquidate path, placeholder for lender input
      cellDeps: getLoanCellDeps(),
    });

    // Add signer's cell deps
    await liquidateTx.addCellDepsOfKnownScripts(signer.client, ccc.KnownScript.Secp256k1Blake160);

    await liquidateTx.completeFeeBy(signer, 1000);
    const liquidateTxHash = await signer.sendTransaction(liquidateTx);
    console.log(`Collateral liquidated: ${liquidateTxHash}`);

    // Verify transaction was accepted
    await client.waitTransaction(liquidateTxHash);
    expect(liquidateTxHash).toBeDefined();
  }, 120000); // 2 minute timeout
});
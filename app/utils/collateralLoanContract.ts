/**
 * Collateral Loan Contract interaction class
 * Handles creating, repaying, and liquidating collateral loans
 */

import { NetworkType } from "./env";
import scripts from "../deployment/scripts.json";
import systemScripts from "../deployment/system-scripts.json";
import {
  ccc,
  HashType,
  hashTypeToBytes,
  Hex,
  hexFrom,
  WitnessArgs,
} from "@ckb-ccc/connector-react";
import { buildClient } from "./ckbClient";
import {
  LoanIdCodec,
  LoanIdLike,
  UnlockProofCodec,
  hashPreimage,
} from "./loanTypes";

export class CollateralLoanContract {
  contractScript: (typeof scripts.devnet)["collateral-loan.bc"];
  ckbJsVmScript: Omit<(typeof systemScripts.devnet)["ckb_js_vm"], "file">;

  client: ccc.Client;
  network: NetworkType;

  constructor(network: NetworkType) {
    this.network = network;

    this.ckbJsVmScript =
      this.network === "devnet"
        ? systemScripts.devnet["ckb_js_vm"]
        : systemScripts.testnet["ckb_js_vm"];
    this.contractScript =
      network === "devnet"
        ? scripts.devnet["collateral-loan.bc"]
        : scripts.testnet["collateral-loan.bc"];
    this.client = buildClient(network);
  }

  /**
   * Build script args with ckb-js-vm header and loan parameters
   */
  buildScriptArgs(loanId: LoanIdLike): Hex {
    const loanIdEncoded = LoanIdCodec.encode(loanId);
    return hexFrom(
      "0x0000" +
        this.contractScript.codeHash.slice(2) +
        hexFrom(hashTypeToBytes(this.contractScript.hashType)).slice(2) +
        hexFrom(loanIdEncoded).slice(2)
    );
  }

  /**
   * Build the loan lock script
   */
  buildLoanScript(loanId: LoanIdLike): ccc.Script {
    return ccc.Script.from({
      codeHash: this.ckbJsVmScript.script.codeHash as Hex,
      hashType: this.ckbJsVmScript.script.hashType as HashType,
      args: this.buildScriptArgs(loanId),
    });
  }

  /**
   * Get cell deps for the loan contract
   */
  getCellDeps(): ccc.CellDepLike[] {
    return [
      ...this.ckbJsVmScript.script.cellDeps.map((c: any) => c.cellDep),
      ...this.contractScript.cellDeps.map((c: any) => c.cellDep),
    ];
  }

  /**
   * Create a new collateral loan
   * @param signer - The signer (borrower)
   * @param lenderLockHash - First 20 bytes of lender's lock hash
   * @param preimage - The secret preimage (32 bytes hex)
   * @param deadline - Block number deadline (since value)
   * @param collateralAmount - Amount of CKB to lock as collateral
   */
  async createLoan(
    signer: ccc.Signer,
    lenderLockHash: string,
    preimage: string,
    deadline: bigint,
    collateralAmount: bigint
  ): Promise<string> {
    // Get borrower's lock hash
    const borrowerLock = (await signer.getRecommendedAddressObj()).script;
    const borrowerLockHash = ccc.hashCkb(borrowerLock.toBytes()).slice(2, 42);

    // Hash the preimage
    const preimageHash = hashPreimage(preimage);

    // Build loan parameters
    const loanId: LoanIdLike = {
      borrower: borrowerLockHash,
      lender: lenderLockHash,
      hash: preimageHash,
      since: deadline,
    };

    const loanLockScript = this.buildLoanScript(loanId);

    // Create transaction
    const tx = ccc.Transaction.from({
      outputs: [
        {
          lock: loanLockScript,
          capacity: collateralAmount,
        },
      ],
      outputsData: ["0x"],
      cellDeps: this.getCellDeps(),
    });

    await tx.completeInputsByCapacity(signer);
    await tx.completeFeeBy(signer, 1000);

    const txHash = await signer.sendTransaction(tx);
    return txHash;
  }

  /**
   * Repay a loan by providing the preimage
   * @param signer - The signer (borrower)
   * @param loanOutPoint - The outpoint of the loan cell
   * @param preimage - The secret preimage
   * @param loanId - The loan parameters
   */
  async repayLoan(
    signer: ccc.Signer,
    loanOutPoint: ccc.OutPointLike,
    preimage: string,
    loanId: LoanIdLike
  ): Promise<string> {
    // Get borrower's lock script
    const borrowerLock = (await signer.getRecommendedAddressObj()).script;

    // Build unlock proof witness
    const unlockProof = { preimage };
    const witnessArgs = new WitnessArgs(
      hexFrom(UnlockProofCodec.encode(unlockProof))
    );

    const loanLockScript = this.buildLoanScript(loanId);

    // Get the loan cell capacity
    const loanCell = await this.client.getCell(loanOutPoint);
    if (!loanCell) {
      throw new Error("Loan cell not found");
    }

    const tx = ccc.Transaction.from({
      inputs: [{ previousOutput: loanOutPoint }],
      outputs: [
        {
          lock: borrowerLock,
          capacity: loanCell.cellOutput.capacity,
        },
      ],
      outputsData: ["0x"],
      witnesses: [hexFrom(witnessArgs.toBytes())],
      cellDeps: this.getCellDeps(),
    });

    // Add signer's cell deps
    await tx.addCellDepsOfKnownScripts(
      signer.client,
      ccc.KnownScript.Secp256k1Blake160
    );

    await tx.completeFeeBy(signer, 1000);
    const txHash = await signer.sendTransaction(tx);
    return txHash;
  }

  /**
   * Liquidate a loan after deadline
   * @param signer - The signer (lender)
   * @param loanOutPoint - The outpoint of the loan cell
   * @param loanId - The loan parameters
   */
  async liquidateLoan(
    signer: ccc.Signer,
    loanOutPoint: ccc.OutPointLike,
    loanId: LoanIdLike
  ): Promise<string> {
    // Get lender's lock script
    const lenderLock = (await signer.getRecommendedAddressObj()).script;

    // Find a cell owned by the lender to prove identity
    const lenderCells: ccc.Cell[] = [];
    for await (const cell of signer.client.findCells(
      { script: lenderLock, scriptType: "lock", scriptSearchMode: "exact" },
      "asc"
    )) {
      lenderCells.push(cell);
      if (lenderCells.length >= 1) break;
    }

    if (lenderCells.length === 0) {
      throw new Error("No cells found for lender identity proof");
    }

    const lenderCell = lenderCells[0];

    // Get the loan cell
    const loanCell = await this.client.getCell(loanOutPoint);
    if (!loanCell) {
      throw new Error("Loan cell not found");
    }

    const tx = ccc.Transaction.from({
      inputs: [
        {
          previousOutput: loanOutPoint,
          since: loanId.since, // Must meet deadline requirement
        },
        {
          previousOutput: lenderCell.outPoint,
        },
      ],
      outputs: [
        {
          lock: lenderLock,
          capacity: loanCell.cellOutput.capacity,
        },
      ],
      outputsData: ["0x"],
      witnesses: ["0x", "0x"], // Empty witness for liquidate path
      cellDeps: this.getCellDeps(),
    });

    // Add signer's cell deps
    await tx.addCellDepsOfKnownScripts(
      signer.client,
      ccc.KnownScript.Secp256k1Blake160
    );

    await tx.completeFeeBy(signer, 1000);
    const txHash = await signer.sendTransaction(tx);
    return txHash;
  }
}

/**
 * Collateral Loan Contract interaction class
 * Handles creating, repaying, and liquidating collateral loans
 *
 * New atomic repayment design:
 * - Repay: Borrower sends UDT to lender AND gets CKB back in one atomic transaction
 * - Liquidate: Lender claims CKB collateral after deadline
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
} from "@ckb-ccc/connector-react";
import { buildClient } from "./ckbClient";
import {
  LoanIdCodec,
  LoanIdLike,
  encodeUdtAmount,
} from "./loanTypes";

export class CollateralLoanContract {
  contractScript: (typeof scripts.devnet)["collateral-loan.bc"];
  ckbJsVmScript: Omit<(typeof systemScripts.devnet)["ckb_js_vm"], "file">;
  xudtScript: (typeof systemScripts.devnet)["xudt"]["script"];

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
        : (scripts.testnet as any)["collateral-loan.bc"];
    this.xudtScript =
      network === "devnet"
        ? systemScripts.devnet["xudt"].script
        : systemScripts.testnet["xudt"].script;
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
   * Build UDT type script
   */
  buildUdtTypeScript(tokenId: string): ccc.Script {
    return ccc.Script.from({
      codeHash: this.xudtScript.codeHash as Hex,
      hashType: this.xudtScript.hashType as HashType,
      args: tokenId as Hex,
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
   * Get cell deps for UDT
   */
  getUdtCellDeps(): ccc.CellDepLike[] {
    const udtScript =
      this.network === "devnet"
        ? systemScripts.devnet["xudt"]
        : systemScripts.testnet["xudt"];
    return udtScript.script.cellDeps.map((c: any) => c.cellDep);
  }

  /**
   * Create a new collateral loan
   * @param signer - The signer (borrower)
   * @param lenderLockHash - First 20 bytes of lender's lock hash
   * @param udtTokenId - The UDT token ID (type script args)
   * @param udtAmount - Amount of UDT to repay
   * @param deadline - Block number deadline (since value)
   * @param collateralAmount - Amount of CKB to lock as collateral
   */
  async createLoan(
    signer: ccc.Signer,
    lenderLockHash: string,
    udtTokenId: string,
    udtAmount: bigint,
    deadline: bigint,
    collateralAmount: bigint
  ): Promise<string> {
    // Get borrower's lock hash
    const borrowerLock = (await signer.getRecommendedAddressObj()).script;
    const borrowerLockHash = ccc.hashCkb(borrowerLock.toBytes()).slice(2, 42);

    // Get UDT type script hash
    const udtTypeScript = this.buildUdtTypeScript(udtTokenId);
    const udtTypeHash = ccc.hashCkb(udtTypeScript.toBytes()).slice(2); // full 32 bytes, no 0x

    // Build loan parameters
    const loanId: LoanIdLike = {
      borrower: borrowerLockHash,
      lender: lenderLockHash,
      udtTypeHash: udtTypeHash,
      udtAmount: udtAmount,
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
   * Repay a loan atomically - send UDT to lender and get CKB back
   * @param signer - The signer (borrower)
   * @param loanOutPoint - The outpoint of the loan cell
   * @param loanId - The loan parameters
   */
  async repayLoan(
    signer: ccc.Signer,
    loanOutPoint: ccc.OutPointLike,
    loanId: LoanIdLike
  ): Promise<string> {
    // Get borrower's lock script
    const borrowerLock = (await signer.getRecommendedAddressObj()).script;

    // Build lender's lock script
    const lenderLock = ccc.Script.from({
      codeHash: systemScripts.devnet["secp256k1_blake160_sighash_all"].script.codeHash as Hex,
      hashType: systemScripts.devnet["secp256k1_blake160_sighash_all"].script.hashType as HashType,
      args: ("0x" + loanId.lender) as Hex,
    });

    // Build UDT type script from the stored hash
    // We need to find the UDT type script that matches the hash
    // For now, we'll require the caller to provide the token ID
    const udtTypeScript = ccc.Script.from({
      codeHash: this.xudtScript.codeHash as Hex,
      hashType: this.xudtScript.hashType as HashType,
      args: "0x" as Hex, // Will be set by finding matching cells
    });

    // Get the loan cell
    const loanCell = await this.client.getCell(loanOutPoint);
    if (!loanCell) {
      throw new Error("Loan cell not found");
    }

    // Find borrower's UDT cells
    const udtCells: ccc.Cell[] = [];
    let collectedUdt = BigInt(0);

    for await (const cell of signer.client.findCells({
      script: borrowerLock,
      scriptType: "lock",
      scriptSearchMode: "exact",
    })) {
      if (cell.cellOutput.type) {
        const typeHash = ccc.hashCkb(cell.cellOutput.type.toBytes()).slice(2);
        if (typeHash === loanId.udtTypeHash) {
          udtCells.push(cell);
          // Read UDT amount from cell data
          if (cell.outputData && cell.outputData.length >= 34) {
            const dataBytes = new Uint8Array(
              cell.outputData.match(/.{1,2}/g)!.slice(1).map((b: string) => parseInt(b, 16))
            );
            let amount = BigInt(0);
            for (let i = 0; i < 16 && i < dataBytes.length; i++) {
              amount |= BigInt(dataBytes[i]) << BigInt(i * 8);
            }
            collectedUdt += amount;
          }
          if (collectedUdt >= loanId.udtAmount) break;
        }
      }
    }

    if (collectedUdt < loanId.udtAmount) {
      throw new Error(`Insufficient UDT balance. Have: ${collectedUdt}, need: ${loanId.udtAmount}`);
    }

    // Get the actual UDT type script from the first UDT cell
    if (udtCells.length === 0) {
      throw new Error("No UDT cells found");
    }
    const actualUdtTypeScript = udtCells[0].cellOutput.type!;

    // Build the atomic repayment transaction
    const inputs: ccc.CellInputLike[] = [
      { previousOutput: loanOutPoint }, // Collateral cell
      ...udtCells.map(cell => ({ previousOutput: cell.outPoint })), // UDT cells
    ];

    const outputs: ccc.CellOutputLike[] = [
      {
        lock: borrowerLock, // CKB goes back to borrower
        capacity: loanCell.cellOutput.capacity,
      },
      {
        lock: lenderLock, // UDT goes to lender
        type: actualUdtTypeScript,
        capacity: BigInt(144) * BigInt(1e8), // Minimum capacity for UDT cell
      },
    ];

    const outputsData: Hex[] = [
      "0x", // CKB cell has no data
      hexFrom(encodeUdtAmount(loanId.udtAmount)), // UDT amount
    ];

    // Add change UDT output if there's remaining
    const change = collectedUdt - loanId.udtAmount;
    if (change > BigInt(0)) {
      outputs.push({
        lock: borrowerLock,
        type: actualUdtTypeScript,
        capacity: BigInt(144) * BigInt(1e8),
      });
      outputsData.push(hexFrom(encodeUdtAmount(change)));
    }

    const tx = ccc.Transaction.from({
      inputs,
      outputs,
      outputsData,
      witnesses: inputs.map(() => "0x" as Hex),
      cellDeps: [...this.getCellDeps(), ...this.getUdtCellDeps()],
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

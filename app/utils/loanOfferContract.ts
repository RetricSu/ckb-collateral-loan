/**
 * Loan Offer Contract interaction class
 * Handles creating and accepting loan offers (lender-first atomic lending)
 *
 * Flow:
 * 1. Lender creates offer by locking UDT
 * 2. Borrower accepts atomically (gets UDT + locks CKB collateral)
 * 3. Lender can cancel after deadline to reclaim UDT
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
  bytesFrom,
} from "@ckb-ccc/connector-react";
import { buildClient } from "./ckbClient";
import {
  LoanIdCodec,
  LoanIdLike,
  encodeUdtAmount,
} from "./loanTypes";

// Loan Offer types
export interface LoanOfferLike {
  lender: string;           // 20 bytes - lender's lock hash
  borrower: string;         // 20 bytes - borrower's lock hash (0x00... for open offer)
  udtTypeHash: string;      // 32 bytes - UDT type script hash
  udtAmount: bigint;        // 16 bytes - loan amount
  interestAmount: bigint;   // 16 bytes - interest
  collateralAmount: bigint; // 8 bytes - required CKB collateral
  repayDeadline: bigint;    // 8 bytes - when lender can liquidate
  offerDeadline: bigint;    // 8 bytes - when lender can cancel
}

// Encode loan offer to bytes (molecule table format)
function encodeLoanOffer(offer: LoanOfferLike): Uint8Array {
  // Molecule table: 4-byte header + field offsets + field data
  const lender = bytesFrom(offer.lender, "hex");
  const borrower = bytesFrom(offer.borrower, "hex");
  const udtTypeHash = bytesFrom(offer.udtTypeHash, "hex");
  const udtAmount = encodeUint128(offer.udtAmount);
  const interestAmount = encodeUint128(offer.interestAmount);
  const collateralAmount = encodeUint64(offer.collateralAmount);
  const repayDeadline = encodeUint64(offer.repayDeadline);
  const offerDeadline = encodeUint64(offer.offerDeadline);

  const fields = [lender, borrower, udtTypeHash, udtAmount, interestAmount, collateralAmount, repayDeadline, offerDeadline];
  const headerSize = 4 + fields.length * 4; // total size + offsets
  const totalSize = headerSize + fields.reduce((sum, f) => sum + f.length, 0);

  const result = new Uint8Array(totalSize);
  const view = new DataView(result.buffer);

  // Write total size
  view.setUint32(0, totalSize, true);

  // Write offsets and data
  let offset = headerSize;
  for (let i = 0; i < fields.length; i++) {
    view.setUint32(4 + i * 4, offset, true);
    result.set(fields[i], offset);
    offset += fields[i].length;
  }

  return result;
}

function encodeUint128(value: bigint): Uint8Array {
  const buffer = new Uint8Array(16);
  const view = new DataView(buffer.buffer);
  view.setBigUint64(0, value & BigInt("0xFFFFFFFFFFFFFFFF"), true);
  view.setBigUint64(8, value >> BigInt(64), true);
  return buffer;
}

function encodeUint64(value: bigint): Uint8Array {
  const buffer = new Uint8Array(8);
  const view = new DataView(buffer.buffer);
  view.setBigUint64(0, value, true);
  return buffer;
}

// Decode loan offer from bytes
export function decodeLoanOffer(bytes: Uint8Array): LoanOfferLike {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // Read offsets
  const offsets: number[] = [];
  for (let i = 0; i < 8; i++) {
    offsets.push(view.getUint32(4 + i * 4, true));
  }

  const lender = hexFrom(bytes.slice(offsets[0], offsets[1])).slice(2);
  const borrower = hexFrom(bytes.slice(offsets[1], offsets[2])).slice(2);
  const udtTypeHash = hexFrom(bytes.slice(offsets[2], offsets[3])).slice(2);

  const udtAmountBytes = bytes.slice(offsets[3], offsets[4]);
  const udtAmount = decodeUint128(udtAmountBytes);

  const interestAmountBytes = bytes.slice(offsets[4], offsets[5]);
  const interestAmount = decodeUint128(interestAmountBytes);

  const collateralAmount = view.getBigUint64(offsets[5], true);
  const repayDeadline = view.getBigUint64(offsets[6], true);
  const offerDeadline = view.getBigUint64(offsets[7], true);

  return {
    lender,
    borrower,
    udtTypeHash,
    udtAmount,
    interestAmount,
    collateralAmount,
    repayDeadline,
    offerDeadline,
  };
}

function decodeUint128(bytes: Uint8Array): bigint {
  let result = BigInt(0);
  for (let i = 0; i < 16 && i < bytes.length; i++) {
    result |= BigInt(bytes[i]) << BigInt(i * 8);
  }
  return result;
}

export class LoanOfferContract {
  loanOfferScript: { codeHash: string; hashType: string; cellDeps: { cellDep: { outPoint: { txHash: string; index: number }; depType: string } }[] };
  collateralLoanScript: (typeof scripts.devnet)["collateral-loan.bc"];
  ckbJsVmScript: Omit<(typeof systemScripts.devnet)["ckb_js_vm"], "file">;
  xudtScript: (typeof systemScripts.devnet)["xudt"]["script"];

  client: ccc.Client;
  network: NetworkType;

  constructor(network: NetworkType) {
    this.network = network;

    this.ckbJsVmScript =
      network === "devnet"
        ? systemScripts.devnet["ckb_js_vm"]
        : systemScripts.testnet["ckb_js_vm"];
    this.loanOfferScript =
      network === "devnet"
        ? (scripts.devnet as any)["loan-offer.bc"]
        : (scripts.testnet as any)["loan-offer.bc"];
    this.collateralLoanScript =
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
   * Build script args for loan offer
   */
  buildOfferScriptArgs(offer: LoanOfferLike): Hex {
    const offerEncoded = encodeLoanOffer(offer);
    return hexFrom(
      "0x0000" +
        this.loanOfferScript.codeHash.slice(2) +
        hexFrom(hashTypeToBytes(this.loanOfferScript.hashType)).slice(2) +
        hexFrom(offerEncoded).slice(2)
    );
  }

  /**
   * Build the loan offer lock script
   */
  buildOfferScript(offer: LoanOfferLike): ccc.Script {
    return ccc.Script.from({
      codeHash: this.ckbJsVmScript.script.codeHash as Hex,
      hashType: this.ckbJsVmScript.script.hashType as HashType,
      args: this.buildOfferScriptArgs(offer),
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
   * Get cell deps for the loan offer contract
   */
  getCellDeps(): ccc.CellDepLike[] {
    return [
      ...this.ckbJsVmScript.script.cellDeps.map((c: any) => c.cellDep),
      ...this.loanOfferScript.cellDeps.map((c: any) => c.cellDep),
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
   * Create a loan offer (lender locks UDT)
   * @param signer - The signer (lender)
   * @param udtTokenId - The UDT token ID (type script args)
   * @param udtAmount - Amount of UDT to lend
   * @param interestAmount - Interest amount borrower must repay
   * @param collateralAmount - Required CKB collateral in shannons
   * @param repayDeadline - Block number deadline for repayment
   * @param offerDeadline - Block number deadline for offer acceptance
   * @param borrowerAddress - Optional specific borrower (null for open offer)
   */
  async createOffer(
    signer: ccc.Signer,
    udtTokenId: string,
    udtAmount: bigint,
    interestAmount: bigint,
    collateralAmount: bigint,
    repayDeadline: bigint,
    offerDeadline: bigint,
    borrowerAddress?: string
  ): Promise<string> {
    // Get lender's lock hash
    const lenderLock = (await signer.getRecommendedAddressObj()).script;
    const lenderLockHash = ccc.hashCkb(lenderLock.toBytes()).slice(2, 42);

    // Get borrower's lock hash (or zero for open offer)
    let borrowerLockHash = "0000000000000000000000000000000000000000";
    if (borrowerAddress) {
      const borrowerAddr = await ccc.Address.fromString(borrowerAddress, this.client);
      borrowerLockHash = ccc.hashCkb(borrowerAddr.script.toBytes()).slice(2, 42);
    }

    // Get UDT type script hash
    const udtTypeScript = this.buildUdtTypeScript(udtTokenId);
    const udtTypeHash = ccc.hashCkb(udtTypeScript.toBytes()).slice(2);

    // Build loan offer
    const offer: LoanOfferLike = {
      lender: lenderLockHash,
      borrower: borrowerLockHash,
      udtTypeHash: udtTypeHash,
      udtAmount,
      interestAmount,
      collateralAmount,
      repayDeadline,
      offerDeadline,
    };

    const offerLockScript = this.buildOfferScript(offer);

    // Find lender's UDT cells
    const udtCells: ccc.Cell[] = [];
    let collectedUdt = BigInt(0);

    for await (const cell of signer.client.findCells({
      script: lenderLock,
      scriptType: "lock",
      scriptSearchMode: "exact",
    })) {
      if (cell.cellOutput.type) {
        const typeHash = ccc.hashCkb(cell.cellOutput.type.toBytes()).slice(2);
        if (typeHash === udtTypeHash) {
          udtCells.push(cell);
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
          if (collectedUdt >= udtAmount) break;
        }
      }
    }

    if (collectedUdt < udtAmount) {
      throw new Error(`Insufficient UDT balance. Have: ${collectedUdt}, need: ${udtAmount}`);
    }

    const actualUdtTypeScript = udtCells[0].cellOutput.type!;

    // Build transaction
    const inputs: ccc.CellInputLike[] = udtCells.map(cell => ({
      previousOutput: cell.outPoint,
    }));

    const outputs: ccc.CellOutputLike[] = [
      {
        lock: offerLockScript,
        type: actualUdtTypeScript,
        capacity: BigInt(144) * BigInt(1e8), // Minimum for UDT cell
      },
    ];

    const outputsData: Hex[] = [hexFrom(encodeUdtAmount(udtAmount))];

    // Add change UDT if needed
    const change = collectedUdt - udtAmount;
    if (change > BigInt(0)) {
      outputs.push({
        lock: lenderLock,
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

    await tx.addCellDepsOfKnownScripts(signer.client, ccc.KnownScript.Secp256k1Blake160);
    await tx.completeInputsByCapacity(signer);
    await tx.completeFeeBy(signer, 1000);

    const txHash = await signer.sendTransaction(tx);
    return txHash;
  }

  /**
   * Accept a loan offer (borrower gets UDT and locks CKB)
   * @param signer - The signer (borrower)
   * @param offerOutPoint - The outpoint of the offer cell
   * @param offer - The loan offer parameters
   */
  async acceptOffer(
    signer: ccc.Signer,
    offerOutPoint: ccc.OutPointLike,
    offer: LoanOfferLike
  ): Promise<string> {
    // Get borrower's lock script
    const borrowerLock = (await signer.getRecommendedAddressObj()).script;
    const borrowerLockHash = ccc.hashCkb(borrowerLock.toBytes()).slice(2, 42);

    // Get the offer cell
    const offerCell = await this.client.getCell(offerOutPoint);
    if (!offerCell) {
      throw new Error("Offer cell not found");
    }

    // Build collateral loan parameters
    const loanId: LoanIdLike = {
      borrower: borrowerLockHash,
      lender: offer.lender,
      udtTypeHash: offer.udtTypeHash,
      udtAmount: offer.udtAmount + offer.interestAmount, // Total repay amount
      since: offer.repayDeadline,
    };

    // Build collateral loan script
    const collateralLoanArgs = hexFrom(
      "0x0000" +
        this.collateralLoanScript.codeHash.slice(2) +
        hexFrom(hashTypeToBytes(this.collateralLoanScript.hashType)).slice(2) +
        hexFrom(LoanIdCodec.encode(loanId)).slice(2)
    );

    const collateralLoanScript = ccc.Script.from({
      codeHash: this.ckbJsVmScript.script.codeHash as Hex,
      hashType: this.ckbJsVmScript.script.hashType as HashType,
      args: collateralLoanArgs,
    });

    // Get UDT type script from offer cell
    const udtTypeScript = offerCell.cellOutput.type!;

    // Build transaction
    const tx = ccc.Transaction.from({
      inputs: [
        { previousOutput: offerOutPoint }, // Offer cell
      ],
      outputs: [
        {
          lock: collateralLoanScript, // Collateral cell
          capacity: offer.collateralAmount,
        },
        {
          lock: borrowerLock, // UDT to borrower
          type: udtTypeScript,
          capacity: BigInt(144) * BigInt(1e8),
        },
      ],
      outputsData: [
        "0x", // Collateral cell has no data
        hexFrom(encodeUdtAmount(offer.udtAmount)), // UDT amount
      ],
      witnesses: ["0x", "0x"],
      cellDeps: [
        ...this.getCellDeps(),
        ...this.getUdtCellDeps(),
        ...this.collateralLoanScript.cellDeps.map((c: any) => c.cellDep),
      ],
    });

    await tx.addCellDepsOfKnownScripts(signer.client, ccc.KnownScript.Secp256k1Blake160);
    await tx.completeInputsByCapacity(signer);
    await tx.completeFeeBy(signer, 1000);

    const txHash = await signer.sendTransaction(tx);
    return txHash;
  }

  /**
   * Cancel a loan offer (lender reclaims UDT after deadline)
   * @param signer - The signer (lender)
   * @param offerOutPoint - The outpoint of the offer cell
   * @param offer - The loan offer parameters
   */
  async cancelOffer(
    signer: ccc.Signer,
    offerOutPoint: ccc.OutPointLike,
    offer: LoanOfferLike
  ): Promise<string> {
    // Get lender's lock script
    const lenderLock = (await signer.getRecommendedAddressObj()).script;

    // Get the offer cell
    const offerCell = await this.client.getCell(offerOutPoint);
    if (!offerCell) {
      throw new Error("Offer cell not found");
    }

    const udtTypeScript = offerCell.cellOutput.type!;

    // Build transaction
    const tx = ccc.Transaction.from({
      inputs: [
        {
          previousOutput: offerOutPoint,
          since: offer.offerDeadline, // Must meet deadline
        },
      ],
      outputs: [
        {
          lock: lenderLock, // UDT returns to lender
          type: udtTypeScript,
          capacity: BigInt(144) * BigInt(1e8),
        },
      ],
      outputsData: [hexFrom(encodeUdtAmount(offer.udtAmount))],
      witnesses: ["0x"],
      cellDeps: [...this.getCellDeps(), ...this.getUdtCellDeps()],
    });

    await tx.addCellDepsOfKnownScripts(signer.client, ccc.KnownScript.Secp256k1Blake160);
    await tx.completeFeeBy(signer, 1000);

    const txHash = await signer.sendTransaction(tx);
    return txHash;
  }
}

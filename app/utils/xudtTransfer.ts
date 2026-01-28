/**
 * xUDT Transfer utilities for the collateral loan demo
 * Handles sending and receiving xUDT tokens
 */

import { NetworkType } from "./env";
import systemScripts from "../deployment/system-scripts.json";
import {
  ccc,
  HashType,
  Hex,
  hexFrom,
  bytesFrom,
} from "@ckb-ccc/connector-react";
import { buildClient } from "./ckbClient";

export class XudtTransfer {
  xudtScript: (typeof systemScripts.devnet)["xudt"]["script"];
  client: ccc.Client;
  network: NetworkType;

  constructor(network: NetworkType) {
    this.network = network;
    this.xudtScript =
      network === "devnet"
        ? systemScripts.devnet["xudt"].script
        : systemScripts.testnet["xudt"].script;
    this.client = buildClient(network);
  }

  /**
   * Get xUDT cell deps
   */
  getCellDeps(): ccc.CellDepLike[] {
    const scriptInfo =
      this.network === "devnet"
        ? systemScripts.devnet["xudt"]
        : systemScripts.testnet["xudt"];
    return scriptInfo.script.cellDeps.map((c: any) => c.cellDep);
  }

  /**
   * Build xUDT type script for a given token ID (owner lock hash)
   */
  buildTypeScript(tokenId: string): ccc.Script {
    return ccc.Script.from({
      codeHash: this.xudtScript.codeHash as Hex,
      hashType: this.xudtScript.hashType as HashType,
      args: tokenId as Hex,
    });
  }

  /**
   * Encode UDT amount as little-endian 128-bit integer
   */
  encodeAmount(amount: bigint): Hex {
    const buffer = new ArrayBuffer(16);
    const view = new DataView(buffer);
    // Write as two 64-bit little-endian values
    view.setBigUint64(0, amount & BigInt("0xFFFFFFFFFFFFFFFF"), true);
    view.setBigUint64(8, amount >> BigInt(64), true);
    return hexFrom(new Uint8Array(buffer));
  }

  /**
   * Decode UDT amount from little-endian 128-bit integer
   */
  decodeAmount(data: Hex | Uint8Array): bigint {
    const bytes = typeof data === "string" ? bytesFrom(data) : data;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const low = view.getBigUint64(0, true);
    const high = view.getBigUint64(8, true);
    return (high << BigInt(64)) | low;
  }

  /**
   * Get UDT balance for an address
   */
  async getBalance(address: string, tokenId: string): Promise<bigint> {
    const addr = await ccc.Address.fromString(address, this.client);
    const typeScript = this.buildTypeScript(tokenId);

    let balance = BigInt(0);
    for await (const cell of this.client.findCells({
      script: addr.script,
      scriptType: "lock",
      scriptSearchMode: "exact",
      filter: {
        script: typeScript,
      },
    })) {
      if (cell.outputData && cell.outputData.length >= 34) {
        balance += this.decodeAmount(cell.outputData);
      }
    }
    return balance;
  }

  /**
   * Transfer xUDT tokens to a recipient
   */
  async transfer(
    signer: ccc.Signer,
    recipientAddress: string,
    tokenId: string,
    amount: bigint
  ): Promise<string> {
    const senderLock = (await signer.getRecommendedAddressObj()).script;
    const recipient = await ccc.Address.fromString(recipientAddress, this.client);
    const typeScript = this.buildTypeScript(tokenId);

    // Find sender's UDT cells
    const udtCells: ccc.Cell[] = [];
    let collectedAmount = BigInt(0);

    for await (const cell of this.client.findCells({
      script: senderLock,
      scriptType: "lock",
      scriptSearchMode: "exact",
      filter: {
        script: typeScript,
      },
    })) {
      udtCells.push(cell);
      if (cell.outputData && cell.outputData.length >= 34) {
        collectedAmount += this.decodeAmount(cell.outputData);
      }
      if (collectedAmount >= amount) break;
    }

    if (collectedAmount < amount) {
      throw new Error(`Insufficient UDT balance. Have: ${collectedAmount}, need: ${amount}`);
    }

    // Build transaction
    const inputs = udtCells.map((cell) => ({
      previousOutput: cell.outPoint,
    }));

    const outputs: ccc.CellOutputLike[] = [
      {
        lock: recipient.script,
        type: typeScript,
        capacity: BigInt(144) * BigInt(1e8), // Minimum capacity for UDT cell
      },
    ];
    const outputsData: Hex[] = [this.encodeAmount(amount)];

    // Add change output if there's remaining UDT
    const change = collectedAmount - amount;
    if (change > BigInt(0)) {
      outputs.push({
        lock: senderLock,
        type: typeScript,
        capacity: BigInt(144) * BigInt(1e8),
      });
      outputsData.push(this.encodeAmount(change));
    }

    const tx = ccc.Transaction.from({
      inputs,
      outputs,
      outputsData,
      cellDeps: this.getCellDeps(),
    });

    // Add secp256k1 cell deps for signing
    await tx.addCellDepsOfKnownScripts(
      signer.client,
      ccc.KnownScript.Secp256k1Blake160
    );

    await tx.completeInputsByCapacity(signer);
    await tx.completeFeeBy(signer, 1000);

    const txHash = await signer.sendTransaction(tx);
    return txHash;
  }
}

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

export class BondingCurveContract {
  contractScript: (typeof scripts.devnet)["hello-world.bc"];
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
        ? scripts.devnet["hello-world.bc"]
        : (scripts.testnet as any)["hello-world.bc"];
    this.client = buildClient(network);
  }

  buildScriptArgs(args: Hex): Hex {
    return hexFrom(
      "0x0000" +
        this.contractScript.codeHash.slice(2) +
        hexFrom(hashTypeToBytes(this.contractScript.hashType)).slice(2) +
        args.slice(2),
    );
  }

  buildScript(args: Hex): ccc.Script {
    return ccc.Script.from({
      codeHash: this.ckbJsVmScript.script.codeHash as Hex,
      hashType: this.ckbJsVmScript.script.hashType as HashType,
      args: this.buildScriptArgs(args),
    });
  }
  // add your custom methods to compose transaction with the contract here
}

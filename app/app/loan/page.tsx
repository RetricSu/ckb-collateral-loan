"use client";

import { useState } from "react";
import { useCcc, useSigner } from "@ckb-ccc/connector-react";
import { ccc, hexFrom } from "@ckb-ccc/connector-react";
import ConnectWallet from "../../components/ConnectWallet";
import { CollateralLoanContract } from "../../utils/collateralLoanContract";
import { hashPreimage } from "../../utils/loanTypes";
import { getNetwork } from "../../utils/env";

export default function LoanPage() {
  const { client } = useCcc();
  const signer = useSigner();
  const network = getNetwork();

  // Form state
  const [lenderAddress, setLenderAddress] = useState("");
  const [preimage, setPreimage] = useState("");
  const [collateralAmount, setCollateralAmount] = useState("200");
  const [deadlineBlocks, setDeadlineBlocks] = useState("100");
  const [isLoading, setIsLoading] = useState(false);
  const [txHash, setTxHash] = useState("");
  const [error, setError] = useState("");

  // Repay form state
  const [repayTxHash, setRepayTxHash] = useState("");
  const [repayPreimage, setRepayPreimage] = useState("");
  const [repayIndex, setRepayIndex] = useState("0");

  // Generate random preimage
  const generatePreimage = () => {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    const hex = Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    setPreimage("0x" + hex);
  };

  // Get preimage hash for display
  const getPreimageHash = () => {
    if (!preimage || preimage.length !== 66) return "";
    try {
      return "0x" + hashPreimage(preimage);
    } catch {
      return "";
    }
  };

  // Create loan handler
  const handleCreateLoan = async () => {
    if (!signer || !client) {
      setError("Please connect your wallet first");
      return;
    }

    if (!lenderAddress || !preimage || !collateralAmount || !deadlineBlocks) {
      setError("Please fill in all fields");
      return;
    }

    setIsLoading(true);
    setError("");
    setTxHash("");

    try {
      const contract = new CollateralLoanContract(network);

      // Parse lender address to get lock hash
      const lenderAddr = await ccc.Address.fromString(lenderAddress, client);
      const lenderLockHash = ccc.hashCkb(lenderAddr.script.toBytes()).slice(2, 42);

      // Get current block number and add deadline blocks
      const tipHeader = await client.getTipHeader();
      const currentBlock = BigInt(tipHeader.number);
      const deadline = currentBlock + BigInt(deadlineBlocks);

      // Convert CKB to shannons (1 CKB = 10^8 shannons)
      const collateralShannons = BigInt(parseFloat(collateralAmount) * 1e8);

      const hash = await contract.createLoan(
        signer,
        lenderLockHash,
        preimage,
        deadline,
        collateralShannons
      );

      setTxHash(hash);
    } catch (err: any) {
      setError(err.message || "Failed to create loan");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-gray-900 text-white p-8">
      <div className="max-w-4xl mx-auto">
        <div className="flex justify-between items-center mb-8">
          <h1 className="text-3xl font-bold">Collateral Loan</h1>
          <ConnectWallet />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {/* Create Loan Section */}
          <div className="bg-gray-800 rounded-lg p-6">
            <h2 className="text-xl font-semibold mb-4">Create New Loan</h2>
            <p className="text-gray-400 text-sm mb-4">
              Lock CKB as collateral. The lender can claim it after the deadline
              if you don&apos;t repay with the secret preimage.
            </p>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">
                  Lender Address
                </label>
                <input
                  type="text"
                  value={lenderAddress}
                  onChange={(e) => setLenderAddress(e.target.value)}
                  placeholder="ckt1..."
                  className="w-full bg-gray-700 rounded px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">
                  Secret Preimage (32 bytes hex)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={preimage}
                    onChange={(e) => setPreimage(e.target.value)}
                    placeholder="0x..."
                    className="flex-1 bg-gray-700 rounded px-3 py-2 text-sm font-mono"
                  />
                  <button
                    onClick={generatePreimage}
                    className="bg-blue-600 hover:bg-blue-700 px-3 py-2 rounded text-sm"
                  >
                    Generate
                  </button>
                </div>
                {getPreimageHash() && (
                  <p className="text-xs text-gray-400 mt-1">
                    Hash: {getPreimageHash()}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">
                  Collateral Amount (CKB)
                </label>
                <input
                  type="number"
                  value={collateralAmount}
                  onChange={(e) => setCollateralAmount(e.target.value)}
                  min="200"
                  className="w-full bg-gray-700 rounded px-3 py-2 text-sm"
                />
                <p className="text-xs text-gray-400 mt-1">
                  Minimum 200 CKB (for cell capacity)
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">
                  Deadline (blocks from now)
                </label>
                <input
                  type="number"
                  value={deadlineBlocks}
                  onChange={(e) => setDeadlineBlocks(e.target.value)}
                  min="1"
                  className="w-full bg-gray-700 rounded px-3 py-2 text-sm"
                />
              </div>

              <button
                onClick={handleCreateLoan}
                disabled={isLoading || !signer}
                className="w-full bg-green-600 hover:bg-green-700 disabled:bg-gray-600 px-4 py-2 rounded font-medium"
              >
                {isLoading ? "Creating..." : "Create Loan"}
              </button>

              {txHash && (
                <div className="bg-green-900/50 rounded p-3">
                  <p className="text-sm text-green-400">Loan created!</p>
                  <p className="text-xs font-mono break-all mt-1">{txHash}</p>
                  <p className="text-xs text-yellow-400 mt-2">
                    Save your preimage! You need it to repay the loan.
                  </p>
                </div>
              )}

              {error && (
                <div className="bg-red-900/50 rounded p-3">
                  <p className="text-sm text-red-400">{error}</p>
                </div>
              )}
            </div>
          </div>

          {/* Repay Loan Section */}
          <div className="bg-gray-800 rounded-lg p-6">
            <h2 className="text-xl font-semibold mb-4">Repay Loan</h2>
            <p className="text-gray-400 text-sm mb-4">
              Provide the loan transaction hash and your secret preimage to
              reclaim your collateral.
            </p>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">
                  Loan Transaction Hash
                </label>
                <input
                  type="text"
                  value={repayTxHash}
                  onChange={(e) => setRepayTxHash(e.target.value)}
                  placeholder="0x..."
                  className="w-full bg-gray-700 rounded px-3 py-2 text-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">
                  Output Index
                </label>
                <input
                  type="number"
                  value={repayIndex}
                  onChange={(e) => setRepayIndex(e.target.value)}
                  min="0"
                  className="w-full bg-gray-700 rounded px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">
                  Secret Preimage
                </label>
                <input
                  type="text"
                  value={repayPreimage}
                  onChange={(e) => setRepayPreimage(e.target.value)}
                  placeholder="0x..."
                  className="w-full bg-gray-700 rounded px-3 py-2 text-sm font-mono"
                />
              </div>

              <button
                disabled={!signer}
                className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-gray-600 px-4 py-2 rounded font-medium"
              >
                Repay Loan
              </button>
            </div>
          </div>
        </div>

        {/* Info Section */}
        <div className="mt-8 bg-gray-800 rounded-lg p-6">
          <h2 className="text-xl font-semibold mb-4">How It Works</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-sm">
            <div>
              <h3 className="font-medium text-green-400 mb-2">1. Create Loan</h3>
              <p className="text-gray-400">
                Lock CKB as collateral with a secret preimage. Share the hash
                (not the preimage!) with the lender.
              </p>
            </div>
            <div>
              <h3 className="font-medium text-blue-400 mb-2">2. Repay</h3>
              <p className="text-gray-400">
                Before the deadline, provide the preimage to reclaim your
                collateral. The output goes back to you.
              </p>
            </div>
            <div>
              <h3 className="font-medium text-red-400 mb-2">3. Liquidate</h3>
              <p className="text-gray-400">
                If the borrower doesn&apos;t repay by the deadline, the lender
                can claim the collateral.
              </p>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}

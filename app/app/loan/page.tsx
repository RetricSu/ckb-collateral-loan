"use client";

import { useState } from "react";
import { useCcc, useSigner } from "@ckb-ccc/connector-react";
import ConnectWallet from "../../components/ConnectWallet";
import { CollateralLoanContract } from "../../utils/collateralLoanContract";
import { LoanIdCodec } from "../../utils/loanTypes";
import { bytesFrom } from "@ckb-ccc/connector-react";
import { getNetwork } from "../../utils/env";
import { XudtTransfer } from "../../utils/xudtTransfer";

export default function LoanPage() {
  const { client } = useCcc();
  const signer = useSigner();
  const network = getNetwork();

  // Repay form state
  const [repayTxHash, setRepayTxHash] = useState("");
  const [repayIndex, setRepayIndex] = useState("0");
  const [isRepaying, setIsRepaying] = useState(false);
  const [repayResultTxHash, setRepayResultTxHash] = useState("");
  const [repayError, setRepayError] = useState("");

  // UDT Transfer state
  const [udtTokenId, setUdtTokenId] = useState("");
  const [udtRecipient, setUdtRecipient] = useState("");
  const [udtAmount, setUdtAmount] = useState("");
  const [isTransferring, setIsTransferring] = useState(false);
  const [udtTxHash, setUdtTxHash] = useState("");
  const [udtError, setUdtError] = useState("");

  // Liquidate state
  const [liquidateTxHash, setLiquidateTxHash] = useState("");
  const [liquidateIndex, setLiquidateIndex] = useState("0");
  const [isLiquidating, setIsLiquidating] = useState(false);
  const [liquidateResultTxHash, setLiquidateResultTxHash] = useState("");
  const [liquidateError, setLiquidateError] = useState("");

  // Repay loan handler - atomic repayment (send UDT to lender, get CKB back)
  const handleRepayLoan = async () => {
    if (!signer || !client) {
      setRepayError("Please connect your wallet first");
      return;
    }

    if (!repayTxHash) {
      setRepayError("Please provide the collateral transaction hash");
      return;
    }

    setIsRepaying(true);
    setRepayError("");
    setRepayResultTxHash("");

    try {
      const contract = new CollateralLoanContract(network);

      // Build the outpoint
      const loanOutPoint = {
        txHash: repayTxHash,
        index: parseInt(repayIndex),
      };

      // Fetch the loan cell to get the loanId from script args
      const loanCell = await client.getCell(loanOutPoint);
      if (!loanCell) {
        throw new Error("Collateral cell not found. Make sure the transaction is confirmed.");
      }

      // Decode loanId from script args
      // Script args format: 0x0000 + codeHash(32) + hashType(1) + loanIdEncoded
      const scriptArgs = loanCell.cellOutput.lock.args;
      const loanIdBytes = bytesFrom(scriptArgs).slice(2 + 32 + 1); // Skip header
      const loanId = LoanIdCodec.decode(loanIdBytes);

      const hash = await contract.repayLoan(signer, loanOutPoint, loanId);

      setRepayResultTxHash(hash);
    } catch (err: unknown) {
      setRepayError(err instanceof Error ? err.message : "Failed to repay loan");
    } finally {
      setIsRepaying(false);
    }
  };

  // UDT Transfer handler
  const handleUdtTransfer = async () => {
    if (!signer || !client) {
      setUdtError("Please connect your wallet first");
      return;
    }

    if (!udtTokenId || !udtRecipient || !udtAmount) {
      setUdtError("Please fill in all fields");
      return;
    }

    setIsTransferring(true);
    setUdtError("");
    setUdtTxHash("");

    try {
      const xudt = new XudtTransfer(network);
      const amount = BigInt(udtAmount);

      const hash = await xudt.transfer(signer, udtRecipient, udtTokenId, amount);
      setUdtTxHash(hash);
    } catch (err: unknown) {
      setUdtError(err instanceof Error ? err.message : "Failed to transfer UDT");
    } finally {
      setIsTransferring(false);
    }
  };

  // Liquidate loan handler (for lender)
  const handleLiquidateLoan = async () => {
    if (!signer || !client) {
      setLiquidateError("Please connect your wallet first");
      return;
    }

    if (!liquidateTxHash) {
      setLiquidateError("Please provide the collateral transaction hash");
      return;
    }

    setIsLiquidating(true);
    setLiquidateError("");
    setLiquidateResultTxHash("");

    try {
      const contract = new CollateralLoanContract(network);

      const loanOutPoint = {
        txHash: liquidateTxHash,
        index: parseInt(liquidateIndex),
      };

      // Fetch the loan cell to get the loanId
      const loanCell = await client.getCell(loanOutPoint);
      if (!loanCell) {
        throw new Error("Collateral cell not found. Make sure the transaction is confirmed.");
      }

      // Decode loanId from script args
      const scriptArgs = loanCell.cellOutput.lock.args;
      const loanIdBytes = bytesFrom(scriptArgs).slice(2 + 32 + 1);
      const loanId = LoanIdCodec.decode(loanIdBytes);

      const hash = await contract.liquidateLoan(signer, loanOutPoint, loanId);
      setLiquidateResultTxHash(hash);
    } catch (err: unknown) {
      setLiquidateError(err instanceof Error ? err.message : "Failed to liquidate loan");
    } finally {
      setIsLiquidating(false);
    }
  };

  return (
    <main className="min-h-screen bg-gray-900 text-white p-8">
      <div className="max-w-4xl mx-auto">
        <div className="flex justify-between items-center mb-8">
          <div>
            <h1 className="text-3xl font-bold">Manage Collateral Loan</h1>
            <p className="text-gray-400 text-sm mt-1">Repay or liquidate active loans</p>
          </div>
          <ConnectWallet />
        </div>

        {/* How It Works - Updated for lender-first flow */}
        <div className="bg-gray-800 rounded-lg p-6 mb-8">
          <h2 className="text-xl font-semibold mb-4">Complete Loan Flow</h2>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-sm">
            <div className="bg-yellow-900/30 rounded p-3 border border-yellow-800">
              <h3 className="font-medium text-yellow-400 mb-2">1. Create Offer</h3>
              <p className="text-gray-400 text-xs">
                Lender locks UDT with loan terms on the Loan Offer page.
              </p>
            </div>
            <div className="bg-green-900/30 rounded p-3 border border-green-800">
              <h3 className="font-medium text-green-400 mb-2">2. Accept Offer</h3>
              <p className="text-gray-400 text-xs">
                Borrower accepts atomically: gets UDT + locks CKB collateral.
              </p>
            </div>
            <div className="bg-blue-900/30 rounded p-3 border border-blue-800">
              <h3 className="font-medium text-blue-400 mb-2">3. Repay Loan</h3>
              <p className="text-gray-400 text-xs">
                Borrower repays atomically: UDT to lender + CKB back.
              </p>
            </div>
            <div className="bg-red-900/30 rounded p-3 border border-red-800">
              <h3 className="font-medium text-red-400 mb-2">4. Or Liquidate</h3>
              <p className="text-gray-400 text-xs">
                If borrower misses deadline, lender claims CKB collateral.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {/* Repay Loan Section */}
          <div className="bg-gray-800 rounded-lg p-6">
            <h2 className="text-xl font-semibold mb-4 text-blue-400">Repay Loan (Borrower)</h2>
            <p className="text-gray-400 text-sm mb-4">
              Atomic repayment: Send UDT to lender and get your CKB collateral back
              in a single transaction. You must have enough UDT balance.
            </p>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">
                  Collateral Transaction Hash
                </label>
                <input
                  type="text"
                  value={repayTxHash}
                  onChange={(e) => setRepayTxHash(e.target.value)}
                  placeholder="0x..."
                  className="w-full bg-gray-700 rounded px-3 py-2 text-sm font-mono"
                />
                <p className="text-xs text-gray-400 mt-1">
                  The tx hash from when you accepted the loan offer
                </p>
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

              <button
                onClick={handleRepayLoan}
                disabled={isRepaying || !signer}
                className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-gray-600 px-4 py-2 rounded font-medium"
              >
                {isRepaying ? "Repaying..." : "Repay Loan (Atomic)"}
              </button>

              {repayResultTxHash && (
                <div className="bg-green-900/50 rounded p-3">
                  <p className="text-sm text-green-400">Loan repaid!</p>
                  <p className="text-xs font-mono break-all mt-1">{repayResultTxHash}</p>
                </div>
              )}

              {repayError && (
                <div className="bg-red-900/50 rounded p-3">
                  <p className="text-sm text-red-400">{repayError}</p>
                </div>
              )}

              <div className="bg-blue-900/30 rounded p-3 border border-blue-800">
                <p className="text-xs text-blue-300">
                  This creates an atomic transaction that sends UDT to the lender
                  and returns your CKB collateral in one step. No trust required!
                </p>
              </div>
            </div>
          </div>

          {/* Liquidate Section */}
          <div className="bg-gray-800 rounded-lg p-6">
            <h2 className="text-xl font-semibold mb-4 text-red-400">Liquidate Loan (Lender)</h2>
            <p className="text-gray-400 text-sm mb-4">
              If the borrower hasn&apos;t repaid by the deadline, claim the CKB collateral.
              You must be the lender specified in the loan.
            </p>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">
                  Collateral Transaction Hash
                </label>
                <input
                  type="text"
                  value={liquidateTxHash}
                  onChange={(e) => setLiquidateTxHash(e.target.value)}
                  placeholder="0x..."
                  className="w-full bg-gray-700 rounded px-3 py-2 text-sm font-mono"
                />
                <p className="text-xs text-gray-400 mt-1">
                  The tx hash from when the borrower accepted your offer
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">
                  Output Index
                </label>
                <input
                  type="number"
                  value={liquidateIndex}
                  onChange={(e) => setLiquidateIndex(e.target.value)}
                  min="0"
                  className="w-full bg-gray-700 rounded px-3 py-2 text-sm"
                />
              </div>

              <button
                onClick={handleLiquidateLoan}
                disabled={isLiquidating || !signer}
                className="w-full bg-red-600 hover:bg-red-700 disabled:bg-gray-600 px-4 py-2 rounded font-medium"
              >
                {isLiquidating ? "Liquidating..." : "Liquidate Loan"}
              </button>

              {liquidateResultTxHash && (
                <div className="bg-green-900/50 rounded p-3">
                  <p className="text-sm text-green-400">Liquidation successful!</p>
                  <p className="text-xs font-mono break-all mt-1">{liquidateResultTxHash}</p>
                </div>
              )}

              {liquidateError && (
                <div className="bg-red-900/50 rounded p-3">
                  <p className="text-sm text-red-400">{liquidateError}</p>
                </div>
              )}

              <div className="bg-red-900/20 rounded p-3 border border-red-800">
                <h4 className="font-medium text-red-400 text-sm mb-2">Requirements</h4>
                <ul className="text-xs text-gray-300 space-y-1 list-disc list-inside">
                  <li>The repay deadline must have passed</li>
                  <li>You must be the lender specified in the loan</li>
                  <li>The loan must not have been repaid</li>
                </ul>
              </div>
            </div>
          </div>
        </div>

        {/* UDT Transfer Section */}
        <div className="mt-8 bg-gray-800 rounded-lg p-6">
          <h2 className="text-xl font-semibold mb-4 text-purple-400">Transfer UDT (Utility)</h2>
          <p className="text-gray-400 text-sm mb-4">
            Transfer xUDT tokens between addresses. Useful for general token transfers.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">
                  Token ID (xUDT args / owner lock hash)
                </label>
                <input
                  type="text"
                  value={udtTokenId}
                  onChange={(e) => setUdtTokenId(e.target.value)}
                  placeholder="0x..."
                  className="w-full bg-gray-700 rounded px-3 py-2 text-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">
                  Recipient Address
                </label>
                <input
                  type="text"
                  value={udtRecipient}
                  onChange={(e) => setUdtRecipient(e.target.value)}
                  placeholder="ckt1..."
                  className="w-full bg-gray-700 rounded px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">
                  Amount (raw units)
                </label>
                <input
                  type="text"
                  value={udtAmount}
                  onChange={(e) => setUdtAmount(e.target.value)}
                  placeholder="1000000"
                  className="w-full bg-gray-700 rounded px-3 py-2 text-sm"
                />
              </div>

              <button
                onClick={handleUdtTransfer}
                disabled={isTransferring || !signer}
                className="w-full bg-purple-600 hover:bg-purple-700 disabled:bg-gray-600 px-4 py-2 rounded font-medium"
              >
                {isTransferring ? "Transferring..." : "Transfer UDT"}
              </button>

              {udtTxHash && (
                <div className="bg-green-900/50 rounded p-3">
                  <p className="text-sm text-green-400">Transfer successful!</p>
                  <p className="text-xs font-mono break-all mt-1">{udtTxHash}</p>
                </div>
              )}

              {udtError && (
                <div className="bg-red-900/50 rounded p-3">
                  <p className="text-sm text-red-400">{udtError}</p>
                </div>
              )}
            </div>

            <div className="bg-purple-900/20 rounded p-4 border border-purple-800">
              <h3 className="font-medium text-purple-400 mb-3">About UDT Transfers</h3>
              <p className="text-sm text-gray-300">
                This is a general utility for transferring xUDT tokens. In the loan flow,
                UDT transfers happen automatically:
              </p>
              <ul className="text-xs text-gray-400 mt-2 space-y-1 list-disc list-inside">
                <li>When borrower accepts offer → UDT goes to borrower</li>
                <li>When borrower repays → UDT goes to lender</li>
              </ul>
            </div>
          </div>
        </div>

        {/* Navigation */}
        <div className="mt-8 text-center">
          <a href="/loan-offer" className="text-yellow-400 hover:text-yellow-300 text-sm">
            &larr; Go to Loan Offer (Create/Accept offers)
          </a>
        </div>
      </div>
    </main>
  );
}

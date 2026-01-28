"use client";

import { useState } from "react";
import { useCcc, useSigner } from "@ckb-ccc/connector-react";
import { ccc } from "@ckb-ccc/connector-react";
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

  // Create Loan form state
  const [lenderAddress, setLenderAddress] = useState("");
  const [loanUdtTokenId, setLoanUdtTokenId] = useState("");
  const [loanUdtAmount, setLoanUdtAmount] = useState("");
  const [collateralAmount, setCollateralAmount] = useState("300");
  const [deadlineBlocks, setDeadlineBlocks] = useState("100");
  const [isLoading, setIsLoading] = useState(false);
  const [txHash, setTxHash] = useState("");
  const [error, setError] = useState("");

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

  // Create loan handler
  const handleCreateLoan = async () => {
    if (!signer || !client) {
      setError("Please connect your wallet first");
      return;
    }

    if (!lenderAddress || !loanUdtTokenId || !loanUdtAmount || !collateralAmount || !deadlineBlocks) {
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
        loanUdtTokenId,
        BigInt(loanUdtAmount),
        deadline,
        collateralShannons
      );

      setTxHash(hash);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to create loan");
    } finally {
      setIsLoading(false);
    }
  };

  // Repay loan handler - atomic repayment (send UDT to lender, get CKB back)
  const handleRepayLoan = async () => {
    if (!signer || !client) {
      setRepayError("Please connect your wallet first");
      return;
    }

    if (!repayTxHash) {
      setRepayError("Please provide the loan transaction hash");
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
        throw new Error("Loan cell not found. Make sure the transaction is confirmed.");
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
      setLiquidateError("Please provide the loan transaction hash");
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
        throw new Error("Loan cell not found. Make sure the transaction is confirmed.");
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
          <h1 className="text-3xl font-bold">Collateral Loan</h1>
          <ConnectWallet />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {/* Create Loan Section */}
          <div className="bg-gray-800 rounded-lg p-6">
            <h2 className="text-xl font-semibold mb-4">Create New Loan</h2>
            <p className="text-gray-400 text-sm mb-4">
              Lock CKB as collateral. Specify the UDT token and amount you need to
              repay to get your collateral back.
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
                  UDT Token ID (xUDT args)
                </label>
                <input
                  type="text"
                  value={loanUdtTokenId}
                  onChange={(e) => setLoanUdtTokenId(e.target.value)}
                  placeholder="0x..."
                  className="w-full bg-gray-700 rounded px-3 py-2 text-sm font-mono"
                />
                <p className="text-xs text-gray-400 mt-1">
                  The xUDT type script args identifying the loan token
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">
                  UDT Amount to Repay
                </label>
                <input
                  type="text"
                  value={loanUdtAmount}
                  onChange={(e) => setLoanUdtAmount(e.target.value)}
                  placeholder="1000000"
                  className="w-full bg-gray-700 rounded px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">
                  Collateral Amount (CKB)
                </label>
                <input
                  type="number"
                  value={collateralAmount}
                  onChange={(e) => setCollateralAmount(e.target.value)}
                  min="300"
                  className="w-full bg-gray-700 rounded px-3 py-2 text-sm"
                />
                <p className="text-xs text-gray-400 mt-1">
                  Minimum 300 CKB (for cell capacity)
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
              Atomic repayment: Send UDT to lender and get your CKB collateral back
              in a single transaction. You must have enough UDT balance.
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
        </div>

        {/* UDT Transfer Section */}
        <div className="mt-8 bg-gray-800 rounded-lg p-6">
          <h2 className="text-xl font-semibold mb-4">Transfer UDT (Loan Token)</h2>
          <p className="text-gray-400 text-sm mb-4">
            Transfer xUDT tokens between addresses. Use this for the lender to send
            loan tokens to the borrower initially.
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

            <div className="bg-gray-700/50 rounded p-4">
              <h3 className="font-medium text-purple-400 mb-3">Loan Flow (Atomic Repayment)</h3>
              <ol className="text-sm text-gray-300 space-y-2 list-decimal list-inside">
                <li>Borrower creates loan (locks CKB, specifies UDT terms)</li>
                <li>Lender sends UDT to borrower (the loan)</li>
                <li>Borrower uses UDT for their purpose</li>
                <li>Borrower repays atomically (UDT to lender + CKB back)</li>
              </ol>
              <p className="text-xs text-gray-400 mt-3">
                If borrower doesn&apos;t repay by deadline, lender can liquidate
                the CKB collateral.
              </p>
            </div>
          </div>
        </div>

        {/* Liquidate Section (for Lender) */}
        <div className="mt-8 bg-gray-800 rounded-lg p-6">
          <h2 className="text-xl font-semibold mb-4 text-red-400">Liquidate Loan (Lender Only)</h2>
          <p className="text-gray-400 text-sm mb-4">
            If the borrower hasn&apos;t repaid by the deadline, the lender can claim the
            CKB collateral. You must be the lender specified in the loan.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">
                  Loan Transaction Hash
                </label>
                <input
                  type="text"
                  value={liquidateTxHash}
                  onChange={(e) => setLiquidateTxHash(e.target.value)}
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
            </div>

            <div className="bg-red-900/20 rounded p-4 border border-red-800">
              <h3 className="font-medium text-red-400 mb-3">Requirements</h3>
              <ul className="text-sm text-gray-300 space-y-2 list-disc list-inside">
                <li>The deadline block must have passed</li>
                <li>You must be the lender specified in the loan</li>
                <li>You need at least one cell to prove your identity</li>
              </ul>
              <p className="text-xs text-gray-400 mt-3">
                The collateral will be sent to your address.
              </p>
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
                Lock CKB as collateral and specify the UDT token and amount
                required for repayment. Share the loan tx hash with the lender.
              </p>
            </div>
            <div>
              <h3 className="font-medium text-blue-400 mb-2">2. Atomic Repay</h3>
              <p className="text-gray-400">
                Repay atomically: your UDT goes to the lender and your CKB
                collateral comes back to you in a single transaction.
              </p>
            </div>
            <div>
              <h3 className="font-medium text-red-400 mb-2">3. Liquidate</h3>
              <p className="text-gray-400">
                If the borrower doesn&apos;t repay by the deadline, the lender
                can claim the CKB collateral.
              </p>
            </div>
          </div>
        </div>

        {/* Navigation */}
        <div className="mt-8 text-center">
          <a href="/loan-offer" className="text-yellow-400 hover:text-yellow-300 text-sm">
            &larr; Go to Loan Offer (Lender-first atomic lending)
          </a>
        </div>
      </div>
    </main>
  );
}

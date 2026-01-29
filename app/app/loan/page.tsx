"use client";

import { useState } from "react";
import { useCcc, useSigner } from "@ckb-ccc/connector-react";
import { bytesFrom } from "@ckb-ccc/connector-react";
import ConnectWallet from "../../components/ConnectWallet";
import { CollateralLoanContract } from "../../utils/collateralLoanContract";
import { LoanOfferContract, decodeLoanOffer } from "../../utils/loanOfferContract";
import { LoanIdCodec } from "../../utils/loanTypes";
import { getNetwork } from "../../utils/env";

export default function LoanPage() {
  const { client } = useCcc();
  const signer = useSigner();
  const network = getNetwork();

  // Tab state
  const [activeTab, setActiveTab] = useState<"lender" | "borrower">("lender");

  // === LENDER STATE ===
  // Create Offer
  const [offerUdtTokenId, setOfferUdtTokenId] = useState("");
  const [offerUdtAmount, setOfferUdtAmount] = useState("");
  const [offerInterestAmount, setOfferInterestAmount] = useState("");
  const [offerCollateralAmount, setOfferCollateralAmount] = useState("300");
  const [offerRepayDeadline, setOfferRepayDeadline] = useState("200");
  const [offerDeadline, setOfferDeadline] = useState("100");
  const [offerBorrowerAddress, setOfferBorrowerAddress] = useState("");
  const [isCreatingOffer, setIsCreatingOffer] = useState(false);
  const [createOfferTxHash, setCreateOfferTxHash] = useState("");
  const [createOfferError, setCreateOfferError] = useState("");

  // Cancel Offer
  const [cancelOfferTxHash, setCancelOfferTxHash] = useState("");
  const [cancelOfferIndex, setCancelOfferIndex] = useState("0");
  const [isCancellingOffer, setIsCancellingOffer] = useState(false);
  const [cancelResultTxHash, setCancelResultTxHash] = useState("");
  const [cancelOfferError, setCancelOfferError] = useState("");

  // Liquidate
  const [liquidateTxHash, setLiquidateTxHash] = useState("");
  const [liquidateIndex, setLiquidateIndex] = useState("0");
  const [isLiquidating, setIsLiquidating] = useState(false);
  const [liquidateResultTxHash, setLiquidateResultTxHash] = useState("");
  const [liquidateError, setLiquidateError] = useState("");

  // === BORROWER STATE ===
  // Accept Offer
  const [acceptOfferTxHash, setAcceptOfferTxHash] = useState("");
  const [acceptOfferIndex, setAcceptOfferIndex] = useState("0");
  const [isAcceptingOffer, setIsAcceptingOffer] = useState(false);
  const [acceptResultTxHash, setAcceptResultTxHash] = useState("");
  const [acceptOfferError, setAcceptOfferError] = useState("");

  // Repay Loan
  const [repayTxHash, setRepayTxHash] = useState("");
  const [repayIndex, setRepayIndex] = useState("0");
  const [isRepaying, setIsRepaying] = useState(false);
  const [repayResultTxHash, setRepayResultTxHash] = useState("");
  const [repayError, setRepayError] = useState("");

  // === HANDLERS ===

  // Create offer handler (Lender)
  const handleCreateOffer = async () => {
    if (!signer || !client) {
      setCreateOfferError("Please connect your wallet first");
      return;
    }
    if (!offerUdtTokenId || !offerUdtAmount || !offerCollateralAmount) {
      setCreateOfferError("Please fill in required fields");
      return;
    }

    setIsCreatingOffer(true);
    setCreateOfferError("");
    setCreateOfferTxHash("");

    try {
      const contract = new LoanOfferContract(network);
      const tipHeader = await client.getTipHeader();
      const currentBlock = BigInt(tipHeader.number);
      const repayDeadline = currentBlock + BigInt(offerRepayDeadline);
      const offerDeadlineBlock = currentBlock + BigInt(offerDeadline);
      const collateralShannons = BigInt(parseFloat(offerCollateralAmount) * 1e8);
      const interestAmt = offerInterestAmount ? BigInt(offerInterestAmount) : BigInt(0);

      const hash = await contract.createOffer(
        signer,
        offerUdtTokenId,
        BigInt(offerUdtAmount),
        interestAmt,
        collateralShannons,
        repayDeadline,
        offerDeadlineBlock,
        offerBorrowerAddress || undefined
      );
      setCreateOfferTxHash(hash);
    } catch (err: unknown) {
      setCreateOfferError(err instanceof Error ? err.message : "Failed to create offer");
    } finally {
      setIsCreatingOffer(false);
    }
  };

  // Cancel offer handler (Lender)
  const handleCancelOffer = async () => {
    if (!signer || !client) {
      setCancelOfferError("Please connect your wallet first");
      return;
    }
    if (!cancelOfferTxHash) {
      setCancelOfferError("Please provide the offer transaction hash");
      return;
    }

    setIsCancellingOffer(true);
    setCancelOfferError("");
    setCancelResultTxHash("");

    try {
      const contract = new LoanOfferContract(network);
      const offerOutPoint = {
        txHash: cancelOfferTxHash,
        index: parseInt(cancelOfferIndex),
      };

      const offerCell = await client.getCell(offerOutPoint);
      if (!offerCell) {
        throw new Error("Offer cell not found.");
      }

      const scriptArgs = offerCell.cellOutput.lock.args;
      const offerBytes = bytesFrom(scriptArgs).slice(35);
      const offer = decodeLoanOffer(offerBytes);

      const hash = await contract.cancelOffer(signer, offerOutPoint, offer);
      setCancelResultTxHash(hash);
    } catch (err: unknown) {
      setCancelOfferError(err instanceof Error ? err.message : "Failed to cancel offer");
    } finally {
      setIsCancellingOffer(false);
    }
  };

  // Liquidate handler (Lender)
  const handleLiquidate = async () => {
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

      const loanCell = await client.getCell(loanOutPoint);
      if (!loanCell) {
        throw new Error("Loan cell not found.");
      }

      const scriptArgs = loanCell.cellOutput.lock.args;
      const loanIdBytes = bytesFrom(scriptArgs).slice(35);
      const loanId = LoanIdCodec.decode(loanIdBytes);

      const hash = await contract.liquidateLoan(signer, loanOutPoint, loanId);
      setLiquidateResultTxHash(hash);
    } catch (err: unknown) {
      setLiquidateError(err instanceof Error ? err.message : "Failed to liquidate");
    } finally {
      setIsLiquidating(false);
    }
  };

  // Accept offer handler (Borrower)
  const handleAcceptOffer = async () => {
    if (!signer || !client) {
      setAcceptOfferError("Please connect your wallet first");
      return;
    }
    if (!acceptOfferTxHash) {
      setAcceptOfferError("Please provide the offer transaction hash");
      return;
    }

    setIsAcceptingOffer(true);
    setAcceptOfferError("");
    setAcceptResultTxHash("");

    try {
      const contract = new LoanOfferContract(network);
      const offerOutPoint = {
        txHash: acceptOfferTxHash,
        index: parseInt(acceptOfferIndex),
      };

      const offerCell = await client.getCell(offerOutPoint);
      if (!offerCell) {
        throw new Error("Offer cell not found. Make sure the transaction is confirmed.");
      }

      const scriptArgs = offerCell.cellOutput.lock.args;
      const offerBytes = bytesFrom(scriptArgs).slice(35);
      const offer = decodeLoanOffer(offerBytes);

      const hash = await contract.acceptOffer(signer, offerOutPoint, offer);
      setAcceptResultTxHash(hash);
    } catch (err: unknown) {
      setAcceptOfferError(err instanceof Error ? err.message : "Failed to accept offer");
    } finally {
      setIsAcceptingOffer(false);
    }
  };

  // Repay loan handler (Borrower)
  const handleRepay = async () => {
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
      const loanOutPoint = {
        txHash: repayTxHash,
        index: parseInt(repayIndex),
      };

      const loanCell = await client.getCell(loanOutPoint);
      if (!loanCell) {
        throw new Error("Loan cell not found.");
      }

      const scriptArgs = loanCell.cellOutput.lock.args;
      const loanIdBytes = bytesFrom(scriptArgs).slice(35);
      const loanId = LoanIdCodec.decode(loanIdBytes);

      const hash = await contract.repayLoan(signer, loanOutPoint, loanId);
      setRepayResultTxHash(hash);
    } catch (err: unknown) {
      setRepayError(err instanceof Error ? err.message : "Failed to repay");
    } finally {
      setIsRepaying(false);
    }
  };

  return (
    <main className="min-h-screen bg-gray-900 text-white p-8">
      <div className="max-w-4xl mx-auto">
        <div className="flex justify-between items-center mb-8">
          <div>
            <h1 className="text-3xl font-bold">CKB Collateral Loan Demo</h1>
            <p className="text-gray-400 text-sm mt-1">Atomic lending without multisig</p>
          </div>
          <ConnectWallet />
        </div>

        {/* How It Works */}
        <div className="bg-gray-800 rounded-lg p-6 mb-8">
          <h2 className="text-xl font-semibold mb-4">How It Works</h2>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-sm">
            <div className="bg-yellow-900/30 rounded p-3 border border-yellow-800">
              <h3 className="font-medium text-yellow-400 mb-1">1. Create Offer</h3>
              <p className="text-gray-400 text-xs">Lender locks UDT tokens with loan terms</p>
            </div>
            <div className="bg-green-900/30 rounded p-3 border border-green-800">
              <h3 className="font-medium text-green-400 mb-1">2. Accept Offer</h3>
              <p className="text-gray-400 text-xs">Borrower gets UDT + locks CKB collateral</p>
            </div>
            <div className="bg-blue-900/30 rounded p-3 border border-blue-800">
              <h3 className="font-medium text-blue-400 mb-1">3. Repay Loan</h3>
              <p className="text-gray-400 text-xs">Borrower returns UDT + gets CKB back</p>
            </div>
            <div className="bg-red-900/30 rounded p-3 border border-red-800">
              <h3 className="font-medium text-red-400 mb-1">4. Liquidate</h3>
              <p className="text-gray-400 text-xs">Lender claims CKB if deadline passes</p>
            </div>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex mb-6 bg-gray-800 rounded-lg p-1">
          <button
            onClick={() => setActiveTab("lender")}
            className={`flex-1 py-3 px-4 rounded-md font-medium transition-colors ${
              activeTab === "lender"
                ? "bg-yellow-600 text-white"
                : "text-gray-400 hover:text-white"
            }`}
          >
            Lender
          </button>
          <button
            onClick={() => setActiveTab("borrower")}
            className={`flex-1 py-3 px-4 rounded-md font-medium transition-colors ${
              activeTab === "borrower"
                ? "bg-green-600 text-white"
                : "text-gray-400 hover:text-white"
            }`}
          >
            Borrower
          </button>
        </div>

        {/* LENDER TAB */}
        {activeTab === "lender" && (
          <div className="space-y-6">
            {/* Create Offer */}
            <div className="bg-gray-800 rounded-lg p-6">
              <h2 className="text-xl font-semibold mb-4 text-yellow-400">Create Loan Offer</h2>
              <p className="text-gray-400 text-sm mb-4">
                Lock your UDT tokens to create a loan offer. Specify the terms borrowers must meet.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1">UDT Token ID *</label>
                  <input
                    type="text"
                    value={offerUdtTokenId}
                    onChange={(e) => setOfferUdtTokenId(e.target.value)}
                    placeholder="0x..."
                    className="w-full bg-gray-700 rounded px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Loan Amount (UDT) *</label>
                  <input
                    type="text"
                    value={offerUdtAmount}
                    onChange={(e) => setOfferUdtAmount(e.target.value)}
                    placeholder="1000000"
                    className="w-full bg-gray-700 rounded px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Interest Amount (UDT)</label>
                  <input
                    type="text"
                    value={offerInterestAmount}
                    onChange={(e) => setOfferInterestAmount(e.target.value)}
                    placeholder="100000"
                    className="w-full bg-gray-700 rounded px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Required Collateral (CKB) *</label>
                  <input
                    type="number"
                    value={offerCollateralAmount}
                    onChange={(e) => setOfferCollateralAmount(e.target.value)}
                    min="300"
                    className="w-full bg-gray-700 rounded px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Repay Deadline (blocks)</label>
                  <input
                    type="number"
                    value={offerRepayDeadline}
                    onChange={(e) => setOfferRepayDeadline(e.target.value)}
                    min="1"
                    className="w-full bg-gray-700 rounded px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Offer Deadline (blocks)</label>
                  <input
                    type="number"
                    value={offerDeadline}
                    onChange={(e) => setOfferDeadline(e.target.value)}
                    min="1"
                    className="w-full bg-gray-700 rounded px-3 py-2 text-sm"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-sm font-medium mb-1">Specific Borrower (optional)</label>
                  <input
                    type="text"
                    value={offerBorrowerAddress}
                    onChange={(e) => setOfferBorrowerAddress(e.target.value)}
                    placeholder="ckt1... (leave empty for open offer)"
                    className="w-full bg-gray-700 rounded px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <button
                onClick={handleCreateOffer}
                disabled={isCreatingOffer || !signer}
                className="mt-4 w-full bg-yellow-600 hover:bg-yellow-700 disabled:bg-gray-600 px-4 py-2 rounded font-medium"
              >
                {isCreatingOffer ? "Creating..." : "Create Offer"}
              </button>

              {createOfferTxHash && (
                <div className="mt-3 bg-green-900/50 rounded p-3">
                  <p className="text-sm text-green-400">Offer created!</p>
                  <p className="text-xs font-mono break-all mt-1">{createOfferTxHash}</p>
                </div>
              )}
              {createOfferError && (
                <div className="mt-3 bg-red-900/50 rounded p-3">
                  <p className="text-sm text-red-400">{createOfferError}</p>
                </div>
              )}
            </div>

            {/* Cancel Offer & Liquidate - side by side */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Cancel Offer */}
              <div className="bg-gray-800 rounded-lg p-6">
                <h2 className="text-lg font-semibold mb-3 text-orange-400">Cancel Offer</h2>
                <p className="text-gray-400 text-xs mb-4">
                  Reclaim your UDT if no one accepts by the offer deadline.
                </p>

                <div className="space-y-3">
                  <div>
                    <label className="block text-sm font-medium mb-1">Offer Tx Hash</label>
                    <input
                      type="text"
                      value={cancelOfferTxHash}
                      onChange={(e) => setCancelOfferTxHash(e.target.value)}
                      placeholder="0x..."
                      className="w-full bg-gray-700 rounded px-3 py-2 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Output Index</label>
                    <input
                      type="number"
                      value={cancelOfferIndex}
                      onChange={(e) => setCancelOfferIndex(e.target.value)}
                      min="0"
                      className="w-full bg-gray-700 rounded px-3 py-2 text-sm"
                    />
                  </div>
                  <button
                    onClick={handleCancelOffer}
                    disabled={isCancellingOffer || !signer}
                    className="w-full bg-orange-600 hover:bg-orange-700 disabled:bg-gray-600 px-4 py-2 rounded font-medium"
                  >
                    {isCancellingOffer ? "Cancelling..." : "Cancel Offer"}
                  </button>

                  {cancelResultTxHash && (
                    <div className="bg-green-900/50 rounded p-3">
                      <p className="text-sm text-green-400">Offer cancelled!</p>
                      <p className="text-xs font-mono break-all mt-1">{cancelResultTxHash}</p>
                    </div>
                  )}
                  {cancelOfferError && (
                    <div className="bg-red-900/50 rounded p-3">
                      <p className="text-sm text-red-400">{cancelOfferError}</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Liquidate */}
              <div className="bg-gray-800 rounded-lg p-6">
                <h2 className="text-lg font-semibold mb-3 text-red-400">Liquidate Loan</h2>
                <p className="text-gray-400 text-xs mb-4">
                  Claim CKB collateral if borrower misses repay deadline.
                </p>

                <div className="space-y-3">
                  <div>
                    <label className="block text-sm font-medium mb-1">Loan Tx Hash</label>
                    <input
                      type="text"
                      value={liquidateTxHash}
                      onChange={(e) => setLiquidateTxHash(e.target.value)}
                      placeholder="0x..."
                      className="w-full bg-gray-700 rounded px-3 py-2 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Output Index</label>
                    <input
                      type="number"
                      value={liquidateIndex}
                      onChange={(e) => setLiquidateIndex(e.target.value)}
                      min="0"
                      className="w-full bg-gray-700 rounded px-3 py-2 text-sm"
                    />
                  </div>
                  <button
                    onClick={handleLiquidate}
                    disabled={isLiquidating || !signer}
                    className="w-full bg-red-600 hover:bg-red-700 disabled:bg-gray-600 px-4 py-2 rounded font-medium"
                  >
                    {isLiquidating ? "Liquidating..." : "Liquidate"}
                  </button>

                  {liquidateResultTxHash && (
                    <div className="bg-green-900/50 rounded p-3">
                      <p className="text-sm text-green-400">Loan liquidated!</p>
                      <p className="text-xs font-mono break-all mt-1">{liquidateResultTxHash}</p>
                    </div>
                  )}
                  {liquidateError && (
                    <div className="bg-red-900/50 rounded p-3">
                      <p className="text-sm text-red-400">{liquidateError}</p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
        {/* BORROWER TAB */}
        {activeTab === "borrower" && (
          <div className="space-y-6">
            {/* Accept Offer */}
            <div className="bg-gray-800 rounded-lg p-6">
              <h2 className="text-xl font-semibold mb-4 text-green-400">Accept Loan Offer</h2>
              <p className="text-gray-400 text-sm mb-4">
                Accept an offer atomically: receive UDT and lock your CKB collateral in one transaction.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1">Offer Tx Hash</label>
                  <input
                    type="text"
                    value={acceptOfferTxHash}
                    onChange={(e) => setAcceptOfferTxHash(e.target.value)}
                    placeholder="0x..."
                    className="w-full bg-gray-700 rounded px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Output Index</label>
                  <input
                    type="number"
                    value={acceptOfferIndex}
                    onChange={(e) => setAcceptOfferIndex(e.target.value)}
                    min="0"
                    className="w-full bg-gray-700 rounded px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <button
                onClick={handleAcceptOffer}
                disabled={isAcceptingOffer || !signer}
                className="mt-4 w-full bg-green-600 hover:bg-green-700 disabled:bg-gray-600 px-4 py-2 rounded font-medium"
              >
                {isAcceptingOffer ? "Accepting..." : "Accept Offer"}
              </button>

              {acceptResultTxHash && (
                <div className="mt-3 bg-green-900/50 rounded p-3">
                  <p className="text-sm text-green-400">Offer accepted! Loan is now active.</p>
                  <p className="text-xs font-mono break-all mt-1">{acceptResultTxHash}</p>
                  <p className="text-xs text-gray-400 mt-2">
                    The collateral cell is at output index 0 of this transaction.
                  </p>
                </div>
              )}
              {acceptOfferError && (
                <div className="mt-3 bg-red-900/50 rounded p-3">
                  <p className="text-sm text-red-400">{acceptOfferError}</p>
                </div>
              )}

              <div className="mt-4 bg-green-900/20 rounded p-3 border border-green-800">
                <p className="text-xs text-green-300">
                  This is atomic: you receive UDT and lock CKB in one transaction.
                  The offer terms are enforced by the smart contract.
                </p>
              </div>
            </div>

            {/* Repay Loan */}
            <div className="bg-gray-800 rounded-lg p-6">
              <h2 className="text-xl font-semibold mb-4 text-blue-400">Repay Loan</h2>
              <p className="text-gray-400 text-sm mb-4">
                Repay atomically: send UDT (principal + interest) to lender and get your CKB collateral back.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium mb-1">Loan Tx Hash</label>
                  <input
                    type="text"
                    value={repayTxHash}
                    onChange={(e) => setRepayTxHash(e.target.value)}
                    placeholder="0x..."
                    className="w-full bg-gray-700 rounded px-3 py-2 text-sm font-mono"
                  />
                  <p className="text-xs text-gray-400 mt-1">
                    The tx hash from when you accepted the offer (collateral cell)
                  </p>
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">Output Index</label>
                  <input
                    type="number"
                    value={repayIndex}
                    onChange={(e) => setRepayIndex(e.target.value)}
                    min="0"
                    className="w-full bg-gray-700 rounded px-3 py-2 text-sm"
                  />
                  <p className="text-xs text-gray-400 mt-1">
                    Usually 0 (the collateral cell)
                  </p>
                </div>
              </div>

              <button
                onClick={handleRepay}
                disabled={isRepaying || !signer}
                className="mt-4 w-full bg-blue-600 hover:bg-blue-700 disabled:bg-gray-600 px-4 py-2 rounded font-medium"
              >
                {isRepaying ? "Repaying..." : "Repay Loan"}
              </button>

              {repayResultTxHash && (
                <div className="mt-3 bg-green-900/50 rounded p-3">
                  <p className="text-sm text-green-400">Loan repaid! Collateral returned.</p>
                  <p className="text-xs font-mono break-all mt-1">{repayResultTxHash}</p>
                </div>
              )}
              {repayError && (
                <div className="mt-3 bg-red-900/50 rounded p-3">
                  <p className="text-sm text-red-400">{repayError}</p>
                </div>
              )}

              <div className="mt-4 bg-blue-900/20 rounded p-3 border border-blue-800">
                <p className="text-xs text-blue-300">
                  Make sure you have enough UDT to repay the full amount (principal + interest).
                  The contract will verify the correct amount is sent to the lender.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

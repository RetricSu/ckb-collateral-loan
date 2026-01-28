"use client";

import { useState } from "react";
import { useCcc, useSigner } from "@ckb-ccc/connector-react";
import { bytesFrom } from "@ckb-ccc/connector-react";
import ConnectWallet from "../../components/ConnectWallet";
import { LoanOfferContract, decodeLoanOffer } from "../../utils/loanOfferContract";
import { getNetwork } from "../../utils/env";

export default function LoanOfferPage() {
  const { client } = useCcc();
  const signer = useSigner();
  const network = getNetwork();

  // Create Offer state (Lender)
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

  // Accept Offer state (Borrower)
  const [acceptOfferTxHash, setAcceptOfferTxHash] = useState("");
  const [acceptOfferIndex, setAcceptOfferIndex] = useState("0");
  const [isAcceptingOffer, setIsAcceptingOffer] = useState(false);
  const [acceptResultTxHash, setAcceptResultTxHash] = useState("");
  const [acceptOfferError, setAcceptOfferError] = useState("");

  // Cancel Offer state (Lender)
  const [cancelOfferTxHash, setCancelOfferTxHash] = useState("");
  const [cancelOfferIndex, setCancelOfferIndex] = useState("0");
  const [isCancellingOffer, setIsCancellingOffer] = useState(false);
  const [cancelResultTxHash, setCancelResultTxHash] = useState("");
  const [cancelOfferError, setCancelOfferError] = useState("");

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

      // Fetch the offer cell to get parameters
      const offerCell = await client.getCell(offerOutPoint);
      if (!offerCell) {
        throw new Error("Offer cell not found. Make sure the transaction is confirmed.");
      }

      // Decode offer from script args (skip 2 + 32 + 1 = 35 bytes header)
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

  return (
    <main className="min-h-screen bg-gray-900 text-white p-8">
      <div className="max-w-4xl mx-auto">
        <div className="flex justify-between items-center mb-8">
          <div>
            <h1 className="text-3xl font-bold">Loan Offer</h1>
            <p className="text-gray-400 text-sm mt-1">Lender-first atomic lending</p>
          </div>
          <ConnectWallet />
        </div>

        {/* How It Works */}
        <div className="bg-gray-800 rounded-lg p-6 mb-8">
          <h2 className="text-xl font-semibold mb-4">How It Works</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-sm">
            <div>
              <h3 className="font-medium text-yellow-400 mb-2">1. Create Offer (Lender)</h3>
              <p className="text-gray-400">
                Lock your UDT tokens and specify loan terms: interest, collateral
                required, and deadlines.
              </p>
            </div>
            <div>
              <h3 className="font-medium text-green-400 mb-2">2. Accept Offer (Borrower)</h3>
              <p className="text-gray-400">
                Accept atomically: receive UDT and lock CKB collateral in one
                transaction. No trust required.
              </p>
            </div>
            <div>
              <h3 className="font-medium text-red-400 mb-2">3. Cancel Offer (Lender)</h3>
              <p className="text-gray-400">
                If no one accepts by the offer deadline, reclaim your UDT tokens.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {/* Create Offer Section */}
          <div className="bg-gray-800 rounded-lg p-6">
            <h2 className="text-xl font-semibold mb-4 text-yellow-400">Create Loan Offer</h2>
            <p className="text-gray-400 text-sm mb-4">
              Lock UDT tokens to create a loan offer. Specify the terms borrowers must meet.
            </p>

            <div className="space-y-4">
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
                <p className="text-xs text-gray-400 mt-1">Borrower repays: loan + interest</p>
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

              <div className="grid grid-cols-2 gap-4">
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
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">Specific Borrower (optional)</label>
                <input
                  type="text"
                  value={offerBorrowerAddress}
                  onChange={(e) => setOfferBorrowerAddress(e.target.value)}
                  placeholder="ckt1... (leave empty for open offer)"
                  className="w-full bg-gray-700 rounded px-3 py-2 text-sm"
                />
              </div>

              <button
                onClick={handleCreateOffer}
                disabled={isCreatingOffer || !signer}
                className="w-full bg-yellow-600 hover:bg-yellow-700 disabled:bg-gray-600 px-4 py-2 rounded font-medium"
              >
                {isCreatingOffer ? "Creating..." : "Create Offer"}
              </button>

              {createOfferTxHash && (
                <div className="bg-green-900/50 rounded p-3">
                  <p className="text-sm text-green-400">Offer created!</p>
                  <p className="text-xs font-mono break-all mt-1">{createOfferTxHash}</p>
                </div>
              )}

              {createOfferError && (
                <div className="bg-red-900/50 rounded p-3">
                  <p className="text-sm text-red-400">{createOfferError}</p>
                </div>
              )}
            </div>
          </div>

          {/* Accept Offer Section */}
          <div className="bg-gray-800 rounded-lg p-6">
            <h2 className="text-xl font-semibold mb-4 text-green-400">Accept Loan Offer</h2>
            <p className="text-gray-400 text-sm mb-4">
              Accept an offer atomically: receive UDT and lock your CKB collateral.
            </p>

            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">Offer Transaction Hash</label>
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

              <button
                onClick={handleAcceptOffer}
                disabled={isAcceptingOffer || !signer}
                className="w-full bg-green-600 hover:bg-green-700 disabled:bg-gray-600 px-4 py-2 rounded font-medium"
              >
                {isAcceptingOffer ? "Accepting..." : "Accept Offer"}
              </button>

              {acceptResultTxHash && (
                <div className="bg-green-900/50 rounded p-3">
                  <p className="text-sm text-green-400">Offer accepted!</p>
                  <p className="text-xs font-mono break-all mt-1">{acceptResultTxHash}</p>
                </div>
              )}

              {acceptOfferError && (
                <div className="bg-red-900/50 rounded p-3">
                  <p className="text-sm text-red-400">{acceptOfferError}</p>
                </div>
              )}

              <div className="bg-green-900/30 rounded p-3 border border-green-800">
                <p className="text-xs text-green-300">
                  This is atomic: you receive UDT and lock CKB in one transaction.
                  The offer terms are enforced by the smart contract.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Cancel Offer Section */}
        <div className="mt-8 bg-gray-800 rounded-lg p-6">
          <h2 className="text-xl font-semibold mb-4 text-red-400">Cancel Offer (Lender)</h2>
          <p className="text-gray-400 text-sm mb-4">
            If no one accepts your offer by the deadline, reclaim your UDT tokens.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">Offer Transaction Hash</label>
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
                className="w-full bg-red-600 hover:bg-red-700 disabled:bg-gray-600 px-4 py-2 rounded font-medium"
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

            <div className="bg-red-900/20 rounded p-4 border border-red-800">
              <h3 className="font-medium text-red-400 mb-3">Requirements</h3>
              <ul className="text-sm text-gray-300 space-y-2 list-disc list-inside">
                <li>The offer deadline must have passed</li>
                <li>You must be the original lender</li>
                <li>The offer must not have been accepted</li>
              </ul>
            </div>
          </div>
        </div>

        {/* Navigation */}
        <div className="mt-8 text-center">
          <a href="/loan" className="text-blue-400 hover:text-blue-300 text-sm">
            Go to Collateral Loan (Repay/Liquidate) &rarr;
          </a>
        </div>
      </div>
    </main>
  );
}

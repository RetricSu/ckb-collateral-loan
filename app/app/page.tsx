"use client"

import Image from "next/image";
import Link from "next/link";
import ConnectWallet from "@/components/ConnectWallet";
import scriptsJson from "@/deployment/scripts.json";
import { getNetwork } from "@/utils/env";

export default function Home() {
  const hasDeployedContracts =
    Object.keys(scriptsJson[getNetwork()] || {}).length > 0

  return (
    <div className="min-h-screen p-8 pb-20 sm:p-12 font-[family-name:var(--font-geist-sans)]">
      {/* Header */}
      <header className="max-w-4xl mx-auto mb-12">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-4">
            <Image
              className="dark:invert"
              src="/ccc-logo.svg"
              alt="CCC logo"
              width={50}
              height={50}
              priority
            />
            <h1 className="text-2xl sm:text-3xl font-bold">
              CKB Collateral Loan
            </h1>
          </div>
          <ConnectWallet />
        </div>
      </header>

      <main className="max-w-4xl mx-auto space-y-12">
        {/* Hero Section */}
        <section className="text-center py-8">
          <h2 className="text-4xl font-bold mb-4">
            Trustless Collateral Loans on CKB
          </h2>
          <p className="text-xl text-gray-600 dark:text-gray-400 mb-8">
            Atomic lending without multisig. Lenders create offers, borrowers accept atomically.
            All transactions are trustless and enforced by smart contracts.
          </p>
          <Link
            href="/loan"
            className="inline-block bg-green-600 hover:bg-green-700 text-white px-8 py-4 rounded-lg text-lg font-semibold transition-colors"
          >
            Launch App
          </Link>
        </section>

        {/* How It Works */}
        <section className="space-y-4">
          <h3 className="text-xl font-semibold flex items-center gap-2">
            <span className="text-2xl">🔄</span> How It Works
          </h3>
          <div className="grid sm:grid-cols-4 gap-4">
            <div className="border border-gray-200 dark:border-gray-700 rounded-lg p-5 bg-white/50 dark:bg-gray-800/50">
              <div className="text-3xl mb-3">1️⃣</div>
              <h4 className="font-medium mb-2">Create Offer</h4>
              <p className="text-sm text-gray-600 dark:text-gray-400">
                Lender locks UDT tokens with loan terms (interest, collateral, deadline).
              </p>
            </div>
            <div className="border border-gray-200 dark:border-gray-700 rounded-lg p-5 bg-white/50 dark:bg-gray-800/50">
              <div className="text-3xl mb-3">2️⃣</div>
              <h4 className="font-medium mb-2">Accept Offer</h4>
              <p className="text-sm text-gray-600 dark:text-gray-400">
                Borrower accepts atomically: receives UDT and locks CKB collateral.
              </p>
            </div>
            <div className="border border-gray-200 dark:border-gray-700 rounded-lg p-5 bg-white/50 dark:bg-gray-800/50">
              <div className="text-3xl mb-3">3️⃣</div>
              <h4 className="font-medium mb-2">Repay</h4>
              <p className="text-sm text-gray-600 dark:text-gray-400">
                Borrower repays UDT (principal + interest) to get CKB collateral back.
              </p>
            </div>
            <div className="border border-gray-200 dark:border-gray-700 rounded-lg p-5 bg-white/50 dark:bg-gray-800/50">
              <div className="text-3xl mb-3">4️⃣</div>
              <h4 className="font-medium mb-2">Liquidate</h4>
              <p className="text-sm text-gray-600 dark:text-gray-400">
                If borrower defaults, lender claims CKB collateral after deadline.
              </p>
            </div>
          </div>
        </section>

        {/* Contract Info Section */}
        <section className="space-y-4">
          <h3 className="text-xl font-semibold flex items-center gap-2">
            <span className="text-2xl">📜</span> Deployed Contracts ({getNetwork()})
          </h3>
          <div className="grid gap-4">
           <div className="border border-gray-200 dark:border-gray-700 rounded-lg p-5 bg-white/50 dark:bg-gray-800/50">
            {hasDeployedContracts ? (
              <div className="space-y-3">
                <div>
                  <span className="text-green-600 dark:text-green-400">
                    {Object.keys(scriptsJson[getNetwork()] || {}).length} contract(s) deployed
                  </span>
                  <div>
                    {(Object.entries(scriptsJson[getNetwork()] || {}) as [string, { codeHash: string; hashType: string }][]).map(
                      ([name, info]) => (
                        <div
                          key={name}
                          className="mt-2 p-3 bg-black/[.05] dark:bg-white/[.06] rounded"
                        >
                          <h4 className="font-medium">{name}</h4>
                          <p className="text-sm break-all">
                            <strong>Code Hash:</strong> {info.codeHash}
                          </p>
                          <p className="text-sm break-all">
                            <strong>Hash Type:</strong> {info.hashType}
                          </p>
                        </div>
                      )
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-gray-600 dark:text-gray-400">
                <p>No contracts deployed yet. Run the following to deploy:</p>
                <code className="block mt-2 p-3 bg-black/[.05] dark:bg-white/[.06] rounded text-sm">
                  pnpm run deploy -- --network {getNetwork()}
                </code>
              </div>
            )}
          </div>
          </div>
        </section>

        {/* Resources */}
        <section className="space-y-4">
          <h3 className="text-xl font-semibold flex items-center gap-2">
            <span className="text-2xl">📚</span> Resources
          </h3>
          <div className="flex flex-wrap gap-3">
            <a
              href="https://nervosnetwork.github.io/ckb-js-vm/"
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
            >
              📖 The Little Book of ckb-js-vm
            </a>
            <a
              href="https://docs.nervos.org/docs/script/js/js-quick-start"
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
            >
              📘 CKB JS Quick Start
            </a>
            <a
              href="https://docs.ckbccc.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
            >
              📗 CCC Documentation
            </a>
            <a
              href="https://github.com/nervosnetwork/ckb-js-vm"
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
            >
              🔧 ckb-js-vm GitHub
            </a>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="max-w-4xl mx-auto mt-16 pt-8 border-t border-gray-200 dark:border-gray-700">
        <div className="flex gap-6 flex-wrap items-center justify-center">
          <a
            className="flex items-center gap-2 hover:underline hover:underline-offset-4"
            href="https://github.com/ckb-devrel/ccc"
            target="_blank"
            rel="noopener noreferrer"
          >
            <Image
              aria-hidden
              src="/github.svg"
              alt="github icon"
              width={16}
              height={16}
            />
            GitHub
          </a>
          <a
            className="flex items-center gap-2 hover:underline hover:underline-offset-4"
            href="https://app.ckbccc.com"
            target="_blank"
            rel="noopener noreferrer"
          >
            <Image
              aria-hidden
              src="/window.svg"
              alt="Window icon"
              width={16}
              height={16}
            />
            Examples
          </a>
          <a
            className="flex items-center gap-2 hover:underline hover:underline-offset-4"
            href="https://x.com/CKBDevrel"
            target="_blank"
            rel="noopener noreferrer"
          >
            <Image
              aria-hidden
              src="/x-logo.svg"
              alt="x icon"
              width={16}
              height={16}
            />
            Follow us →
          </a>
        </div>
      </footer>
    </div>
  );
}

---
title: Use Signer for Wallet Operations
impact: HIGH
impactDescription: Required for signing transactions
tags: wallet, signer, signing
---

## Use Signer for Wallet Operations

Use `ccc.useSigner()` hook to access the signer interface for getting addresses, balances, and signing transactions.

**Use Case:**

Access wallet signer to get address, balance, and sign transactions.

**Incorrect (accessing wallet directly):**

```typescript
// Bad: Trying to sign without signer
const { wallet } = ccc.useCcc();
const address = wallet.address; // Wrong - wallet doesn't have address directly
```

**Correct (using signer hook):**

```tsx
"use client";

import { ccc } from "@ckb-ccc/connector-react";
import { useEffect, useState } from "react";

function WalletInfo() {
  const signer = ccc.useSigner();
  const [address, setAddress] = useState<string>("");
  const [balance, setBalance] = useState<bigint>(0n);

  useEffect(() => {
    if (!signer) return;

    const fetchWalletInfo = async () => {
      // Get recommended address (CKB address format)
      const addr = await signer.getRecommendedAddress();
      setAddress(addr);

      // Get total balance across all addresses
      const bal = await signer.getBalance();
      setBalance(bal);
    };

    fetchWalletInfo();
  }, [signer]);

  if (!signer) {
    return <div>Please connect wallet</div>;
  }

  return (
    <div>
      <p>Address: {address}</p>
      <p>Balance: {ccc.fixedPointToString(balance)} CKB</p>
    </div>
  );
}

// Sign and send transaction example
async function sendTransaction(signer: ccc.Signer, tx: ccc.Transaction) {
  // Complete transaction inputs (add capacity inputs if needed)
  await tx.completeInputsByCapacity(signer);
  
  // Complete fee payment
  await tx.completeFeeBy(signer);

  // Sign and send
  const txHash = await signer.sendTransaction(tx);
  console.log("Transaction sent:", txHash);
  
  return txHash;
}
```

## Key Points

- `ccc.useSigner()` returns `Signer | undefined`
- Always check if signer exists before using
- `getRecommendedAddress()` returns CKB format address
- `getBalance()` returns total CKBytes in shannon (1 CKB = 10^8 shannon)
- Use `ccc.fixedPointToString()` to format balance for display
- `sendTransaction()` handles signing internally

Reference: [CCC Signer API](https://docs.ckbccc.com/)

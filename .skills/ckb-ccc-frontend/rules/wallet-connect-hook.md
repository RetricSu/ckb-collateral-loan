---
title: Wallet Connection with useCcc Hook
impact: HIGH
impactDescription: Required for user wallet interaction
tags: wallet, hook, connection
---

## Wallet Connection with useCcc Hook

Use `ccc.useCcc()` hook to access wallet connection functionality. This provides the `open` function to show wallet modal and `wallet` object with connection status.

**Use Case:**

Create a connect wallet button and display connected wallet info.

**Incorrect (manual wallet handling):**

```typescript
// Bad: Manual wallet state management
const [wallet, setWallet] = useState(null);
const [isConnecting, setIsConnecting] = useState(false);

const connectWallet = async () => {
  // Complex manual wallet detection and connection
};
```

**Correct (using CCC hook):**

```tsx
"use client";

import React, { useEffect, useState } from "react";
import { ccc } from "@ckb-ccc/connector-react";

const ConnectWallet: React.FC = () => {
  const { open, wallet } = ccc.useCcc();
  const [balance, setBalance] = useState<string>("");
  const [address, setAddress] = useState<string>("");
  const signer = ccc.useSigner();

  useEffect(() => {
    if (!signer) return;

    // Fetch address
    (async () => {
      const addr = await signer.getRecommendedAddress();
      setAddress(addr);
    })();

    // Fetch balance
    (async () => {
      const capacity = await signer.getBalance();
      setBalance(ccc.fixedPointToString(capacity));
    })();
  }, [signer]);

  if (!wallet) {
    return (
      <button onClick={open}>
        Connect Wallet
      </button>
    );
  }

  return (
    <div onClick={open}>
      <img src={wallet.icon} alt="wallet" />
      <span>{balance} CKB</span>
      <span>{address.slice(0, 10)}...{address.slice(-6)}</span>
    </div>
  );
};

export default ConnectWallet;
```

## Key Points

- `ccc.useCcc()` returns `{ open, wallet, client, ... }`
- `open()` shows the wallet connection modal
- `wallet` is null when disconnected, populated when connected
- `wallet.icon` provides the wallet's logo for display
- CCC supports JoyID, MetaMask, UniSat, OKX, and more wallets
- Users can switch wallets by clicking when already connected

Reference: [CCC Wallet Connection](https://docs.ckbccc.com/)

---
title: Configure CCC Provider
impact: CRITICAL
impactDescription: Required for wallet and client access
tags: provider, react, setup
---

## Configure CCC Provider

Wrap your React/Next.js app with CCC Provider to enable wallet connection and CKB client access throughout your components.

**Use Case:**

Set up CCC context in your app for wallet and blockchain interactions.

**Incorrect (no provider setup):**

```typescript
// Bad: Components can't access CKB client or wallet
export default function App({ children }) {
  return <div>{children}</div>;
}
```

**Correct (proper provider setup):**

```tsx
// app/layoutProvider.tsx
"use client";

import { buildClient } from "@/utils/ckbClient";
import { getNetwork } from "@/utils/env";
import { ccc } from "@ckb-ccc/connector-react";
import { CSSProperties } from "react";
import React from "react";

export function LayoutProvider({ children }: { children: React.ReactNode }) {
  // Memoize client to avoid recreating on each render
  const defaultClient = React.useMemo(() => {
    return buildClient(getNetwork());
  }, []);

  return (
    <ccc.Provider
      connectorProps={{
        style: {
          "--background": "#232323",
          "--divider": "rgba(255, 255, 255, 0.1)",
          "--btn-primary": "#2D2F2F",
          "--btn-primary-hover": "#515151",
          "--btn-secondary": "#2D2F2F",
          "--btn-secondary-hover": "#515151",
          "--icon-primary": "#FFFFFF",
          "--icon-secondary": "rgba(255, 255, 255, 0.6)",
          color: "#ffffff",
          "--tip-color": "#666",
        } as CSSProperties,
      }}
      defaultClient={defaultClient}
      clientOptions={[
        {
          name: "CKB " + getNetwork(),
          client: buildClient(getNetwork()),
        },
      ]}
    >
      {children}
    </ccc.Provider>
  );
}
```

```tsx
// app/layout.tsx
import { LayoutProvider } from "./layoutProvider";

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <LayoutProvider>{children}</LayoutProvider>
      </body>
    </html>
  );
}
```

## Key Points

- Use `"use client"` directive for client-side provider
- Memoize client creation with `React.useMemo`
- `defaultClient` is used for all CKB operations
- `clientOptions` allows switching between networks in UI
- `connectorProps.style` customizes wallet modal appearance
- Provider must wrap all components that use CCC hooks

Reference: [CCC React Integration](https://docs.ckbccc.com/)

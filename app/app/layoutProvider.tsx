/* eslint-disable*/
"use client";

import { buildClient } from "@/utils/ckbClient";
import { getNetwork } from "@/utils/env";
import { ccc } from "@ckb-ccc/connector-react";
import { CSSProperties } from "react";
import React from "react";

export function LayoutProvider({ children }: { children: React.ReactNode }) {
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
                    name: "CKB Devnet",
                    client: buildClient("devnet"),
                },
                {
                  name: "CKB Testnet",
                  client: buildClient("testnet"),
                },
                {
                  name: "CKB Mainnet",
                  client: buildClient("mainnet"),
                },
            ]}
        >
            {children}
        </ccc.Provider>
    );
}

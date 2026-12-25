"use client";

import { useConnectedWallet } from "@solana/kit-plugin-wallet/react";
import { useAppClient } from "../../lib/client-provider";

export function useConnectedWalletAddress(): string | null {
  const client = useAppClient();
  const connected = useConnectedWallet(client);
  return connected?.account.address ? String(connected.account.address) : null;
}

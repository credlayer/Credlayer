"use client";

import { useState } from "react";
import {
  address,
  formatDecimalFixedPoint,
  lamportsToSol,
} from "@solana/kit";
import { Copy, LogOut, WalletCards } from "lucide-react";
import { toast } from "sonner";
import { useConsoleAuth } from "@/app/lib/console/auth-context";
import { shortAddress } from "@/app/lib/console/format";
import { useBalance } from "@/app/lib/hooks/use-balance";
import { useCluster } from "../cluster-context";

const solFormatter = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 5,
});

export function ConsoleAccountButton() {
  const { session, signOut } = useConsoleAuth();
  const [signingOut, setSigningOut] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const { cluster, getExplorerUrl } = useCluster();
  const walletAddress = session?.walletAddress ?? null;
  const balance = useBalance(
    walletAddress ? address(walletAddress) : undefined
  );

  if (!session || !walletAddress) return null;

  const handleCopyAddress = async () => {
    try {
      await navigator.clipboard.writeText(walletAddress);
      toast.success("Wallet address copied.");
    } catch {
      toast.error("Could not copy the wallet address.");
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
    } catch (issue) {
      toast.error(
        issue instanceof Error
          ? issue.message
          : "The session could not be revoked by the backend."
      );
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div className="flex items-center gap-2">
      <div className="relative">
        <button
          type="button"
          onClick={() => setDetailsOpen((open) => !open)}
          aria-expanded={detailsOpen}
          aria-controls="console-wallet-details"
          aria-label="View wallet balance and details"
          title="View wallet balance and details"
          className="inline-flex size-10 items-center justify-center gap-2 rounded-lg border border-border bg-card px-3 py-2 font-mono text-xs transition hover:bg-accent sm:h-auto sm:w-auto"
        >
          <WalletCards className="size-4 text-primary" aria-hidden="true" />
          <span className="hidden sm:inline">
            {shortAddress(walletAddress, 4, 4)}
          </span>
        </button>
        {detailsOpen && (
          <section
            id="console-wallet-details"
            aria-label="Connected wallet details"
            className="absolute right-0 top-full z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-border bg-card p-4 shadow-lg"
          >
            <div className="mb-3">
              <p className="text-xs text-muted-foreground">SOL balance</p>
              <p
                className="text-lg font-semibold tabular-nums"
                aria-live="polite"
              >
                {balance.error
                  ? "Unavailable"
                  : balance.lamports != null
                    ? formatDecimalFixedPoint(
                        solFormatter,
                        lamportsToSol(balance.lamports)
                      )
                    : balance.isLoading
                      ? "Loading…"
                      : "—"}{" "}
                {!balance.error && (
                  <span className="text-sm font-normal text-muted-foreground">
                    SOL
                  </span>
                )}
              </p>
              {balance.error != null && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Could not load the balance from the selected network.
                </p>
              )}
            </div>
            <dl className="mb-3 space-y-2 rounded-lg border border-border bg-background/50 px-3 py-2 text-xs">
              <div>
                <dt className="text-muted-foreground">Wallet address</dt>
                <dd className="mt-1 break-all font-mono">{walletAddress}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted-foreground">Network</dt>
                <dd className="font-mono capitalize">{cluster}</dd>
              </div>
            </dl>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleCopyAddress()}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-xs font-medium transition hover:bg-accent"
              >
                <Copy className="size-3.5" aria-hidden="true" />
                Copy address
              </button>
              <a
                href={getExplorerUrl(`/address/${walletAddress}`)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 rounded-lg border border-border bg-background px-3 py-2 text-center text-xs font-medium transition hover:bg-accent"
              >
                View in Explorer
              </a>
            </div>
          </section>
        )}
      </div>
      <button
        type="button"
        onClick={() => void handleSignOut()}
        disabled={signingOut}
        className="inline-flex size-10 items-center justify-center gap-2 rounded-lg border border-border bg-card text-xs font-medium text-muted-foreground transition hover:text-foreground disabled:opacity-50 sm:h-auto sm:w-auto sm:px-3 sm:py-2"
        aria-label="Sign out"
      >
        <LogOut className="size-4" aria-hidden="true" />
        <span className="hidden sm:inline">
          {signingOut ? "Signing out…" : "Sign out"}
        </span>
      </button>
    </div>
  );
}

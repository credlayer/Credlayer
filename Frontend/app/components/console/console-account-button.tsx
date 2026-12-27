"use client";

import { useState } from "react";
import { LogOut, WalletCards } from "lucide-react";
import { toast } from "sonner";
import { useConsoleAuth } from "@/app/lib/console/auth-context";
import { shortAddress } from "@/app/lib/console/format";

export function ConsoleAccountButton() {
  const { session, signOut } = useConsoleAuth();
  const [signingOut, setSigningOut] = useState(false);

  if (!session) return null;

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
    } catch (issue) {
      toast.error(
        issue instanceof Error
          ? issue.message
          : "The session could not be revoked by the backend.",
      );
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div className="flex items-center gap-2">
      <span
        className="hidden items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 font-mono text-xs sm:inline-flex"
        title={session.walletAddress}
      >
        <WalletCards className="size-4 text-primary" aria-hidden="true" />
        {shortAddress(session.walletAddress, 4, 4)}
      </span>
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

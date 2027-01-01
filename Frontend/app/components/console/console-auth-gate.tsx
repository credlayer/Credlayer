"use client";

import { useConsoleAuth } from "@/app/lib/console/auth-context";
import { Button } from "../ui";

export function ConsoleAuthGate({ children }: { children: React.ReactNode }) {
  const { session, isLoading, error, refresh } = useConsoleAuth();

  if (isLoading) {
    return (
      <main
        className="flex min-h-screen items-center justify-center bg-background px-4 text-foreground"
        aria-live="polite"
      >
        <p className="text-sm text-muted-foreground">
          Verifying wallet session…
        </p>
      </main>
    );
  }

  if (error?.status === 401 || (!session && !error)) return null;

  if (error) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background px-4 text-foreground">
        <section className="w-full max-w-md rounded-xl border border-border bg-card p-6">
          <h1 className="text-lg font-semibold">Could not verify session</h1>
          <p className="mt-2 text-sm text-muted-foreground">{error.message}</p>
          <Button className="mt-5" onClick={() => void refresh()}>
            Retry
          </Button>
        </section>
      </main>
    );
  }

  return <>{children}</>;
}

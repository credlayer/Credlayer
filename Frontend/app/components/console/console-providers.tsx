"use client";

import type { ReactNode } from "react";
import { ScreeningProvider } from "../../lib/console/screening-context";
import { ConsoleAuthProvider } from "../../lib/console/auth-context";
import { ConsoleAuthGate } from "./console-auth-gate";

export function ConsoleProviders({ children }: { children: ReactNode }) {
  return (
    <ConsoleAuthProvider>
      <ConsoleAuthGate>
        <ScreeningProvider>{children}</ScreeningProvider>
      </ConsoleAuthGate>
    </ConsoleAuthProvider>
  );
}

"use client";

import type { ReactNode } from "react";
import { ScreeningProvider } from "../../lib/console/screening-context";

export function ConsoleProviders({ children }: { children: ReactNode }) {
  return <ScreeningProvider>{children}</ScreeningProvider>;
}

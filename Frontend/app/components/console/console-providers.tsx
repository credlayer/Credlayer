"use client";

import type { ReactNode } from "react";
import { ConsoleAuthGate } from "./console-auth-gate";

export function ConsoleProviders({ children }: { children: ReactNode }) {
  return <ConsoleAuthGate>{children}</ConsoleAuthGate>;
}

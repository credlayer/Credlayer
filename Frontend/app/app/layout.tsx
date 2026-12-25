import type { Metadata } from "next";
import { ConsoleProviders } from "@/app/components/console/console-providers";
import { ConsoleShell } from "@/app/components/console/console-shell";

export const metadata: Metadata = {
  title: "Operator console",
  description:
    "Screen Solana wallet cohorts, manage launchpad campaigns, analyze wallet clusters, and review attestation evidence with CredLayer.",
};

export default function ConsoleLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ConsoleProviders>
      <ConsoleShell>{children}</ConsoleShell>
    </ConsoleProviders>
  );
}

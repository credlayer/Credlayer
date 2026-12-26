import type { Metadata } from "next";
import { ConsoleProviders } from "@/app/components/console/console-providers";
import { ConsoleShell } from "@/app/components/console/console-shell";

export const metadata: Metadata = {
  title: "Developer console",
  description:
    "Manage CredLayer API keys, review API usage, and read the screening and campaign API documentation.",
};

export default function DevelopersLayout({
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

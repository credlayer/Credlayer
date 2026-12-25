import type { Metadata } from "next";
import { DocsView } from "@/app/components/console/docs-view";

export const metadata: Metadata = {
  title: "API reference",
  description:
    "CredLayer API reference for wallet screening, campaign management, API keys, usage logs, and attestation evidence.",
};

export default function DocsPage() {
  return <DocsView />;
}

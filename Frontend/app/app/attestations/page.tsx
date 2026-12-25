import type { Metadata } from "next";
import { AttestationsView } from "@/app/components/console/attestations-view";

export const metadata: Metadata = {
  title: "Attestations",
  description:
    "Review SAS wallet-risk attestation evidence, issuer details, expiry, and verification status.",
};

export default function AttestationsPage() {
  return <AttestationsView />;
}

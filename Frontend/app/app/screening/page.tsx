import type { Metadata } from "next";
import { ScreeningView } from "@/app/components/console/screening-view";

export const metadata: Metadata = {
  title: "Wallet screening",
  description:
    "Submit individual or bulk Solana wallet lists and review explainable risk assessments, confidence, coverage, evidence, and limitations.",
};

export default function ScreeningPage() {
  return <ScreeningView />;
}

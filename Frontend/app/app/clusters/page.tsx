import type { Metadata } from "next";
import { ClustersView } from "@/app/components/console/clusters-view";

export const metadata: Metadata = {
  title: "Cluster analysis",
  description:
    "Analyze groups of related wallets, shared funding sources, suspicious activity patterns, and supporting evidence.",
};

export default function ClustersPage() {
  return <ClustersView />;
}

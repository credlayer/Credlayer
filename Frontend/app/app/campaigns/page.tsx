import type { Metadata } from "next";
import { CampaignsView } from "@/app/components/console/campaigns-view";

export const metadata: Metadata = {
  title: "Campaigns",
  description:
    "Create and manage launchpad screening campaigns, import participant wallets, and track screening status.",
};

export default function CampaignsPage() {
  return <CampaignsView />;
}

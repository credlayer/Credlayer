import type { Metadata } from "next";
import { CampaignDetailView } from "@/app/components/console/campaign-detail-view";

export const metadata: Metadata = {
  title: "Campaign detail",
  description:
    "Import participant wallets, run campaign screening, and record reviewer decisions for a launchpad campaign.",
};

export default async function CampaignDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <CampaignDetailView campaignId={id} />;
}

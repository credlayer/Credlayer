import type { Metadata } from "next";
import { OverviewView } from "@/app/components/console/overview-view";

export const metadata: Metadata = {
  title: "Overview",
  description:
    "Campaign summary, screening activity, wallet assessment summary, recent API activity, and data-source status.",
};

export default function OverviewPage() {
  return <OverviewView />;
}

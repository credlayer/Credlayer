import type { Metadata } from "next";
import { DeveloperOverviewView } from "@/app/components/console/developer-overview-view";

export const metadata: Metadata = {
  title: "Developer dashboard",
  description:
    "API key status, usage statistics, and recent request activity for CredLayer integrations.",
};

export default function DeveloperPage() {
  return <DeveloperOverviewView />;
}

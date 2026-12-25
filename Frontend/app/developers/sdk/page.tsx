import type { Metadata } from "next";
import { SdkView } from "@/app/components/console/sdk-view";

export const metadata: Metadata = {
  title: "SDK and integration guide",
  description:
    "Server-side integration guidance for CredLayer screening and campaign APIs.",
};

export default function SdkPage() {
  return <SdkView />;
}

import type { Metadata } from "next";
import { ApiKeysView } from "@/app/components/console/api-keys-view";

export const metadata: Metadata = {
  title: "API keys",
  description:
    "Create, connect, and revoke per-owner CredLayer API keys.",
};

export default function ApiKeysPage() {
  return <ApiKeysView />;
}

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AssessmentCard } from "./assessment-card";

describe("assessment funding display", () => {
  it("shows unresolved status and the evidence path without changing risk classification", () => {
    const markup = renderToStaticMarkup(
      <AssessmentCard
        assessment={{
          address: "screened-wallet",
          riskLevel: "unknown",
          assessmentType: "transaction_analysis",
          attestation: null,
          riskScore: null,
          factors: [],
          confidence: 0,
          dataCoverage: 0,
          limitations: [],
          fundingStatus: "unresolved",
          fundingReason: "history_cap",
          fundingPath: ["screened-wallet", "observed-funder"],
          notUserWallet: false,
        }}
      />
    );

    expect(markup).toContain("Funding: Unresolved (history_cap)");
    expect(markup).toContain("First-incoming funding path");
    expect(markup).toContain("screened-wallet ← observed-funder");
    expect(markup).toContain("Unknown");
  });

  it("labels wallets funded by a known service distinctly", () => {
    const markup = renderToStaticMarkup(
      <AssessmentCard
        assessment={{
          address: "screened-wallet",
          riskLevel: "low",
          assessmentType: "transaction_analysis",
          attestation: null,
          riskScore: 0,
          factors: [],
          confidence: 1,
          dataCoverage: 1,
          limitations: [],
          fundingStatus: "funded_by_known_service",
          fundingPath: ["screened-wallet", "known-service"],
        }}
      />
    );

    expect(markup).toContain("Funding: Funded by known service");
    expect(markup).toContain("screened-wallet ← known-service");
  });
});

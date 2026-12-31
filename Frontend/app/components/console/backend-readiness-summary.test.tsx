import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { BackendStatusSnapshot } from "../../lib/console/types";
import {
  BackendReadinessSummary,
  summarizeBackendReadiness,
} from "./backend-readiness-summary";

const healthyStatus: BackendStatusSnapshot = {
  backend: {
    reachable: true,
    ready: true,
    readyStatus: "ok",
    readyHttpStatus: 200,
    checks: {
      database: "ok",
      solana_data_source: "configured",
      redis: "ok",
    },
    apiBaseUrl: "https://api.example.test",
  },
  screening: { configured: true },
  operator: {
    connected: true,
    prefix: "sk_test",
    ownerWallet: "wallet",
    connectedAt: null,
  },
};

describe("backend readiness summary", () => {
  it("shows ready and links to the dashboard only when required checks pass", () => {
    const markup = renderToStaticMarkup(
      <BackendReadinessSummary status={healthyStatus} />,
    );

    expect(markup).toContain("All systems ready");
    expect(markup).toContain('href="/developers/dashboard"');
    expect(markup).toContain("View details");
  });

  it("names a degraded source and explains its screening impact without a details link", () => {
    const status = {
      ...healthyStatus,
      backend: {
        ...healthyStatus.backend,
        ready: false,
        checks: {
          ...healthyStatus.backend.checks,
          solana_data_source: "unconfigured",
        },
      },
    };
    const markup = renderToStaticMarkup(
      <BackendReadinessSummary status={status} />,
    );

    expect(markup).toContain("Solana data source unconfigured");
    expect(markup).toContain("transaction evidence cannot be collected");
    expect(markup).not.toContain("All systems ready");
    expect(markup).not.toContain('href="/developers/dashboard"');
  });

  it("does not call an absent or unknown readiness check healthy", () => {
    expect(summarizeBackendReadiness(undefined).healthy).toBe(false);
    expect(
      summarizeBackendReadiness({
        ...healthyStatus,
        backend: {
          ...healthyStatus.backend,
          checks: {
            ...healthyStatus.backend.checks,
            database: "unknown",
          },
        },
      }).healthy,
    ).toBe(false);
    expect(
      summarizeBackendReadiness(undefined, true).message,
    ).toContain("cannot be confirmed");
  });
});

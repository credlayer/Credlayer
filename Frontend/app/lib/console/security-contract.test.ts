// Runtime validation coverage for session authentication and owner-scoped keys.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  connectOperatorKey,
  createApiKey,
  deleteScreeningRun,
  fetchScreeningRun,
  fetchScreeningRuns,
  fetchConsoleSession,
  requestAuthNonce,
  reviewCampaignWallet,
  verifyWalletSignature,
} from "./client";
import { findOwnedActiveApiKey } from "./key-ownership";
import type { ApiKeyRecord } from "./types";

const walletAddress = "11111111111111111111111111111111";
const fetchMock = vi.fn<typeof fetch>();

function envelope(data: unknown, status = 200): Response {
  return new Response(JSON.stringify({ success: true, data }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function keyRecord(overrides: Partial<ApiKeyRecord> = {}): ApiKeyRecord {
  return {
    id: "8a66d6e0-e9c2-4c79-987d-59f40b9a6502",
    keyPrefix: "sk_1234567",
    ownerWallet: walletAddress,
    name: "production",
    isActive: true,
    permissions: null,
    lastUsedAt: null,
    createdAt: "2026-01-01T00:00:00Z",
    expiresAt: null,
    ...overrides,
  };
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("wallet session client contract", () => {
  it("uses the exact backend-issued nonce message and only the connected wallet", async () => {
    const challenge = {
      walletAddress,
      nonce: "abcdef0123456789abcdef0123456789",
      message: "approved SIWS message including origin and expiry",
      expiresAt: "2026-01-01T00:05:00Z",
    };
    fetchMock.mockResolvedValueOnce(envelope(challenge));

    await expect(requestAuthNonce(walletAddress)).resolves.toEqual(challenge);

    const [path, init] = fetchMock.mock.calls[0];
    expect(path).toBe("/api/console/auth/nonce");
    expect(JSON.parse(String(init?.body))).toEqual({ walletAddress });
    expect(init?.credentials).toBe("same-origin");
  });

  it("submits the server message, nonce, wallet, and base64 signature unchanged", async () => {
    fetchMock.mockResolvedValueOnce(
      envelope({ walletAddress, expiresAt: "2026-01-01T00:15:00Z" }),
    );
    const input = {
      walletAddress,
      nonce: "abcdef0123456789abcdef0123456789",
      message: "exact signed message",
      signature: "A".repeat(88),
    };

    await verifyWalletSignature(input);

    const [path, init] = fetchMock.mock.calls[0];
    expect(path).toBe("/api/console/auth/verify");
    expect(JSON.parse(String(init?.body))).toEqual(input);
  });
});

describe("session-owned API operations", () => {
  it("uses the wallet session for paginated screening history", async () => {
    fetchMock.mockResolvedValueOnce(
      envelope({
        items: [],
        offset: 20,
        limit: 20,
        total: 25,
        hasMore: true,
      }),
    );

    await expect(fetchScreeningRuns(20, 20)).resolves.toMatchObject({
      offset: 20,
      hasMore: true,
    });

    expect(fetchMock.mock.calls[0][0]).toBe(
      "/api/console/screening-runs?offset=20&limit=20",
    );
    expect(fetchMock.mock.calls[0][1]?.credentials).toBe("same-origin");
  });

  it("opens and deletes a screening run through the owner-scoped console API", async () => {
    fetchMock
      .mockResolvedValueOnce(envelope({ id: "run-id" }))
      .mockResolvedValueOnce(envelope({ deleted: true }));

    await fetchScreeningRun("run-id");
    await deleteScreeningRun("run-id");

    expect(fetchMock.mock.calls[0][0]).toBe(
      "/api/console/screening-runs/run-id",
    );
    expect(fetchMock.mock.calls[1][0]).toBe(
      "/api/console/screening-runs/run-id",
    );
    expect(fetchMock.mock.calls[1][1]?.method).toBe("DELETE");
  });

  it("creates an API key without accepting an owner wallet", async () => {
    fetchMock.mockResolvedValueOnce(
      envelope({
        id: "8a66d6e0-e9c2-4c79-987d-59f40b9a6502",
        key: "sk_secret",
        keyPrefix: "sk_1234567",
        ownerWallet: walletAddress,
        name: "production",
        isActive: true,
        permissions: {},
        createdAt: "2026-01-01T00:00:00Z",
        expiresAt: null,
      }),
    );

    await createApiKey({ name: "production" });

    const [path, init] = fetchMock.mock.calls[0];
    expect(path).toBe("/api/console/keys");
    expect(JSON.parse(String(init?.body))).toEqual({ name: "production" });
  });

  it("connects an integration key without a caller-selected owner", async () => {
    fetchMock.mockResolvedValueOnce(
      envelope({ prefix: "sk_1234567", ownerWallet: walletAddress }),
    );

    await connectOperatorKey({ key: "sk_secret" });

    const [path, init] = fetchMock.mock.calls[0];
    expect(path).toBe("/api/console/keys/connect");
    expect(JSON.parse(String(init?.body))).toEqual({ key: "sk_secret" });
  });

  it("records review input without allowing a caller-supplied reviewer", async () => {
    fetchMock.mockResolvedValueOnce(envelope({}));

    await reviewCampaignWallet("campaign-id", "wallet-id", {
      decision: "flag",
      rationale: "Evidence requires manual review.",
    });

    const [path, init] = fetchMock.mock.calls[0];
    expect(path).toBe(
      "/api/console/campaigns/campaign-id/wallets/wallet-id/review",
    );
    expect(JSON.parse(String(init?.body))).toEqual({
      decision: "flag",
      rationale: "Evidence requires manual review.",
    });
  });

  it("only resolves one active key owned by the authenticated wallet", () => {
    const owned = keyRecord();
    expect(findOwnedActiveApiKey([owned], owned.keyPrefix, walletAddress)).toBe(
      owned,
    );
    expect(
      findOwnedActiveApiKey(
        [keyRecord({ ownerWallet: "11111111111111111111111111111112" })],
        owned.keyPrefix,
        walletAddress,
      ),
    ).toBeNull();
    expect(
      findOwnedActiveApiKey(
        [owned, { ...owned, id: "another-id" }],
        owned.keyPrefix,
        walletAddress,
      ),
    ).toBeNull();
    expect(
      findOwnedActiveApiKey(
        [keyRecord({ isActive: false })],
        owned.keyPrefix,
        walletAddress,
      ),
    ).toBeNull();
  });

  it("preserves backend session-expiry status and error message", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: false,
          error: {
            code: "HTTP_ERROR",
            message: "The wallet session is invalid or expired.",
            details: null,
            statusCode: 401,
          },
          timestamp: "2026-01-01T00:00:00Z",
        }),
        { status: 401, headers: { "Content-Type": "application/json" } },
      ),
    );

    await expect(fetchConsoleSession()).rejects.toMatchObject({
      message: "The wallet session is invalid or expired.",
      status: 401,
    });
  });
});

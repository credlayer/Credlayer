"use client";

import useSWR, { mutate } from "swr";
import type {
  ApiIssue,
  ApiKeyRecord,
  ApiKeyWithSecret,
  BackendStatusSnapshot,
  Campaign,
  CampaignWallet,
  ConsoleUsageResponse,
  ConsoleSession,
  ImportWalletsResult,
  RequestLog,
  ScreenRequest,
  ScreenResponse,
  ScreeningRun,
  ScreeningRunPage,
} from "./types";

export const consoleKeys = {
  session: "/api/console/auth/me",
  status: "/api/console/status",
  campaigns: "/api/console/campaigns",
  apiKeys: "/api/console/keys",
  usage: "/api/console/usage",
  screeningRuns: "/api/console/screening-runs?offset=0&limit=20",
};

export class ConsoleClientError extends Error {
  readonly code: string;
  readonly status?: number;

  constructor(message: string, code = "REQUEST_FAILED", status?: number) {
    super(message);
    this.name = "ConsoleClientError";
    this.code = code;
    this.status = status;
  }
}

export async function consoleFetch<T>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(path, {
    ...init,
    headers,
    credentials: "same-origin",
    cache: "no-store",
  });

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ConsoleClientError(
      `The server returned an unreadable response (${response.status}).`,
      "INVALID_RESPONSE",
      response.status
    );
  }

  if (!response.ok) {
    const record =
      typeof payload === "object" && payload !== null
        ? (payload as Record<string, unknown>)
        : {};
    const error =
      typeof record.error === "object" && record.error !== null
        ? (record.error as Record<string, unknown>)
        : record;
    if (
      response.status === 401 &&
      path.startsWith("/api/console/") &&
      !path.startsWith("/api/console/auth/") &&
      typeof window !== "undefined"
    ) {
      window.dispatchEvent(new Event("credlayer:session-expired"));
    }
    if (
      response.status === 403 &&
      typeof error.code === "string" &&
      error.code.startsWith("INTEGRATION_KEY") &&
      typeof window !== "undefined"
    ) {
      window.dispatchEvent(new Event("credlayer:integration-key-invalid"));
    }
    throw new ConsoleClientError(
      typeof error.message === "string"
        ? error.message
        : `Request failed with status ${response.status}.`,
      typeof error.code === "string" ? error.code : "REQUEST_FAILED",
      response.status
    );
  }

  if (
    typeof payload === "object" &&
    payload !== null &&
    "success" in payload &&
    "data" in payload
  ) {
    const envelope = payload as { success: unknown; data: T; error?: unknown };
    if (envelope.success !== true) {
      throw new ConsoleClientError(
        "The server reported an unsuccessful response.",
        "REQUEST_FAILED",
        response.status
      );
    }
    return envelope.data;
  }

  return payload as T;
}

export async function requestAuthNonce(walletAddress: string): Promise<{
  walletAddress: string;
  nonce: string;
  message: string;
  expiresAt: string;
}> {
  return consoleFetch("/api/console/auth/nonce", {
    method: "POST",
    body: JSON.stringify({ walletAddress }),
  });
}

export async function verifyWalletSignature(input: {
  walletAddress: string;
  nonce: string;
  message: string;
  signature: string;
}): Promise<ConsoleSession> {
  const session = await consoleFetch<ConsoleSession>(
    "/api/console/auth/verify",
    {
      method: "POST",
      body: JSON.stringify(input),
    }
  );
  await mutate(consoleKeys.session, session, { revalidate: false });
  return session;
}

export async function fetchConsoleSession(): Promise<ConsoleSession> {
  return consoleFetch(consoleKeys.session);
}

export async function endConsoleSession(): Promise<{ signedOut: boolean }> {
  return consoleFetch("/api/console/auth/session", { method: "DELETE" });
}

export function toClientIssue(error: unknown): ApiIssue {
  if (error instanceof ConsoleClientError) {
    return { code: error.code, message: error.message, status: error.status };
  }
  if (error instanceof Error) {
    return { code: "REQUEST_FAILED", message: error.message };
  }
  return {
    code: "REQUEST_FAILED",
    message: "The request could not be completed.",
  };
}

export function useConsoleStatus() {
  return useSWR<BackendStatusSnapshot>(consoleKeys.status, consoleFetch);
}

export function useCampaigns(enabled = true) {
  const key = enabled ? `${consoleKeys.campaigns}?limit=50` : null;
  return useSWR<{
    campaigns: Campaign[];
    operator: { prefix: string; ownerWallet: string; connectedAt: string };
  }>(key, consoleFetch);
}

export function useCampaign(campaignId: string) {
  return useSWR<Campaign>(
    campaignId
      ? `${consoleKeys.campaigns}/${encodeURIComponent(campaignId)}`
      : null,
    consoleFetch
  );
}

export function useCampaignWallets(campaignId: string) {
  return useSWR<CampaignWallet[]>(
    campaignId
      ? `${consoleKeys.campaigns}/${encodeURIComponent(campaignId)}/wallets?limit=1000`
      : null,
    consoleFetch
  );
}

export function useApiKeys(enabled = true) {
  return useSWR<ApiKeyRecord[]>(
    enabled ? consoleKeys.apiKeys : null,
    consoleFetch
  );
}

export function useUsage(enabled = true) {
  return useSWR<ConsoleUsageResponse>(
    enabled ? consoleKeys.usage : null,
    consoleFetch
  );
}

async function post<T>(path: string, body?: unknown): Promise<T> {
  return consoleFetch<T>(path, {
    method: "POST",
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

export async function runScreening(
  request: ScreenRequest
): Promise<ScreenResponse> {
  return post("/api/console/screening", request);
}

export async function fetchScreeningRuns(
  offset = 0,
  limit = 20
): Promise<ScreeningRunPage> {
  return consoleFetch(
    `/api/console/screening-runs?offset=${offset}&limit=${limit}`
  );
}

export async function fetchScreeningRun(id: string): Promise<ScreeningRun> {
  return consoleFetch(`/api/console/screening-runs/${encodeURIComponent(id)}`);
}

export async function deleteScreeningRun(
  id: string
): Promise<{ deleted: boolean }> {
  return consoleFetch(`/api/console/screening-runs/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function createCampaign(input: {
  name: string;
  description?: string;
}): Promise<Campaign> {
  const campaign = await post<Campaign>(consoleKeys.campaigns, input);
  await mutate(
    (key) => typeof key === "string" && key.startsWith(consoleKeys.campaigns)
  );
  return campaign;
}

export async function createApiKey(input: {
  name: string;
}): Promise<ApiKeyWithSecret> {
  const result = await post<ApiKeyWithSecret>(consoleKeys.apiKeys, input);
  await mutate(
    (key) => typeof key === "string" && key.startsWith(consoleKeys.apiKeys)
  );
  return result;
}

export async function connectOperatorKey(input: {
  key: string;
}): Promise<{ prefix: string; ownerWallet: string }> {
  const result = await post<{ prefix: string; ownerWallet: string }>(
    `${consoleKeys.apiKeys}/connect`,
    input
  );
  await mutate(consoleKeys.status);
  await mutate(
    (key) => typeof key === "string" && key.startsWith(consoleKeys.campaigns)
  );
  return result;
}

export async function disconnectOperatorKey(): Promise<{
  disconnected: boolean;
}> {
  const result = await post<{ disconnected: boolean }>(
    `${consoleKeys.apiKeys}/disconnect`
  );
  await mutate(consoleKeys.status);
  await mutate(
    (key) => typeof key === "string" && key.startsWith(consoleKeys.campaigns)
  );
  return result;
}

export async function revokeApiKey(
  id: string
): Promise<{ revoked: boolean; id: string; disconnected: boolean }> {
  const result = await consoleFetch<{
    revoked: boolean;
    id: string;
    disconnected: boolean;
  }>(`${consoleKeys.apiKeys}/${encodeURIComponent(id)}`, { method: "DELETE" });
  await mutate(
    (key) => typeof key === "string" && key.startsWith(consoleKeys.apiKeys)
  );
  if (result.disconnected) await mutate(consoleKeys.status);
  return result;
}

export async function importCampaignWallets(
  campaignId: string,
  addresses: string[]
): Promise<ImportWalletsResult> {
  const result = await post<ImportWalletsResult>(
    `${consoleKeys.campaigns}/${encodeURIComponent(campaignId)}/wallets/import`,
    { addresses }
  );
  await mutate(
    `${consoleKeys.campaigns}/${encodeURIComponent(campaignId)}/wallets?limit=1000`
  );
  return result;
}

export async function runCampaignScreening(
  campaignId: string
): Promise<Campaign> {
  const result = await post<Campaign>(
    `${consoleKeys.campaigns}/${encodeURIComponent(campaignId)}/screening/run`
  );
  await mutate(`${consoleKeys.campaigns}/${encodeURIComponent(campaignId)}`);
  await mutate(
    `${consoleKeys.campaigns}/${encodeURIComponent(campaignId)}/wallets?limit=1000`
  );
  return result;
}

export async function reviewCampaignWallet(
  campaignId: string,
  walletId: string,
  input: { decision: string; rationale: string }
): Promise<CampaignWallet> {
  const result = await post<CampaignWallet>(
    `${consoleKeys.campaigns}/${encodeURIComponent(campaignId)}/wallets/${encodeURIComponent(walletId)}/review`,
    input
  );
  await mutate(
    `${consoleKeys.campaigns}/${encodeURIComponent(campaignId)}/wallets?limit=1000`
  );
  return result;
}

export type { RequestLog };

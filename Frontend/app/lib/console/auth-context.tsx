"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  type ReactNode,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import useSWR from "swr";
import { mutate as mutateSwr } from "swr";
import {
  consoleKeys,
  endConsoleSession,
  fetchConsoleSession,
  toClientIssue,
} from "./client";
import type { ApiIssue, ConsoleSession } from "./types";

interface ConsoleAuthValue {
  session: ConsoleSession | null;
  isLoading: boolean;
  error: ApiIssue | null;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

const ConsoleAuthContext = createContext<ConsoleAuthValue | null>(null);

export function ConsoleAuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const isConsoleRoute =
    pathname?.startsWith("/app") || pathname?.startsWith("/developers");
  const { data, error, isLoading, mutate } = useSWR<ConsoleSession>(
    isConsoleRoute ? consoleKeys.session : null,
    fetchConsoleSession,
    {
      refreshInterval: 30_000,
      revalidateOnFocus: true,
    }
  );

  const refresh = useCallback(async () => {
    await mutate();
  }, [mutate]);

  const clearClientState = useCallback(async () => {
    await mutateSwr(() => true, undefined, { revalidate: false });
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("credlayer:session-cleared"));
    }
  }, []);

  const signOut = useCallback(async () => {
    let signOutError: unknown;
    try {
      await endConsoleSession();
    } catch (error) {
      signOutError = error;
    }
    await clearClientState();
    router.replace("/sign-in");
    if (signOutError) throw signOutError;
  }, [clearClientState, router]);

  useEffect(() => {
    if (error?.status === 401 && isConsoleRoute) {
      const returnPath = pathname?.startsWith("/") ? pathname : "/app";
      router.replace(`/sign-in?next=${encodeURIComponent(returnPath)}`);
    }
  }, [error, isConsoleRoute, pathname, router]);

  useEffect(() => {
    const handleExpired = () => {
      void clearClientState();
      if (isConsoleRoute) {
        router.replace(
          `/sign-in?next=${encodeURIComponent(pathname || "/app")}`
        );
      }
    };
    window.addEventListener("credlayer:session-expired", handleExpired);
    return () =>
      window.removeEventListener("credlayer:session-expired", handleExpired);
  }, [clearClientState, isConsoleRoute, pathname, router]);

  useEffect(() => {
    const handleInvalidIntegrationKey = () => {
      void mutateSwr(consoleKeys.status);
    };
    window.addEventListener(
      "credlayer:integration-key-invalid",
      handleInvalidIntegrationKey
    );
    return () =>
      window.removeEventListener(
        "credlayer:integration-key-invalid",
        handleInvalidIntegrationKey
      );
  }, []);

  const value: ConsoleAuthValue = {
    session: data ?? null,
    isLoading,
    error: error ? toClientIssue(error) : null,
    refresh,
    signOut,
  };

  return (
    <ConsoleAuthContext.Provider value={value}>
      {children}
    </ConsoleAuthContext.Provider>
  );
}

export function useConsoleAuth(): ConsoleAuthValue {
  const value = useContext(ConsoleAuthContext);
  if (!value) {
    throw new Error("useConsoleAuth must be used inside ConsoleAuthProvider.");
  }
  return value;
}

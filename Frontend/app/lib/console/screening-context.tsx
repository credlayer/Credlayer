"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import useSWR from "swr";
import { usePathname } from "next/navigation";
import {
  consoleKeys,
  deleteScreeningRun,
  fetchScreeningRun,
  fetchScreeningRuns,
} from "./client";
import type {
  ScreenRequest,
  ScreenResponse,
  ScreeningRun,
  ScreeningRunPage,
} from "./types";

interface ScreeningSessionValue {
  runs: ScreeningRun[];
  latestRun: ScreeningRun | null;
  hasMore: boolean;
  isLoading: boolean;
  error: unknown;
  loadMore: () => Promise<void>;
  openRun: (id: string) => Promise<void>;
  recordRun: (
    request: ScreenRequest,
    response: ScreenResponse
  ) => Promise<void>;
  deleteRun: (id: string) => Promise<void>;
}

const ScreeningSessionContext = createContext<ScreeningSessionValue | null>(
  null
);
const EMPTY_RUNS: ScreeningRun[] = [];

export function ScreeningProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const { data, error, isLoading, mutate } = useSWR<ScreeningRunPage>(
    pathname?.startsWith("/app") || pathname?.startsWith("/developers")
      ? consoleKeys.screeningRuns
      : null,
    () => fetchScreeningRuns()
  );
  const runs = data?.items ?? EMPTY_RUNS;
  const latestRun =
    (selectedRunId ? runs.find((run) => run.id === selectedRunId) : null) ??
    runs[0] ??
    null;

  useEffect(() => {
    const clearSelection = () => setSelectedRunId(null);
    window.addEventListener("credlayer:session-cleared", clearSelection);
    return () =>
      window.removeEventListener("credlayer:session-cleared", clearSelection);
  }, []);

  const recordRun = useCallback(
    async (request: ScreenRequest, response: ScreenResponse) => {
      if (!response.runId) {
        await mutate();
        return;
      }
      const run: ScreeningRun = {
        id: response.runId,
        ranAt: response.screenedAt,
        request,
        response,
      };
      await mutate(
        (current) =>
          current
            ? {
                ...current,
                items: [
                  run,
                  ...current.items.filter((item) => item.id !== run.id),
                ].slice(0, current.limit),
                total: current.total + 1,
              }
            : { items: [run], offset: 0, limit: 20, total: 1, hasMore: false },
        { revalidate: false }
      );
      setSelectedRunId(run.id);
    },
    [mutate]
  );

  const openRun = useCallback(
    async (id: string) => {
      const run = await fetchScreeningRun(id);
      await mutate(
        (current) =>
          current
            ? {
                ...current,
                items: current.items.some((item) => item.id === id)
                  ? current.items.map((item) => (item.id === id ? run : item))
                  : [run, ...current.items].slice(0, current.limit),
              }
            : { items: [run], offset: 0, limit: 20, total: 1, hasMore: false },
        { revalidate: false }
      );
      setSelectedRunId(id);
    },
    [mutate]
  );

  const deleteRun = useCallback(
    async (id: string) => {
      await deleteScreeningRun(id);
      await mutate(
        (current) =>
          current
            ? {
                ...current,
                items: current.items.filter((run) => run.id !== id),
                total: Math.max(0, current.total - 1),
              }
            : current,
        { revalidate: false }
      );
      setSelectedRunId((selected) => (selected === id ? null : selected));
    },
    [mutate]
  );

  const loadMore = useCallback(async () => {
    if (!data?.hasMore || loadingMore) return;
    setLoadingMore(true);
    try {
      const next = await fetchScreeningRuns(data.items.length, data.limit);
      await mutate(
        (current) =>
          current
            ? {
                ...next,
                items: [
                  ...current.items,
                  ...next.items.filter(
                    (item) =>
                      !current.items.some((loaded) => loaded.id === item.id)
                  ),
                ],
              }
            : next,
        { revalidate: false }
      );
    } finally {
      setLoadingMore(false);
    }
  }, [data, loadingMore, mutate]);

  const value = useMemo(
    () => ({
      runs,
      latestRun,
      hasMore: Boolean(data?.hasMore),
      isLoading: isLoading || loadingMore,
      error,
      loadMore,
      openRun,
      recordRun,
      deleteRun,
    }),
    [
      data?.hasMore,
      deleteRun,
      error,
      isLoading,
      latestRun,
      loadMore,
      loadingMore,
      openRun,
      recordRun,
      runs,
    ]
  );

  return (
    <ScreeningSessionContext.Provider value={value}>
      {children}
    </ScreeningSessionContext.Provider>
  );
}

export function useScreeningSession(): ScreeningSessionValue {
  const value = useContext(ScreeningSessionContext);
  if (!value) {
    throw new Error(
      "useScreeningSession must be used within ScreeningProvider."
    );
  }
  return value;
}

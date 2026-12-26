"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { ScreenRequest, ScreenResponse, ScreeningRun } from "./types";

interface ScreeningSessionValue {
  runs: ScreeningRun[];
  latestRun: ScreeningRun | null;
  recordRun: (request: ScreenRequest, response: ScreenResponse) => void;
  clearRuns: () => void;
}

const ScreeningSessionContext = createContext<ScreeningSessionValue | null>(
  null
);

export function ScreeningProvider({ children }: { children: ReactNode }) {
  const [runs, setRuns] = useState<ScreeningRun[]>([]);

  const recordRun = useCallback(
    (request: ScreenRequest, response: ScreenResponse) => {
      setRuns((current) =>
        [
          {
            id: crypto.randomUUID(),
            ranAt: new Date().toISOString(),
            request,
            response,
          },
          ...current,
        ].slice(0, 20)
      );
    },
    []
  );

  const clearRuns = useCallback(() => setRuns([]), []);
  const value = useMemo(
    () => ({ runs, latestRun: runs[0] ?? null, recordRun, clearRuns }),
    [runs, recordRun, clearRuns]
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

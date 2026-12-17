"use client";

import { BarChart3 } from "lucide-react";
import { Button } from "../ui";

interface NoAnalysisProps {
  onAnalyze?: () => void;
  wallet?: string;
}

export function NoAnalysis({ onAnalyze, wallet }: NoAnalysisProps) {
  return (
    <div className="flex flex-col items-center justify-center min-h-75 p-8 text-center">
      <div className="rounded-full bg-transparent border border-accent p-6 mb-6">
        <BarChart3 className="size-12 text-muted-foreground" />
      </div>
      <h3 className="text-lg font-semibold mb-2">No Wallet Risk Assessment</h3>
      <p className="text-sm text-muted-foreground max-w-md mb-6">
        {wallet
          ? "This wallet hasn't been assessed yet. Start wallet screening to view available risk signals."
          : "No wallet risk assessment is available for this wallet."}
      </p>
      {onAnalyze && (
        <Button onClick={onAnalyze}>Analyze Wallet</Button>
      )}
    </div>
  );
}

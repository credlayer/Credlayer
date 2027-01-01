"use client";

import { useEffect, useState } from "react";
import { LoaderCircle, RotateCcw, ShieldCheck } from "lucide-react";
import { TonePill } from "../../console/ui";
import {
  API_SAMPLE_ENDPOINT,
  API_SAMPLE_REQUEST,
  API_SAMPLE_RESPONSE_LINES,
} from "./sample-data";

const [METHOD, ...ENDPOINT_PARTS] = API_SAMPLE_ENDPOINT.split(" ");
const ENDPOINT_PATH = ENDPOINT_PARTS.join(" ");

function ApiRun({
  reducedMotion,
  onReplay,
}: {
  reducedMotion: boolean;
  onReplay: () => void;
}) {
  const [visibleChars, setVisibleChars] = useState(0);
  const [showResponse, setShowResponse] = useState(false);

  useEffect(() => {
    if (reducedMotion) return;

    let cancelled = false;
    let count = 0;
    const total = API_SAMPLE_REQUEST.length;

    const interval = window.setInterval(() => {
      count += 1;
      setVisibleChars(Math.min(count, total));
      if (count >= total) window.clearInterval(interval);
    }, 12);

    const responseTimer = window.setTimeout(
      () => {
        if (cancelled) return;
        setVisibleChars(total);
        setShowResponse(true);
      },
      total * 12 + 160
    );

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.clearTimeout(responseTimer);
    };
  }, [reducedMotion]);

  const typedChars = reducedMotion ? API_SAMPLE_REQUEST.length : visibleChars;
  const responseVisible = reducedMotion || showResponse;
  const typing = typedChars < API_SAMPLE_REQUEST.length;

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex flex-col overflow-hidden rounded-lg border border-border bg-background/40">
        <div className="flex items-center justify-between gap-2 border-b border-border px-2.5 py-1.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <TonePill tone="primary" className="!px-1.5 !py-0.5">
              {METHOD}
            </TonePill>
            <span className="truncate font-mono text-[10px] text-foreground">
              {ENDPOINT_PATH}
            </span>
          </div>
          <button
            type="button"
            onClick={onReplay}
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border px-1.5 py-0.5 text-[9px] font-medium text-muted-foreground transition hover:border-primary/40 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
          >
            <RotateCcw className="size-3" aria-hidden="true" />
            Replay
          </button>
        </div>
        <pre className="min-h-[112px] whitespace-pre-wrap break-words px-2.5 py-1.5 font-mono text-[10px] leading-[14px] text-foreground">
          <code>
            {API_SAMPLE_REQUEST.slice(0, typedChars)}
            {typing && (
              <span
                className="ml-0.5 inline-block h-3 w-1.5 translate-y-0.5 animate-pulse bg-primary align-baseline"
                aria-hidden="true"
              />
            )}
          </code>
        </pre>
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border bg-background/40">
        <div className="flex items-center justify-between gap-2 border-b border-border px-2.5 py-1.5">
          <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
            Response
          </span>
          {responseVisible ? (
            <TonePill tone="primary" dot className="!px-1.5 !py-0.5">
              200 OK
            </TonePill>
          ) : (
            <span className="font-mono text-[9px] text-muted-foreground">
              Awaiting response…
            </span>
          )}
        </div>
        {responseVisible ? (
          <pre className="preview-rise min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap break-words px-2.5 py-1.5 font-mono text-[10px] leading-[14px] text-muted-foreground [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {API_SAMPLE_RESPONSE_LINES.map((line, index) => (
              <span
                key={`${line.text}-${index}`}
                className={
                  line.tone === "key"
                    ? "text-foreground"
                    : line.tone === "value"
                      ? "text-primary"
                      : undefined
                }
              >
                {line.text}
                {index < API_SAMPLE_RESPONSE_LINES.length - 1 ? "\n" : ""}
              </span>
            ))}
          </pre>
        ) : (
          <div className="flex flex-1 items-center gap-2 px-2.5 py-2 text-[10px] text-muted-foreground">
            <LoaderCircle
              className="size-3.5 animate-spin text-primary"
              aria-hidden="true"
            />
            Typing request…
          </div>
        )}
      </div>

      <p className="flex items-center gap-1.5 text-[9px] leading-3 text-muted-foreground">
        <ShieldCheck
          className="size-3 shrink-0 text-primary"
          aria-hidden="true"
        />
        Server-side call. Keep the screening key out of browser code.
      </p>
    </div>
  );
}

export function ApiPreview({ reducedMotion }: { reducedMotion: boolean }) {
  const [runToken, setRunToken] = useState(0);

  return (
    <ApiRun
      key={runToken}
      reducedMotion={reducedMotion}
      onReplay={() => setRunToken((token) => token + 1)}
    />
  );
}

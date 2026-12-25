import type { ApiIssue } from "../types";

export class ConsoleError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    message: string,
    readonly details?: unknown
  ) {
    super(message);
    this.name = "ConsoleError";
  }
}

export function toApiIssue(error: ConsoleError): ApiIssue {
  return {
    code: error.code,
    message: error.message,
    status: error.status,
  };
}

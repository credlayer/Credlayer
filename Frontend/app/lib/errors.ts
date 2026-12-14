import axios from "axios";

export function parseTransactionError(err: unknown): string {
  if (err instanceof Error && err.message.includes("User rejected")) {
    return "Transaction was rejected by the wallet.";
  }

  const message = getDeepestMessage(err);
  return message.length > 200 ? `${message.slice(0, 200)}...` : message;
}

function getDeepestMessage(err: unknown): string {
  let deepest = err instanceof Error ? err.message : String(err);
  let current: unknown = err;

  while (current instanceof Error && current.cause) {
    current = current.cause;
    if (current instanceof Error) {
      deepest = current.message;
    }
  }

  return deepest;
}

export function parseApiError(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const data: unknown = err.response?.data;
    if (isRecord(data)) {
      const error = data.error;
      if (isRecord(error) && typeof error.message === "string") {
        return error.message;
      }

      if (typeof data.detail === "string") {
        return data.detail;
      }

      if (Array.isArray(data.detail)) {
        const messages = data.detail
          .filter(isRecord)
          .map((detail) => detail.msg)
          .filter((message): message is string => typeof message === "string");
        if (messages.length > 0) {
          return messages.join("; ");
        }
      }

      if (typeof data.message === "string") {
        return data.message;
      }
    }

    if (!err.response) {
      return "Could not reach the API. Check your connection and try again.";
    }

    return `API request failed (${err.response.status}).`;
  }

  return err instanceof Error ? err.message : "An unexpected error occurred.";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

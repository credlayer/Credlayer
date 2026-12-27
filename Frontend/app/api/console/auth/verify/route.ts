import { backendRequestWithResponse } from "@/app/lib/console/server/backend";
import { ConsoleError } from "@/app/lib/console/server/errors";
import {
  assertSameOrigin,
  okResponse,
  readJsonBody,
  requireSolanaAddress,
  requireString,
  runRoute,
} from "@/app/lib/console/server/http";
import {
  getBrowserOrigin,
  setBrowserSessionCookie,
} from "@/app/lib/console/server/session";

export const dynamic = "force-dynamic";

interface SessionResponse {
  walletAddress: string;
  expiresAt: string;
}

function readBackendSessionToken(response: Response): string {
  const cookies = response.headers.getSetCookie();
  for (const cookie of cookies) {
    const pair = cookie.split(";", 1)[0];
    const separator = pair.indexOf("=");
    if (separator < 0 || pair.slice(0, separator) !== "credlayer_session") {
      continue;
    }
    const token = pair.slice(separator + 1);
    if (/^[A-Za-z0-9_-]{32,128}$/.test(token)) return token;
  }
  throw new ConsoleError(
    "BACKEND_INVALID_RESPONSE",
    502,
    "The backend did not establish a wallet session.",
  );
}

export async function POST(request: Request) {
  return runRoute(async () => {
    assertSameOrigin(request);
    const body = await readJsonBody(request);
    const walletAddress = requireSolanaAddress(
      body.walletAddress,
      "walletAddress",
    );
    const nonce = requireString(body.nonce, "nonce", { min: 32, max: 64 });
    const message = requireString(body.message, "message", {
      min: 1,
      max: 2048,
    });
    const signature = requireString(body.signature, "signature", {
      min: 80,
      max: 100,
    });

    const result = await backendRequestWithResponse<SessionResponse>(
      "/api/v1/auth/verify",
      {
        method: "POST",
        body: { walletAddress, nonce, message, signature },
        headers: { Origin: getBrowserOrigin(request) },
      },
    );
    const token = readBackendSessionToken(result.response);
    const response = okResponse(result.data);
    setBrowserSessionCookie(response, token, result.data.expiresAt);
    return response;
  });
}

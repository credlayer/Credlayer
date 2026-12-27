import { backendRequest } from "@/app/lib/console/server/backend";
import {
  assertSameOrigin,
  okResponse,
  readJsonBody,
  requireSolanaAddress,
  runRoute,
} from "@/app/lib/console/server/http";
import { getBrowserOrigin } from "@/app/lib/console/server/session";

export const dynamic = "force-dynamic";

interface NonceResponse {
  walletAddress: string;
  nonce: string;
  message: string;
  expiresAt: string;
}

export async function POST(request: Request) {
  return runRoute(async () => {
    assertSameOrigin(request);
    const body = await readJsonBody(request);
    const walletAddress = requireSolanaAddress(
      body.walletAddress,
      "walletAddress",
    );
    const nonce = await backendRequest<NonceResponse>("/api/v1/auth/nonce", {
      method: "POST",
      body: { walletAddress },
      headers: { Origin: getBrowserOrigin(request) },
    });
    return okResponse(nonce);
  });
}

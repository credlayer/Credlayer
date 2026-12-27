import { backendRequest } from "@/app/lib/console/server/backend";
import {
  assertSameOrigin,
  okResponse,
  runRoute,
} from "@/app/lib/console/server/http";
import {
  clearOperatorSession,
} from "@/app/lib/console/server/operator";
import {
  clearBrowserSessionCookie,
  getBrowserOrigin,
  readBrowserSessionToken,
} from "@/app/lib/console/server/session";
import { createSessionBackendHeaders } from "@/app/lib/console/server/session";

export const dynamic = "force-dynamic";

export async function DELETE(request: Request) {
  const response = await runRoute(async () => {
    assertSameOrigin(request);
    const token = await readBrowserSessionToken();
    if (token) {
      await backendRequest<void>("/api/v1/auth/session", {
        method: "DELETE",
        headers: createSessionBackendHeaders(
          token,
          getBrowserOrigin(request),
        ),
      });
    }
    return okResponse({ signedOut: true });
  });
  await clearOperatorSession();
  clearBrowserSessionCookie(response);
  return response;
}

import { ConsoleError } from "@/app/lib/console/server/errors";
import {
  assertSameOrigin,
  okResponse,
  readJsonBody,
  runRoute,
} from "@/app/lib/console/server/http";
import { operatorBackendRequest } from "@/app/lib/console/server/operator";
import { validateScreenPayload } from "@/app/lib/console/validation";
import type { ScreenResponse } from "@/app/lib/console/types";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return runRoute(async () => {
    assertSameOrigin(request);
    const body = await readJsonBody(request, 200_000);
    const validation = validateScreenPayload(body);
    if (!validation.ok) {
      throw new ConsoleError("VALIDATION_ERROR", 400, validation.message);
    }

    const data = await operatorBackendRequest<ScreenResponse>(
      request,
      "/api/v1/screen",
      {
        method: "POST",
        body: validation.value,
        timeoutMs: 90_000,
      },
    );
    return okResponse(data);
  });
}

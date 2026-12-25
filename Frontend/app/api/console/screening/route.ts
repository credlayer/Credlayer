import { backendRequest } from "@/app/lib/console/server/backend";
import { ConsoleError } from "@/app/lib/console/server/errors";
import {
  assertSameOrigin,
  mapBackendFailure,
  okResponse,
  readJsonBody,
  runRoute,
} from "@/app/lib/console/server/http";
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

    const screeningKey = process.env.SCREENING_API_KEY?.trim();
    if (!screeningKey) {
      throw new ConsoleError(
        "SCREENING_NOT_CONFIGURED",
        503,
        "Screening is not configured on this deployment. A server-side SCREENING_API_KEY is required.",
      );
    }

    try {
      const data = await backendRequest<ScreenResponse>("/api/v1/screen", {
        method: "POST",
        body: validation.value,
        headers: { "X-API-Key": screeningKey },
        timeoutMs: 90_000,
      });
      return okResponse(data);
    } catch (error) {
      if (error instanceof ConsoleError && error.status === 401) {
        throw new ConsoleError(
          "SCREENING_AUTH_FAILED",
          502,
          "The backend rejected the configured screening key. Check the server-side SCREENING_API_KEY value.",
        );
      }
      throw await mapBackendFailure(error);
    }
  });
}

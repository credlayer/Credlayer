import {
  assertSameOrigin,
  okResponse,
  runRoute,
} from "@/app/lib/console/server/http";
import { clearOperatorSession } from "@/app/lib/console/server/operator";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return runRoute(async () => {
    assertSameOrigin(request);
    await clearOperatorSession();
    return okResponse({ disconnected: true });
  });
}

import {
  okResponse,
  runRoute,
} from "@/app/lib/console/server/http";
import { requireConsoleSession } from "@/app/lib/console/server/session";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return runRoute(async () => {
    const { walletAddress, expiresAt } = await requireConsoleSession(request);
    return okResponse({ walletAddress, expiresAt });
  });
}

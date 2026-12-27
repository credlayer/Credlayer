import { Suspense } from "react";
import { SignInView } from "@/app/components/console/sign-in-view";

export default function SignInPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-background text-foreground">
          <p className="text-sm text-muted-foreground">Loading sign-in…</p>
        </main>
      }
    >
      <SignInView />
    </Suspense>
  );
}

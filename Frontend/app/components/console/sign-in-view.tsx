/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useSignMessage as useAccountSignMessage } from "@solana/react";
import {
  useConnect,
  useConnectedWallet,
  useDisconnect,
  useWallets,
} from "@solana/kit-plugin-wallet/react";
import { KeyRound, LoaderCircle, RefreshCw, WalletCards } from "lucide-react";
import { useAppClient } from "@/app/lib/client-provider";
import {
  requestAuthNonce,
  toClientIssue,
  verifyWalletSignature,
} from "@/app/lib/console/client";
import type { ApiIssue } from "@/app/lib/console/types";
import { Brand } from "../layout/brand";
import { Button } from "../ui";

interface SignInChallenge {
  walletAddress: string;
  nonce: string;
  message: string;
  expiresAt: string;
}

type ConnectedAccount = NonNullable<
  ReturnType<typeof useConnectedWallet>
>["account"];
type MessageSigner = (message: Uint8Array) => Promise<Uint8Array>;

function signatureToBase64(signature: Uint8Array): string {
  let binary = "";
  for (const byte of signature) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function getWalletAccount(
  connected: ReturnType<typeof useConnectedWallet>
): ConnectedAccount | null {
  if (!connected) return null;
  return (
    connected.wallet.accounts.find(
      (account) => account.address === connected.account.address
    ) ?? null
  );
}

export function WalletSignMessageButton({
  account,
  disabled,
  signingIn,
  onSign,
}: {
  account: ConnectedAccount;
  disabled: boolean;
  signingIn: boolean;
  onSign: (signMessage: MessageSigner) => void;
}) {
  const signMessage = useAccountSignMessage(account);

  return (
    <Button
      onClick={() =>
        onSign(async (message) => {
          return (await signMessage({ message })).signature;
        })
      }
      disabled={disabled || signingIn}
    >
      {signingIn && (
        <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
      )}
      {signingIn ? "Verifying signature…" : "Sign message and continue"}
    </Button>
  );
}

function getReturnPath(): string {
  const requested = new URLSearchParams(window.location.search).get("next");
  return requested?.startsWith("/") && !requested.startsWith("//")
    ? requested
    : "/app";
}

export function SignInView() {
  const router = useRouter();
  const client = useAppClient();
  const wallets = useWallets(client);
  const connected = useConnectedWallet(client);
  const { dispatchAsync: connect } = useConnect(client);
  const { dispatchAsync: disconnect } = useDisconnect(client);
  const connectedAccount = getWalletAccount(connected);
  const walletAddress = connected?.account.address ?? null;

  const [challenge, setChallenge] = useState<SignInChallenge | null>(null);
  const [loadingChallenge, setLoadingChallenge] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [changingWallet, setChangingWallet] = useState(false);
  const [choosingWallet, setChoosingWallet] = useState(false);
  const [error, setError] = useState<ApiIssue | null>(null);
  const [expired, setExpired] = useState(false);
  const [challengeInvalid, setChallengeInvalid] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState(0);

  const loadChallenge = useCallback(async (address: string) => {
    setLoadingChallenge(true);
    setChallenge(null);
    setError(null);
    setChallengeInvalid(false);
    try {
      const result = await requestAuthNonce(address);
      setChallenge(result);
    } catch (issue) {
      setError(toClientIssue(issue));
    } finally {
      setLoadingChallenge(false);
    }
  }, []);

  useEffect(() => {
    if (!walletAddress) {
      setChallenge(null);
      setExpired(false);
      return;
    }
    void loadChallenge(String(walletAddress));
  }, [loadChallenge, walletAddress]);

  useEffect(() => {
    if (!challenge) {
      setExpired(false);
      setRemainingSeconds(0);
      return;
    }
    const updateExpiry = () => {
      const remaining = Math.max(
        0,
        Math.ceil((Date.parse(challenge.expiresAt) - Date.now()) / 1000)
      );
      setRemainingSeconds(remaining);
      setExpired(remaining === 0);
    };
    updateExpiry();
    const timer = window.setInterval(updateExpiry, 1000);
    return () => window.clearInterval(timer);
  }, [challenge]);

  const handleConnect = async (wallet: (typeof wallets)[number]) => {
    setError(null);
    setChangingWallet(true);
    try {
      await connect(wallet);
      setChoosingWallet(false);
    } catch (issue) {
      setError(toClientIssue(issue));
    } finally {
      setChangingWallet(false);
    }
  };

  const handleDisconnect = async () => {
    setError(null);
    setChangingWallet(true);
    try {
      await disconnect();
    } catch (issue) {
      setError(toClientIssue(issue));
    } finally {
      setChoosingWallet(false);
      setChangingWallet(false);
    }
  };

  const handleSignIn = async (signMessage: MessageSigner) => {
    if (!challenge || !walletAddress || expired || challengeInvalid) return;
    if (String(walletAddress) !== challenge.walletAddress) {
      setError({
        code: "WALLET_CHANGED",
        message: "The connected wallet changed. Request a new sign-in message.",
      });
      setChallenge(null);
      return;
    }
    setSigningIn(true);
    setError(null);
    try {
      const signature = await signMessage(
        new TextEncoder().encode(challenge.message)
      );
      await verifyWalletSignature({
        walletAddress: challenge.walletAddress,
        nonce: challenge.nonce,
        message: challenge.message,
        signature: signatureToBase64(signature),
      });
      router.replace(getReturnPath());
      router.refresh();
    } catch (issue) {
      const clientIssue = toClientIssue(issue);
      setError(clientIssue);
      if (clientIssue.status === 401) setChallengeInvalid(true);
    } finally {
      setSigningIn(false);
    }
  };

  const challengeExpired = expired || challengeInvalid;

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10 text-foreground">
      <div className="w-full max-w-xl">
        <div className="mb-6 flex justify-center">
          <Brand />
        </div>
        <section className="rounded-2xl border border-border bg-card/80 p-5 shadow-xl sm:p-8">
          <div className="mb-6 flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <KeyRound className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-xl font-semibold">Sign in to CredLayer</h1>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                Authenticate with your Solana wallet. CredLayer will show the
                exact one-time message before asking for a signature.
              </p>
            </div>
          </div>

          {(!walletAddress || choosingWallet) && (
            <div className="space-y-3">
              {walletAddress && (
                <Button
                  variant="outline"
                  onClick={() => setChoosingWallet(false)}
                  disabled={changingWallet || signingIn}
                >
                  Back to connected wallet
                </Button>
              )}
              {wallets.length === 0 ? (
                <div className="rounded-xl border border-border bg-background/60 p-4">
                  <p className="flex items-center gap-2 text-sm font-medium">
                    <WalletCards
                      className="size-4 text-primary"
                      aria-hidden="true"
                    />
                    No wallet detected
                  </p>
                  <p className="mt-2 text-xs leading-5 text-muted-foreground">
                    Install or unlock a Solana wallet extension, then reload
                    this page. You will approve a message signature, not a
                    transaction.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-xs font-medium text-muted-foreground">
                    Choose a wallet
                  </p>
                  {wallets.map((wallet) => (
                    <button
                      key={wallet.name}
                      type="button"
                      onClick={() => void handleConnect(wallet)}
                      disabled={changingWallet || signingIn}
                      className="flex w-full items-center gap-3 rounded-lg border border-border bg-background px-4 py-3 text-left text-sm font-medium transition hover:border-primary/50 hover:bg-accent disabled:opacity-50"
                    >
                      {wallet.icon ? (
                        // eslint-disable-next-line @next/next/no-img-element -- wallet-standard icons are data URIs
                        <img
                          src={wallet.icon}
                          alt=""
                          className="size-5 rounded"
                        />
                      ) : (
                        <WalletCards
                          className="size-5 text-primary"
                          aria-hidden="true"
                        />
                      )}
                      {wallet.name}
                    </button>
                  ))}
                  {changingWallet && (
                    <p
                      className="text-sm text-muted-foreground"
                      aria-live="polite"
                    >
                      Connecting to wallet…
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {walletAddress && !choosingWallet && (
            <div className="space-y-4">
              <div className="rounded-lg border border-border bg-background/60 p-3">
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Connected wallet
                </p>
                <p className="mt-1 break-all font-mono text-xs">
                  {String(walletAddress)}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    onClick={() => setChoosingWallet(true)}
                    disabled={changingWallet || signingIn}
                  >
                    Choose another wallet
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => void handleDisconnect()}
                    disabled={changingWallet || signingIn}
                  >
                    {changingWallet ? "Disconnecting…" : "Disconnect wallet"}
                  </Button>
                </div>
              </div>

              {loadingChallenge && (
                <p
                  className="flex items-center gap-2 text-sm text-muted-foreground"
                  aria-live="polite"
                >
                  <LoaderCircle
                    className="size-4 animate-spin"
                    aria-hidden="true"
                  />
                  Requesting one-time sign-in message…
                </p>
              )}

              {challenge && (
                <div className="space-y-3">
                  <div className="rounded-lg border border-border bg-background/60 p-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                        Server-approved sign-in message
                      </p>
                      <span className="shrink-0 text-[10px] text-muted-foreground">
                        {challengeExpired
                          ? challengeInvalid
                            ? "Invalid or expired"
                            : "Expired"
                          : `Expires in ${remainingSeconds}s`}
                      </span>
                    </div>
                    <pre className="max-h-52 overflow-auto whitespace-pre-wrap wrap-break-word font-mono text-xs leading-5 text-foreground">
                      {challenge.message}
                    </pre>
                  </div>
                  {challengeExpired ? (
                    <Button
                      variant="outline"
                      onClick={() => void loadChallenge(String(walletAddress))}
                      disabled={loadingChallenge}
                    >
                      <RefreshCw className="size-4" aria-hidden="true" />
                      Request a new message
                    </Button>
                  ) : connectedAccount?.features.includes(
                      "solana:signMessage"
                    ) ? (
                    <WalletSignMessageButton
                      account={connectedAccount}
                      disabled={false}
                      signingIn={signingIn}
                      onSign={(signMessage) => void handleSignIn(signMessage)}
                    />
                  ) : (
                    <p className="text-sm text-destructive" role="alert">
                      The connected wallet account is unavailable. Reconnect
                      your wallet and try again.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
            >
              <p>{error.message}</p>
              {(error.status === 401 ||
                error.code === "BACKEND_UNAVAILABLE") && (
                <p className="mt-1 text-xs">
                  The challenge may be expired or the authentication service may
                  be unavailable. Request a fresh message and try again.
                </p>
              )}
              {walletAddress && !challenge && !loadingChallenge && (
                <Button
                  className="mt-4"
                  variant="outline"
                  onClick={() => void loadChallenge(String(walletAddress))}
                >
                  <RefreshCw className="size-4" aria-hidden="true" />
                  Request sign-in message
                </Button>
              )}
            </div>
          )}
        </section>
        <p className="mt-4 text-center text-xs leading-5 text-muted-foreground">
          Signing in does not authorize a transaction or transfer funds.
        </p>
      </div>
    </main>
  );
}

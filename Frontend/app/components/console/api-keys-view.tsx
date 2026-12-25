"use client";

import { useState } from "react";
import { mutate as mutateSwr } from "swr";
import { toast } from "sonner";
import {
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  LogOut,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { Button, ConfirmDialog } from "../ui";
import { Empty } from "../shared/common-components";
import { SkeletonList } from "../ui";
import {
  connectOperatorKey,
  consoleKeys,
  createApiKey,
  disconnectOperatorKey,
  revokeApiKey,
  toClientIssue,
  useApiKeys,
  useConsoleStatus,
} from "../../lib/console/client";
import {
  formatDateTime,
  shortAddress,
} from "../../lib/console/format";
import { isSolanaAddress } from "../../lib/console/validation";
import {
  CopyButton,
  Field,
  InlineAlert,
  PageHeader,
  Panel,
  TonePill,
  inputClassName,
} from "./ui";
import { useConnectedWalletAddress } from "./use-connected-wallet";

export function ApiKeysView() {
  const statusQuery = useConsoleStatus();
  const status = statusQuery.data;
  const walletAddress = useConnectedWalletAddress();
  const ownerWallet = status?.operator.ownerWallet ?? walletAddress ?? null;

  const keysQuery = useApiKeys(ownerWallet);
  const keys = keysQuery.data ?? null;
  const keysIssue = keysQuery.error ? toClientIssue(keysQuery.error) : null;

  const [createName, setCreateName] = useState("");
  const [createOwner, setCreateOwner] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [connectKey, setConnectKey] = useState("");
  const [connectOwner, setConnectOwner] = useState("");
  const [showConnectKey, setShowConnectKey] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);

  const [newKey, setNewKey] = useState<{
    key: string;
    prefix: string;
    name: string;
    ownerWallet: string;
  } | null>(null);

  const [disconnecting, setDisconnecting] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const refreshSession = async () => {
    await mutateSwr(consoleKeys.status);
    await keysQuery.mutate();
  };

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    setCreateError(null);
    const owner = createOwner.trim();
    const name = createName.trim();
    if (!isSolanaAddress(owner)) {
      setCreateError("Enter a valid Solana owner wallet address.");
      return;
    }
    if (!name) {
      setCreateError("Key name is required.");
      return;
    }
    setCreating(true);
    try {
      const created = await createApiKey({ ownerWallet: owner, name });
      setNewKey({
        key: created.key,
        prefix: created.keyPrefix,
        name: created.name,
        ownerWallet: created.ownerWallet,
      });
      setCreateName("");
      setCreateOwner("");
      toast.success("API key created and connected as the operator key");
      await refreshSession();
    } catch (error) {
      setCreateError(toClientIssue(error).message);
    } finally {
      setCreating(false);
    }
  };

  const handleConnect = async (event: React.FormEvent) => {
    event.preventDefault();
    setConnectError(null);
    const key = connectKey.trim();
    const owner = connectOwner.trim();
    if (!key) {
      setConnectError("Paste the API key you want to connect.");
      return;
    }
    if (!isSolanaAddress(owner)) {
      setConnectError("Enter the owner wallet the key was created for.");
      return;
    }
    setConnecting(true);
    try {
      await connectOperatorKey({ key, ownerWallet: owner });
      setConnectKey("");
      setConnectOwner("");
      setShowConnectKey(false);
      toast.success("Operator API key connected");
      await refreshSession();
    } catch (error) {
      setConnectError(toClientIssue(error).message);
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    setActionError(null);
    setDisconnecting(true);
    try {
      await disconnectOperatorKey();
      setNewKey(null);
      toast.success("Operator API key disconnected from this browser");
      await refreshSession();
    } catch (error) {
      setActionError(toClientIssue(error).message);
    } finally {
      setDisconnecting(false);
    }
  };

  const handleRevoke = async (keyId: string) => {
    setActionError(null);
    setRevokingId(keyId);
    try {
      const result = await revokeApiKey(keyId);
      toast.success(
        result.disconnected
          ? "API key revoked. The console operator session was disconnected."
          : "API key revoked",
      );
      await refreshSession();
    } catch (error) {
      setActionError(toClientIssue(error).message);
    } finally {
      setRevokingId(null);
      setRevokeTarget(null);
    }
  };

  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-6">
      <PageHeader
        eyebrow="Developer console"
        title="API keys"
        description="Create and revoke per-owner API keys. The secret is shown once at creation; the console keeps the active operator key in an HttpOnly cookie and forwards it server-side."
        actions={
          <Button
            variant="outline"
            onClick={() => void refreshSession()}
            disabled={keysQuery.isValidating}
          >
            <RefreshCw
              className={`size-4 ${keysQuery.isValidating ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            Refresh
          </Button>
        }
      />

      {newKey && (
        <Panel className="border-amber-500/40 bg-amber-500/5">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold">
                  Store this API key now — {newKey.name}
                </h2>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                  This is the only time the secret is shown. The console has
                  stored it in an HttpOnly cookie for this browser and will not
                  display it again. Copy it to your server-side secret manager
                  for production integrations.
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => setNewKey(null)}>
                Dismiss
              </Button>
            </div>
            <div className="flex items-center gap-2 rounded-lg border border-border bg-background/70 p-3">
              <code className="flex-1 break-all font-mono text-xs">
                {newKey.key}
              </code>
              <CopyButton value={newKey.key} label="Copy new API key" />
            </div>
            <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Prefix {newKey.prefix}… · owner {shortAddress(newKey.ownerWallet, 8, 8)}
            </p>
          </div>
        </Panel>
      )}

      <Panel
        title="Operator session"
        description="The connected key is used only by server routes in this console to call campaign and export endpoints."
      >
        {status?.operator.connected ? (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <TonePill tone="primary" dot>
                  Connected
                </TonePill>
                <span className="font-mono text-xs text-muted-foreground">
                  {status.operator.prefix}…
                </span>
                <span className="text-xs text-muted-foreground">
                  owner {status.operator.ownerWallet ? shortAddress(status.operator.ownerWallet, 6, 6) : "—"}
                </span>
                <span className="text-xs text-muted-foreground">
                  since {formatDateTime(status.operator.connectedAt)}
                </span>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void handleDisconnect()}
                disabled={disconnecting}
              >
                <LogOut className="size-3.5" aria-hidden="true" />
                {disconnecting ? "Disconnecting…" : "Disconnect key"}
              </Button>
            </div>
          </div>
        ) : (
          <InlineAlert tone="neutral" title="No operator key connected">
            Create a new key below, or connect an existing key, to manage
            campaigns. Screening wallet cohorts does not require an operator
            key.
          </InlineAlert>
        )}
        {actionError && (
          <div className="mt-4">
            <InlineAlert tone="danger" title="Action failed">
              {actionError}
            </InlineAlert>
          </div>
        )}
      </Panel>

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel
          title="Create API key"
          description="Requires an owner wallet. The backend stores a SHA-256 hash of the secret and returns the key once."
        >
          <form onSubmit={handleCreate} className="flex flex-col gap-4">
            <Field label="Key name" htmlFor="new-key-name" hint="For your own reference, e.g. production-backend.">
              <input
                id="new-key-name"
                value={createName}
                onChange={(event) => setCreateName(event.target.value)}
                maxLength={256}
                required
                placeholder="Production key"
                className={inputClassName}
              />
            </Field>
            <Field
              label="Owner wallet"
              htmlFor="new-key-owner"
              hint="Campaigns created with this key are scoped to this wallet."
            >
              <input
                id="new-key-owner"
                value={createOwner}
                onChange={(event) => setCreateOwner(event.target.value)}
                spellCheck={false}
                autoComplete="off"
                required
                placeholder={walletAddress ?? "Solana wallet address"}
                className={`${inputClassName} font-mono text-xs`}
              />
            </Field>
            {walletAddress && createOwner !== walletAddress && (
              <button
                type="button"
                onClick={() => setCreateOwner(walletAddress)}
                className="inline-flex w-fit items-center gap-1.5 text-xs text-primary underline underline-offset-4"
              >
                <Link2 className="size-3.5" aria-hidden="true" />
                Use connected wallet {shortAddress(walletAddress, 6, 6)}
              </button>
            )}
            {createError && (
              <InlineAlert tone="danger" title="Key was not created">
                {createError}
              </InlineAlert>
            )}
            <div>
              <Button type="submit" disabled={creating}>
                <KeyRound className="size-4" aria-hidden="true" />
                {creating ? "Creating…" : "Create API key"}
              </Button>
            </div>
          </form>
        </Panel>

        <Panel
          title="Connect an existing key"
          description="The key is validated against the backend and its prefix must belong to the supplied owner wallet. It is then stored in an HttpOnly cookie."
        >
          <form onSubmit={handleConnect} className="flex flex-col gap-4">
            <Field label="API key" htmlFor="connect-key" hint="Starts with sk_. Never paste a key into shared code or logs.">
              <div className="flex items-center gap-2">
                <input
                  id="connect-key"
                  type={showConnectKey ? "text" : "password"}
                  value={connectKey}
                  onChange={(event) => setConnectKey(event.target.value)}
                  spellCheck={false}
                  autoComplete="off"
                  required
                  placeholder="sk_…"
                  className={`${inputClassName} font-mono text-xs`}
                />
                <button
                  type="button"
                  onClick={() => setShowConnectKey((current) => !current)}
                  aria-label={showConnectKey ? "Hide API key" : "Show API key"}
                  className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground transition hover:text-foreground"
                >
                  {showConnectKey ? (
                    <EyeOff className="size-4" aria-hidden="true" />
                  ) : (
                    <Eye className="size-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </Field>
            <Field
              label="Owner wallet"
              htmlFor="connect-owner"
              hint="The wallet the key was created for."
            >
              <input
                id="connect-owner"
                value={connectOwner}
                onChange={(event) => setConnectOwner(event.target.value)}
                spellCheck={false}
                autoComplete="off"
                required
                placeholder={walletAddress ?? "Solana wallet address"}
                className={`${inputClassName} font-mono text-xs`}
              />
            </Field>
            {walletAddress && connectOwner !== walletAddress && (
              <button
                type="button"
                onClick={() => setConnectOwner(walletAddress)}
                className="inline-flex w-fit items-center gap-1.5 text-xs text-primary underline underline-offset-4"
              >
                <Link2 className="size-3.5" aria-hidden="true" />
                Use connected wallet {shortAddress(walletAddress, 6, 6)}
              </button>
            )}
            {connectError && (
              <InlineAlert tone="danger" title="Key was not connected">
                {connectError}
              </InlineAlert>
            )}
            <div>
              <Button type="submit" disabled={connecting}>
                <Link2 className="size-4" aria-hidden="true" />
                {connecting ? "Validating key…" : "Connect key"}
              </Button>
            </div>
          </form>
        </Panel>
      </div>

      <Panel
        title="API keys"
        description={
          ownerWallet
            ? `Key metadata for owner wallet ${shortAddress(ownerWallet, 6, 6)}. Secrets are never listed.`
            : "Connect a wallet or operator key to list key metadata."
        }
        bodyClassName="px-0 py-0"
      >
        {!ownerWallet ? (
          <div className="p-5">
            <Empty
              icon={KeyRound}
              title="No owner wallet selected"
              description="Connect a Solana wallet in the top bar, or create/connect a key above, to list API keys for that owner wallet."
            />
          </div>
        ) : keysQuery.isLoading && !keys ? (
          <div className="p-5">
            <SkeletonList count={3} />
          </div>
        ) : keysIssue ? (
          <div className="p-5">
            <InlineAlert
              tone="warning"
              title="API keys unavailable"
              action={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void keysQuery.mutate()}
                >
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                  Retry
                </Button>
              }
            >
              {keysIssue.message}
            </InlineAlert>
          </div>
        ) : !keys || keys.length === 0 ? (
          <div className="p-5">
            <Empty
              icon={KeyRound}
              title="No API keys for this wallet"
              description="Create a key above to authenticate campaign requests from your backend."
            />
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {keys.map((key) => (
              <li
                key={key.id}
                className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold">{key.name}</h3>
                    <TonePill tone={key.isActive ? "primary" : "neutral"} dot>
                      {key.isActive ? "Active" : "Revoked"}
                    </TonePill>
                    {status?.operator.connected &&
                      status.operator.prefix === key.keyPrefix && (
                        <TonePill tone="neutral">Operator session</TonePill>
                      )}
                  </div>
                  <code className="mt-1.5 block font-mono text-xs text-muted-foreground">
                    {key.keyPrefix}••••••••••••••••
                  </code>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                    <span>Created {formatDateTime(key.createdAt)}</span>
                    <span>
                      Last used{" "}
                      {key.lastUsedAt ? formatDateTime(key.lastUsedAt) : "never"}
                    </span>
                    <span>
                      Expires {key.expiresAt ? formatDateTime(key.expiresAt) : "never"}
                    </span>
                  </div>
                  {key.permissions &&
                    Object.keys(key.permissions).length > 0 && (
                      <details className="mt-2">
                        <summary className="cursor-pointer text-[11px] text-primary">
                          Permissions metadata
                        </summary>
                        <pre className="mt-1.5 overflow-auto rounded border border-border bg-background/50 p-2 font-mono text-[10px] text-muted-foreground">
                          {JSON.stringify(key.permissions, null, 2)}
                        </pre>
                      </details>
                    )}
                </div>
                {key.isActive && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setRevokeTarget({ id: key.id, name: key.name })
                    }
                    disabled={revokingId === key.id}
                    aria-label={`Revoke ${key.name}`}
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    {revokingId === key.id ? "Revoking…" : "Revoke"}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <InlineAlert tone="neutral" title="Key handling">
        API keys are server credentials. Keep them in a secret manager for
        production integrations and never place them in browser code, URLs, or
        repositories. Permissions are stored as metadata; endpoint-level scope
        enforcement is not implemented by the backend yet.
      </InlineAlert>

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        onOpenChange={(open) => {
          if (!open) setRevokeTarget(null);
        }}
        title="Revoke API key"
        description={`Revoke "${revokeTarget?.name ?? ""}"? Requests using this key will be rejected immediately. This cannot be undone.`}
        confirmLabel="Revoke key"
        cancelLabel="Cancel"
        variant="danger"
        onConfirm={() => {
          if (revokeTarget) void handleRevoke(revokeTarget.id);
        }}
      />
    </div>
  );
}

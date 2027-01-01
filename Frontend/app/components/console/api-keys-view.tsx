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
import { formatDateTime, shortAddress } from "../../lib/console/format";
import { useConsoleAuth } from "../../lib/console/auth-context";
import {
  CopyButton,
  Field,
  InlineAlert,
  PageHeader,
  Panel,
  TonePill,
  inputClassName,
} from "./ui";

export function ApiKeysView() {
  const { session } = useConsoleAuth();
  const statusQuery = useConsoleStatus();
  const status = statusQuery.data;
  const ownerWallet = session?.walletAddress ?? null;

  const keysQuery = useApiKeys(Boolean(ownerWallet));
  const keys = keysQuery.data ?? null;
  const keysIssue = keysQuery.error ? toClientIssue(keysQuery.error) : null;

  const [createName, setCreateName] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [connectKey, setConnectKey] = useState("");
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
    const name = createName.trim();
    if (!name) {
      setCreateError("Key name is required.");
      return;
    }
    setCreating(true);
    try {
      const created = await createApiKey({ name });
      setNewKey({
        key: created.key,
        prefix: created.keyPrefix,
        name: created.name,
        ownerWallet: created.ownerWallet,
      });
      setCreateName("");
      toast.success("Integration API key created");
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
    if (!key) {
      setConnectError("Paste the API key you want to connect.");
      return;
    }
    setConnecting(true);
    try {
      await connectOperatorKey({ key });
      setConnectKey("");
      setShowConnectKey(false);
      toast.success("Integration API key connected to the signed-in wallet");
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
          ? "API key revoked and disconnected from campaign integrations."
          : "API key revoked"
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
    <div className="mx-auto flex max-w-350 flex-col gap-6">
      <PageHeader
        eyebrow="Developer console"
        title="API keys"
        description="Manage integration credentials owned by your signed-in wallet. Dashboard access uses a separate 24-hour HttpOnly wallet session."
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
                  This is the only time the secret is shown. Copy it to your
                  server-side secret manager for external integrations. The
                  dashboard session is separate from this key.
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                {!status?.operator.connected && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={connecting}
                    onClick={async () => {
                      setConnecting(true);
                      setConnectError(null);
                      try {
                        await connectOperatorKey({ key: newKey.key });
                        toast.success("Integration API key connected");
                        await refreshSession();
                      } catch (error) {
                        setConnectError(toClientIssue(error).message);
                      } finally {
                        setConnecting(false);
                      }
                    }}
                  >
                    {connecting
                      ? "Connecting…"
                      : "Use for console integrations"}
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setNewKey(null)}
                >
                  Dismiss
                </Button>
              </div>
            </div>
            <div className="flex items-center gap-2 rounded-lg border border-border bg-background/70 p-3">
              <code className="flex-1 break-all font-mono text-xs">
                {newKey.key}
              </code>
              <CopyButton value={newKey.key} label="Copy new API key" />
            </div>
            <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Prefix {newKey.prefix}… · owner{" "}
              {shortAddress(newKey.ownerWallet, 8, 8)}
            </p>
            {connectError && (
              <InlineAlert
                tone="danger"
                title="Integration key was not connected"
              >
                {connectError}
              </InlineAlert>
            )}
          </div>
        </Panel>
      )}

      <Panel
        title="Selected integration API key"
        description="This owner-scoped API key authenticates screening and campaign integration calls. It does not replace your dashboard wallet session."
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
                  owner{" "}
                  {status.operator.ownerWallet
                    ? shortAddress(status.operator.ownerWallet, 6, 6)
                    : "—"}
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
          <InlineAlert tone="neutral" title="No integration key connected">
            Create a key below or connect an existing key owned by your
            signed-in wallet to use screening and campaign integrations.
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
          description="The backend derives the owner from your authenticated wallet session, stores only a hash, and returns the secret once."
        >
          <form onSubmit={handleCreate} className="flex flex-col gap-4">
            <Field
              label="Key name"
              htmlFor="new-key-name"
              hint="For your own reference, e.g. production-backend."
            >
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
          description="The key is validated and must belong to your authenticated wallet. It is stored separately from your dashboard session in an HttpOnly cookie."
        >
          <form onSubmit={handleConnect} className="flex flex-col gap-4">
            <Field
              label="API key"
              htmlFor="connect-key"
              hint="Starts with sk_. Never paste a key into shared code or logs."
            >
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
              description="Verify a wallet session to view keys owned by that wallet."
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
                        <TonePill tone="neutral">
                          Selected integration key
                        </TonePill>
                      )}
                  </div>
                  <code className="mt-1.5 block font-mono text-xs text-muted-foreground">
                    {key.keyPrefix}••••••••••••••••
                  </code>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                    <span>Created {formatDateTime(key.createdAt)}</span>
                    <span>
                      Last used{" "}
                      {key.lastUsedAt
                        ? formatDateTime(key.lastUsedAt)
                        : "never"}
                    </span>
                    <span>
                      Expires{" "}
                      {key.expiresAt ? formatDateTime(key.expiresAt) : "never"}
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

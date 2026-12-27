import type { ApiKeyRecord } from "./types";

export function findOwnedActiveApiKey(
  keys: ApiKeyRecord[],
  prefix: string,
  walletAddress: string,
): ApiKeyRecord | null {
  const matches = keys.filter(
    (key) =>
      key.keyPrefix === prefix &&
      key.isActive &&
      key.ownerWallet === walletAddress,
  );
  return matches.length === 1 ? matches[0] : null;
}

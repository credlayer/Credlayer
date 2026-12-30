import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getWalletAccount,
  SignInView,
  WalletSignMessageButton,
} from "./sign-in-view";

const walletMocks = vi.hoisted(() => ({
  connected: null as {
    account: { address: string };
    wallet: { accounts: { address: string }[] };
  } | null,
  wallets: [] as { name: string; icon?: string }[],
  connect: vi.fn(),
  disconnect: vi.fn(),
  signMessage: vi.fn(),
  useAccountSignMessage: vi.fn(() => vi.fn()),
}));

vi.mock("@solana/react", () => ({
  useSignMessage: walletMocks.useAccountSignMessage,
}));

vi.mock("@solana/kit-plugin-wallet/react", () => ({
  useConnect: () => ({ dispatchAsync: walletMocks.connect }),
  useConnectedWallet: () => walletMocks.connected,
  useDisconnect: () => ({ dispatchAsync: walletMocks.disconnect }),
  useSignMessage: () => ({ dispatchAsync: walletMocks.signMessage }),
  useWallets: () => walletMocks.wallets,
}));

vi.mock("@/app/lib/client-provider", () => ({
  useAppClient: () => ({}),
}));

vi.mock("../layout/brand", () => ({
  Brand: () => <div>Brand</div>,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("@/app/lib/console/client", () => ({
  requestAuthNonce: vi.fn(),
  toClientIssue: (issue: unknown) => ({
    code: "WALLET_ERROR",
    message: String(issue),
  }),
  verifyWalletSignature: vi.fn(),
}));

describe("sign-in wallet controls", () => {
  beforeEach(() => {
    walletMocks.connected = null;
    walletMocks.wallets = [{ name: "Phantom" }];
    walletMocks.connect.mockReset();
    walletMocks.disconnect.mockReset();
    walletMocks.signMessage.mockReset();
    walletMocks.useAccountSignMessage.mockReset();
  });

  it("offers wallet selection when no wallet is connected", () => {
    const markup = renderToStaticMarkup(<SignInView />);

    expect(markup).toContain("Choose a wallet");
    expect(markup).toContain("Phantom");
  });

  it("offers disconnect and wallet selection before signing in", () => {
    const account = { address: "11111111111111111111111111111111" };
    walletMocks.connected = {
      account,
      wallet: { accounts: [account] },
    };

    const markup = renderToStaticMarkup(<SignInView />);

    expect(markup).toContain("Disconnect wallet");
    expect(markup).toContain("Choose another wallet");
    expect(markup).not.toContain("Sign message and continue");
  });

  it.each(["Solflare", "Phantom"])(
    "binds %s message signing to the exact wallet-exposed account",
    (walletName) => {
      const address = "11111111111111111111111111111111";
      const connectedAccount = { address };
      const exposedAccount = { address };
      const otherAccount = { address: "22222222222222222222222222222222" };
      const connected = {
        account: connectedAccount,
        signer: null,
        wallet: {
          name: walletName,
          accounts: [otherAccount, exposedAccount],
        },
      } as unknown as NonNullable<Parameters<typeof getWalletAccount>[0]>;

      const selectedAccount = getWalletAccount(connected);
      expect(selectedAccount).toBe(exposedAccount);

      renderToStaticMarkup(
        <WalletSignMessageButton
          account={selectedAccount!}
          disabled={false}
          signingIn={false}
          onSign={vi.fn()}
        />
      );

      expect(walletMocks.useAccountSignMessage).toHaveBeenCalledWith(
        exposedAccount
      );
    }
  );
});

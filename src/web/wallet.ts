import { getWallets } from '@wallet-standard/app';
import type { Wallet, WalletAccount } from '@wallet-standard/base';

/**
 * Wallet Standard discovery (Phantom, Solflare, Backpack, ...). Used only to
 * read the connected address: the app never asks a wallet to sign anything.
 */
const SOLANA_MAINNET = 'solana:mainnet';
const CONNECT = 'standard:connect';

interface ConnectFeature {
  connect(input?: { silent?: boolean }): Promise<{ accounts: readonly WalletAccount[] }>;
}

export interface WalletOption {
  name: string;
  icon: string;
  connect(): Promise<string>;
}

const isSolana = (w: Wallet) => w.chains.some((c) => c.startsWith('solana:')) && CONNECT in w.features;

function toOption(w: Wallet): WalletOption {
  return {
    name: w.name,
    icon: w.icon,
    async connect() {
      const { accounts } = await (w.features[CONNECT] as ConnectFeature).connect();
      const account = accounts.find((a) => a.chains.includes(SOLANA_MAINNET)) ?? accounts[0];
      if (!account) throw new Error(`${w.name} returned no account`);
      return account.address;
    },
  };
}

export function listWallets(): WalletOption[] {
  return getWallets().get().filter(isSolana).map(toOption);
}

/** Calls back whenever wallets register or unregister. Returns an unsubscribe function. */
export function watchWallets(cb: (wallets: WalletOption[]) => void): () => void {
  const api = getWallets();
  const offA = api.on('register', () => cb(listWallets()));
  const offB = api.on('unregister', () => cb(listWallets()));
  return () => {
    offA();
    offB();
  };
}

import { address, getAddressEncoder, getProgramDerivedAddress } from '@solana/addresses';

/** Squads v4 program. Vaults are PDAs: ["multisig", multisig, "vault", index u8]. */
export const SQUADS_V4_PROGRAM = 'SQDS4ep65T869zMMBKyuUq6aD6EgTu8psMjkvj52pCf';

/** Address that holds a Squads multisig's funds (vault index 0 by default). */
export async function squadsVaultAddress(multisig: string, index = 0): Promise<string> {
  const [pda] = await getProgramDerivedAddress({
    programAddress: address(SQUADS_V4_PROGRAM),
    seeds: ['multisig', getAddressEncoder().encode(address(multisig)), 'vault', new Uint8Array([index])],
  });
  return pda;
}

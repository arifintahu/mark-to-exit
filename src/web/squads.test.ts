import { PublicKey } from '@solana/web3.js';
import * as multisig from '@sqds/multisig';
import { describe, expect, test } from 'vitest';
import { squadsVaultAddress } from './squads';

// The official SDK is a dev dependency only, used here as the reference.
describe('squadsVaultAddress', () => {
  test.each([
    ['FVhQ3QHvXudWSdGix2sdcG47YmrmUxRhf3KCBmiKfekf', 0],
    ['JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', 0],
    ['JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', 1],
  ])('matches the Squads SDK for %s vault %i', async (ms, index) => {
    const [expected] = multisig.getVaultPda({ multisigPda: new PublicKey(ms), index });
    expect(await squadsVaultAddress(ms, index)).toBe(expected.toBase58());
  });
});

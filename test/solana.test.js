import test from 'node:test';
import assert from 'node:assert/strict';
import { metadataAddress, parseMetadata, nameChangeable, decode58, encode58 } from '../docs/solana.js';
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', NOBODY = '1'.repeat(32);
// Builds a Metaplex metadata account the way Solana stores it.
function account({ authority = USDC, mutable, creators = 0 }) {
  const text = s => [s.length, 0, 0, 0, ...new TextEncoder().encode(s)];
  return new Uint8Array([4, ...decode58(authority), ...decode58(USDC), ...text('Name'), ...text('TICK'), ...text('https://x.y'), 0, 0,
    ...(creators ? [1, creators, 0, 0, 0, ...Array(34 * creators).fill(7)] : [0]), 1, mutable ? 1 : 0, 0, 0]);
}
const none = async () => null;
test('finds the metadata address', async () => assert.equal(await metadataAddress(USDC), '5x38Kp4hvdomTCnCrAny4UtMUt5rQBdB6px2K1Ui45Wq'));
test('base58 round trip', () => { for (const a of [USDC, NOBODY]) assert.equal(encode58(decode58(a)), a); });
test('reads the mutable flag with and without creators', () => {
  for (const creators of [0, 2]) for (const mutable of [true, false]) assert.deepEqual(parseMetadata(account({ mutable, creators })), { authority: USDC, mutable });
});
test('Metaplex tokens', async () => {
  assert.equal(await nameChangeable(USDC, {}, async () => account({ mutable: true })), true);
  assert.equal(await nameChangeable(USDC, {}, async () => account({ mutable: false })), false);
  assert.equal(await nameChangeable(USDC, {}, async () => account({ mutable: true, authority: NOBODY })), false);
  assert.equal(await nameChangeable(USDC, {}, none), null);
});
test('Token-2022 tokens', async () => {
  const e = (pointer, update) => ({ extensions: [{ extension: 'metadataPointer', state: { authority: pointer } }, { extension: 'tokenMetadata', state: { updateAuthority: update } }] });
  assert.equal(await nameChangeable(USDC, e(null, null), none), false);
  assert.equal(await nameChangeable(USDC, e(null, USDC), none), true);
  assert.equal(await nameChangeable(USDC, e(USDC, null), none), true);
});

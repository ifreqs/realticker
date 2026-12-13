import test from 'node:test';
import assert from 'node:assert/strict';
import { riskCheck, mintControls } from '../docs/risk.js';
const now = Date.parse('2026-12-13T00:00:00Z');
const off = mintControls({});
const good = { status: 'verified', controls: off, honeypot: false, liquidity_usd: 1e6, first_pool_at: '2023-01-01T00:00:00Z', creator_pct: 0, top10_pct: 30, holders: 1e5, change24_pct: 1, buyers24: 100, sellers24: 90, creator_tokens: 1 };
const names = r => r.signs.map(s => s.name);
test('clean token has no signs', () => { const r = riskCheck(good, now); assert.equal(r.level, 'none'); assert.equal(r.passed.length, 16); });
test('issuer powers: high when unverified, smaller when verified', () => {
  const controls = mintControls({ mintAuthority: 'x', freezeAuthority: 'x' });
  assert.equal(riskCheck({ ...good, controls }, now).level, 'some');
  assert.equal(riskCheck({ ...good, status: 'not verified', controls }, now).level, 'high');
});
test('missing data is unknown, never passed', () => {
  const r = riskCheck({ status: 'verified' }, now);
  assert.equal(r.level, 'unknown'); assert.deepEqual(r.passed, ['Verification']);
});
test('new, thin and unsellable tokens are high', () => {
  for (const x of [{ first_pool_at: '2026-12-12T12:00:00Z' }, { status: 'not verified', liquidity_usd: 119 }, { sellers24: 1 }, { honeypot: true }, { creator_pct: 25 }]) assert.equal(riskCheck({ ...good, ...x }, now).level, 'high');
});
test('Token-2022 controls', () => {
  const c = mintControls({ extensions: [{ extension: 'permanentDelegate', state: { delegate: 'x' } }, { extension: 'transferHook', state: { programId: null } },
    { extension: 'transferFeeConfig', state: { olderTransferFee: { transferFeeBasisPoints: 0 }, newerTransferFee: { transferFeeBasisPoints: 1500 } } }, { extension: 'defaultAccountState', state: { accountState: 'initialized' } }] });
  assert.ok(c.permanent_delegate && !c.transfer_hook && !c.frozen_by_default); assert.equal(c.transfer_fee_pct, 15);
  assert.deepEqual(names(riskCheck({ ...good, status: 'partly', controls: c }, now)).slice(0, 2), ['Permanent delegate', 'Transfer fee']);
});

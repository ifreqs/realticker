import test from 'node:test';
import assert from 'node:assert/strict';
import { verdict, rank, isAddress, clean } from '../docs/core.js';
test('verified needs both sources', () => {
  assert.equal(verdict({ cgId: 'bonk', jup: true }), 'verified');
  assert.equal(verdict({ cgId: 'bonk', jup: false }), 'partly');
  assert.equal(verdict({ cgId: 'bonk', jup: null }), 'partly');
  assert.equal(verdict({ cgId: null, jup: true }), 'partly');
  assert.equal(verdict({ cgId: null, jup: null }), 'not verified');
});
test('verified ranks above a bigger unverified token', () => {
  const r = rank([{ status: 'not verified', volume24_usd: 9e9 }, { status: 'verified', volume24_usd: 1 }]);
  assert.equal(r[0].status, 'verified');
});
test('input', () => {
  assert.equal(clean(' $BONK '), 'BONK');
  assert.ok(isAddress('DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'));
  assert.ok(!isAddress('BONK'));
});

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
import { tally, summary } from '../docs/core.js';
test('scan tally and summary', () => {
  const c = tally(['high', 'high', 'some', 'none', 'oops']);
  assert.deepEqual(c, { high: 2, some: 1, none: 1, unknown: 0, failed: 1 });
  assert.equal(summary(c), '5 tokens checked: 2 high risk, 1 some warning signs, 1 no warning signs found, 1 check failed.');
});
import { holderSpread } from '../docs/core.js';
test('holder spread needs all four groups', () => {
  assert.deepEqual(holderSpread({ top_10: '40.337', '11_20': '9.8586', '21_40': '11.6663', rest: '38.1381' }).map(r => r[0]), ['Top 10', '11 to 20', '21 to 40', 'Everyone else']);
  assert.equal(holderSpread({ top_10: '40' }), null);
  assert.equal(holderSpread(null), null);
});
import { trendingTokens } from '../docs/core.js';
test('trending list: base tokens once, in order, without SOL', () => {
  const tok = (id, address, symbol) => ({ id, attributes: { address, symbol, name: symbol } });
  const pool = id => ({ relationships: { base_token: { data: { id } } } });
  const res = { data: [pool('a'), pool('sol'), pool('b'), pool('a'), pool('missing'), pool('c')],
    included: [tok('a', 'AAA', 'A'), tok('b', 'BBB', 'B'), tok('c', 'CCC', 'C'), tok('sol', 'So11111111111111111111111111111111111111112', 'SOL')] };
  assert.deepEqual(trendingTokens(res).map(t => t.symbol), ['A', 'B', 'C']);
  assert.deepEqual(trendingTokens(res, 2).map(t => t.symbol), ['A', 'B']);
  assert.deepEqual(trendingTokens(null), []);
});

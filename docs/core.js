// Shared by the website and the MCP server. No dependencies.
import { mintControls, riskCheck } from './risk.js';
import { nameChangeable } from './solana.js';
const env = globalThis.process?.env ?? {};
const KEY = env.COINGECKO_API_KEY;
const CG = KEY ? 'https://pro-api.coingecko.com/api/v3/onchain' : 'https://api.geckoterminal.com/api/v2';
const JUP = 'https://lite-api.jup.ag/tokens/v2/search?query=';
const RPC = env.SOLANA_RPC || 'https://solana-rpc.publicnode.com';
export const ATTRIBUTION = 'Data by Coingecko API';

async function getJson(url, opts = {}) {
  const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw Object.assign(new Error(`Request failed (${r.status})`), { status: r.status });
  return r.json();
}
// Optional hook so a page can tell the visitor about a wait.
export const events = { onWait: null };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function cg(p) {
  for (const wait of [6000, 15000, 25000, 0]) {
    try { return await getJson(CG + p, { headers: { accept: 'application/json', ...(KEY && { 'x-cg-pro-api-key': KEY }) } }); }
    catch (e) {
      // In browsers a rate-limited reply has no CORS header, so it shows up as a TypeError.
      const busy = e.status === 429 || e instanceof TypeError;
      if (!busy) throw e;
      if (!wait) throw new Error('The data service is busy or unreachable. Please try again in a minute.');
      events.onWait?.(wait);
      await sleep(wait);
    }
  }
}
const recent = new Map(); // address -> data already fetched by findToken, reused for one minute
const num = v => (v == null || v === '' || !Number.isFinite(+v) ? null : +v);
export const isAddress = s => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
export const clean = s => String(s).trim().replace(/^\$/, '');
const key = s => String(s ?? '').trim().replace(/^\$/, '').toLowerCase();

// "verified" needs both sources. One source is "partly". jup === null means Jupiter could not be reached.
export function verdict({ cgId, jup }) {
  if (cgId && jup === true) return 'verified';
  return cgId || jup === true ? 'partly' : 'not verified';
}
export function rank(list) {
  const o = { verified: 0, partly: 1, 'not verified': 2 };
  return [...list].sort((a, b) => o[a.status] - o[b.status] || (b.volume24_usd ?? 0) - (a.volume24_usd ?? 0));
}
const toToken = (a, j, jupOk) => {
  const cgId = a.coingecko_coin_id || null, jup = jupOk ? j?.isVerified === true : null;
  return { name: a.name, symbol: a.symbol, address: a.address, status: verdict({ cgId, jup }), on_coingecko: !!cgId, jupiter_verified: jup,
    price_usd: num(a.price_usd), liquidity_usd: num(a.total_reserve_in_usd), volume24_usd: num(a.volume_usd?.h24), market_cap_usd: num(a.market_cap_usd), holders: j?.holderCount ?? null };
};
const jupiter = q => getJson(JUP + encodeURIComponent(q)).catch(() => null);

export async function findToken(query) {
  const q = clean(query), k = key(q);
  if (!k || q.length > 60) throw new Error('Enter a ticker, a token name or a token address.');
  const [pools, jup] = await Promise.all([cg(`/search/pools?query=${encodeURIComponent(q)}&network=solana&include=base_token,quote_token`), jupiter(q)]);
  const same = x => key(x.symbol) === k || key(x.name) === k;
  const mints = new Set([...(jup ?? []).filter(same).map(t => t.id), ...(pools.included ?? []).map(t => t.attributes).filter(same).map(t => t.address)]);
  const ids = [...mints].slice(0, 30);
  if (!ids.length) return { query: q, best: null, others: [], note: 'No Solana token with this exact ticker or name was found.', attribution: ATTRIBUTION };
  const byId = Object.fromEntries((jup ?? []).map(t => [t.id, t]));
  const res = await cg('/networks/solana/tokens/multi/' + ids.join(',') + '?include=top_pools');
  const data = res.data.map(d => {
    recent.set(d.attributes.address, { at: Date.now(), multi: d, pools: res.included, jup });
    return d.attributes;
  });
  const list = rank(data.map(a => toToken(a, byId[a.address], !!jup)));
  const verified = list.filter(t => t.status === 'verified').length;
  const best = verified === 1 ? list[0] : null;
  return {
    query: q, best, others: best ? list.slice(1) : list,
    note: verified === 1 ? `Found ${list.length} token${list.length > 1 ? 's' : ''} with this name. One is verified by both sources.`
      : verified > 1 ? `${verified} verified tokens share this name. Check the address before you pick one.`
      : 'None of these is verified by both sources. Get the address from the project itself.',
    jupiter_available: !!jup, attribution: ATTRIBUTION,
  };
}

async function rpc(method, params) {
  const j = await getJson(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  if (j.error || !j.result) throw new Error('Solana RPC error');
  return j.result;
}
const account = async (address, encoding) => (await rpc('getAccountInfo', [address, { encoding }])).value?.data ?? null;

// Share of supply held by holder groups, from Coingecko token info: [label, percent] pairs.
export function holderSpread(d) {
  if (!d || typeof d !== 'object') return null;
  const mid = Object.keys(d).filter(k => /^\d+_\d+$/.test(k)).sort((x, y) => parseInt(x) - parseInt(y));
  if (d.top_10 == null || d.rest == null) return null;
  const rows = [['Top 10', d.top_10], ...mid.map(k => [k.replace('_', ' to '), d[k]]), ['Everyone else', d.rest]].map(([k, v]) => [k, num(v)]);
  return rows.every(([, v]) => v != null) ? rows : null;
}
// Daily closing prices of the top pool for up to 30 days, from Coingecko.
async function priceHistory(pool) {
  const r = await cg(`/networks/solana/pools/${pool}/ohlcv/day?limit=30&currency=usd&token=base`);
  return (r.data?.attributes?.ohlcv_list ?? []).map(([t, , , , c]) => ({ day: new Date(t * 1000).toISOString().slice(0, 10), close: num(c) })).filter(x => x.close != null).reverse();
}
const rawBytes = async address => { const d = await account(address, 'base64'); return d && Uint8Array.from(atob(d[0]), c => c.charCodeAt(0)); };
async function mintAccount(address) {
  const p = (await account(address, 'jsonParsed'))?.parsed;
  if (p?.type !== 'mint') return null;
  return { ...mintControls(p.info), name_changeable: await nameChangeable(address, p.info, rawBytes).catch(() => null) };
}
const https = u => { try { return new URL(u).protocol === 'https:' ? u : null; } catch { return null; } };

export async function tokenReport(address, { trades = 10, maxAge = 60000 } = {}) {
  const a = clean(address);
  if (!isAddress(a)) throw new Error('That is not a valid Solana address.');
  const hit = recent.get(a), fresh = hit && Date.now() - hit.at < maxAge ? hit : null;
  const res = fresh ? null : await cg('/networks/solana/tokens/multi/' + a + '?include=top_pools');
  const multi = fresh?.multi ?? res.data[0], pools = (fresh ? fresh.pools : res.included) ?? [];
  if (!multi) throw new Error('No token with trading pools was found at this address. It may be a wallet or a pool address.');
  const pool = multi.relationships?.top_pools?.data?.[0]?.id.replace('solana_', '');
  const full = trades > 0;
  const [jup, info, mint, tr, history] = await Promise.all([
    fresh?.jup?.some(x => x.id === a) ? fresh.jup : jupiter(a), cg(`/networks/solana/tokens/${a}/info`).catch(() => null), mintAccount(a).catch(() => null),
    pool && full ? cg(`/networks/solana/pools/${pool}/trades?trade_volume_in_usd_greater_than=10`).catch(() => null) : null,
    pool && full ? priceHistory(pool).catch(() => null) : null,
  ]);
  const j = jup?.find(x => x.id === a), t = toToken(multi.attributes, j, !!jup), i = info?.data.attributes;
  // Pool price and trade counts describe the pool's base token, so use them only when that is this token.
  const top = pools.find(x => x.id === 'solana_' + pool && x.relationships?.base_token?.data?.id === 'solana_' + a)?.attributes;
  const honeypot = i?.is_honeypot;
  const facts = {
    ...t, liquidity_usd: t.liquidity_usd ?? num(top?.reserve_in_usd), holders: t.holders ?? i?.holders?.count ?? null, top10_pct: num(i?.holders?.distribution_percentage?.top_10),
    creator_pct: num(i?.developer_holding_percentage), first_pool_at: j?.firstPool?.createdAt ?? null,
    change24_pct: num(top?.price_change_percentage?.h24), buyers24: num(top?.transactions?.h24?.buyers), sellers24: num(top?.transactions?.h24?.sellers),
    honeypot: honeypot === true || honeypot === 'yes' ? true : honeypot === false || honeypot === 'no' ? false : null,
  };
  return {
    ...facts, risk: riskCheck({ ...facts, controls: mint }),
    website: https(i?.websites?.[0]), x_handle: /^\w{1,15}$/.test(i?.twitter_handle ?? '') ? i.twitter_handle : null,
    mint_authority_active: mint?.mint_authority_active ?? null, freeze_authority_active: mint?.freeze_authority_active ?? null,
    name_changeable: mint?.name_changeable ?? null,
    holder_spread: holderSpread(i?.holders?.distribution_percentage), price_30d: history,
    recent_trades: tr && tr.data.slice(0, trades).map(({ attributes: x }) => ({ time: x.block_timestamp,
      side: x.to_token_address === a ? 'buy' : 'sell', usd: num(x.volume_in_usd), tx: x.tx_hash })),
    note: 'Verified means the token is listed on Coingecko and marked verified on Jupiter. It does not mean the token is safe or a good buy. Trades are from the top pool, $10 and over.',
    attribution: ATTRIBUTION,
  };
}

// Counts risk levels. Tokens whose check failed count as 'failed'.
export function tally(levels) {
  const c = { high: 0, some: 0, none: 0, unknown: 0, failed: 0 };
  for (const l of levels) c[l in c ? l : 'failed']++;
  return c;
}
const LEVEL = { high: 'high risk', some: 'some warning signs', none: 'no warning signs found', unknown: 'not enough data', failed: 'check failed' };
export function summary(c) {
  const total = Object.values(c).reduce((a, b) => a + b, 0);
  const parts = Object.entries(c).filter(([, n]) => n).map(([l, n]) => `${n} ${LEVEL[l]}`);
  return `${total} token${total === 1 ? '' : 's'} checked: ${parts.join(', ')}.`;
}

// Runs the risk check on every token in a list, one at a time so the free API is not flooded.
export async function scanTokens(list, onProgress) {
  const tokens = [];
  for (const [i, t] of list.entries()) {
    onProgress?.(i + 1, list.length);
    try {
      const r = await tokenReport(t.address, { trades: 0, maxAge: 600000 });
      tokens.push({ name: r.name, symbol: r.symbol, address: r.address, status: r.status, level: r.risk.level,
        high_signs: r.risk.signs.filter(s => s.level === 'high').length, signs: r.risk.signs.length, first_sign: r.risk.signs[0]?.text ?? null, volume24_usd: r.volume24_usd });
    } catch (e) {
      tokens.push({ name: t.name, symbol: t.symbol, address: t.address, status: t.status, level: 'failed', error: e.message });
    }
  }
  const counts = tally(tokens.map(t => t.level));
  return { counts, summary: summary(counts), tokens,
    note: 'Warning signs, not a probability. A token with no signs can still be a scam or lose all its value.', attribution: ATTRIBUTION };
}
// SOL, USDC and USDT are the other side of most pools, so they are not the token that is trending.
const BASE_SKIP = new Set(['So11111111111111111111111111111111111111112', 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB']);
// The tokens of the pools trending on Solana right now, in trending order, each listed once.
export function trendingTokens(res, limit = 10) {
  const byId = Object.fromEntries((res?.included ?? []).map(t => [t.id, t.attributes]));
  const seen = new Set(), list = [];
  for (const p of res?.data ?? []) {
    const a = byId[p.relationships?.base_token?.data?.id];
    if (!a?.address || seen.has(a.address) || BASE_SKIP.has(a.address)) continue;
    seen.add(a.address);
    list.push({ name: a.name, symbol: a.symbol, address: a.address });
    if (list.length >= limit) break;
  }
  return list;
}
export async function scanTrending(limit = 10, onProgress) {
  const list = trendingTokens(await cg('/networks/solana/trending_pools?include=base_token'), limit);
  if (!list.length) return { found: 0, counts: tally([]), summary: 'No trending Solana pools were returned.', tokens: [] };
  const s = await scanTokens(list, onProgress);
  return { found: list.length, verified: s.tokens.filter(t => t.status === 'verified').length, checked_at: new Date().toISOString(), ...s };
}
export async function scanName(query, onProgress) {
  const f = await findToken(query), list = f.best ? [f.best, ...f.others] : f.others;
  return { query: f.query, found: list.length, ...(list.length ? await scanTokens(list, onProgress) : { counts: tally([]), summary: f.note, tokens: [] }) };
}

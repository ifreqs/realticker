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

async function account(address, encoding) {
  const j = await getJson(RPC, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getAccountInfo', params: [address, { encoding }] }) });
  if (j.error || !j.result) throw new Error('Solana RPC error');
  return j.result.value?.data ?? null;
}
const rawBytes = async address => { const d = await account(address, 'base64'); return d && Uint8Array.from(atob(d[0]), c => c.charCodeAt(0)); };
async function mintAccount(address) {
  const p = (await account(address, 'jsonParsed'))?.parsed;
  if (p?.type !== 'mint') return null;
  return { ...mintControls(p.info), name_changeable: await nameChangeable(address, p.info, rawBytes).catch(() => null) };
}
const https = u => { try { return new URL(u).protocol === 'https:' ? u : null; } catch { return null; } };

export async function tokenReport(address, { trades = 10 } = {}) {
  const a = clean(address);
  if (!isAddress(a)) throw new Error('That is not a valid Solana address.');
  const hit = recent.get(a), fresh = hit && Date.now() - hit.at < 60000 ? hit : null;
  const res = fresh ? null : await cg('/networks/solana/tokens/multi/' + a + '?include=top_pools');
  const multi = fresh?.multi ?? res.data[0], pools = (fresh ? fresh.pools : res.included) ?? [];
  if (!multi) throw new Error('No token with trading pools was found at this address. It may be a wallet or a pool address.');
  const pool = multi.relationships?.top_pools?.data?.[0]?.id.replace('solana_', '');
  const [jup, info, mint, tr] = await Promise.all([
    fresh?.jup?.some(x => x.id === a) ? fresh.jup : jupiter(a), cg(`/networks/solana/tokens/${a}/info`).catch(() => null), mintAccount(a).catch(() => null),
    pool ? cg(`/networks/solana/pools/${pool}/trades?trade_volume_in_usd_greater_than=10`).catch(() => null) : null,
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
    recent_trades: tr && tr.data.slice(0, trades).map(({ attributes: x }) => ({ time: x.block_timestamp,
      side: x.to_token_address === a ? 'buy' : 'sell', usd: num(x.volume_in_usd), tx: x.tx_hash })),
    note: 'Verified means the token is listed on Coingecko and marked verified on Jupiter. It does not mean the token is safe or a good buy. Trades are from the top pool, $10 and over.',
    attribution: ATTRIBUTION,
  };
}

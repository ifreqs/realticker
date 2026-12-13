// End-to-end check over MCP with live data: node test/live.mjs
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
const c = new Client({ name: 'live', version: '1' });
await c.connect(new StdioClientTransport({ command: 'node', args: ['server.js'] }));
const call = async (name, a) => { const r = await c.callTool({ name, arguments: a }), t = r.content[0].text; console.log(`\n${name} ${JSON.stringify(a)} ${r.isError ? 'ERROR ' + t : t.length + ' bytes'}`); return r.isError ? null : JSON.parse(t); };
const wait = () => new Promise(r => setTimeout(r, 15000)); // keyless rate limit
for (const q of ['BONK', 'PREDICT', 'TRUMP', 'zzqqxxnotatoken']) {
  await wait();  const r = await call('find_token', { query: q }); if (!r) continue;
  console.log(r.note, '| best:', r.best?.address ?? 'none');
  console.table([r.best, ...r.others].filter(Boolean).slice(0, 7).map(t => ({ sym: t.symbol, name: t.name.slice(0, 18), addr: t.address.slice(0, 8), status: t.status, cg: t.on_coingecko, jup: t.jupiter_verified, liq: Math.round(t.liquidity_usd), vol: Math.round(t.volume24_usd) })));
}
await wait();
console.log(await call('token_report', { address: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', trades: 3 }));
await call('token_report', { address: '11111111111111111111111111111111' });
await c.close();

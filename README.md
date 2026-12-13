# RealTicker

**Live: https://ifreqs.github.io/realticker/**

Type a Solana ticker or paste a token address. See which token is verified, its key facts and its recent trades.

Anyone can create a token called BONK. RealTicker shows which one is listed on Coingecko and verified on Jupiter, and lists the others with the same name.

Data by [Coingecko API](https://www.coingecko.com/en/api).

## Screenshots

Searching for BONK (Dec 13, 2026): one token is verified, five others use the same name.

![Verified BONK result](screenshots/verified.png)

One of the others, opened from the same list:

![Unverified token with the same name](screenshots/copy.png)

## Website

The `docs` folder is a static site for GitHub Pages. It has no backend and needs no key: each visitor's browser calls the public APIs directly.

## MCP server

The same code also works inside AI tools. Needs Node.js 20 or newer.

```
npm install
npm test
node test/live.mjs
claude mcp add realticker -- node /full/path/to/realticker/server.js
```

| Tool | What it does |
|---|---|
| `find_token` | Finds the verified token for a ticker or name, and lists others with the same name |
| `token_report` | Price, liquidity, holders, mint/freeze authority and recent trades for one address |

Optional environment variables: `COINGECKO_API_KEY` (uses the Pro API) and `SOLANA_RPC`.

To run the website locally: `npx serve docs`, then open the address it prints.

Built from scratch in December 2026 for the Long Tail hackathon.

## What "verified" means

- **Verified:** listed on Coingecko and marked verified on Jupiter.
- **Partly verified:** only one of the two.
- **Not verified:** neither.

Verified does not mean safe, and it is not financial advice.

## How Coingecko API is used

Onchain endpoints: pool search, `tokens/multi`, token info and pool trades. They supply the Coingecko listing, price, liquidity, volume, top-10 holder share, links and trades.

## How Solana is used

Mint and freeze authority are read from the token's mint account through Solana RPC (`getAccountInfo`).

## Limits

- Only tokens with the exact same ticker or name are compared, and only those the search results return. There can be more copies.
- Recent trades come from the token's top pool and are $10 or more. Plain wallet-to-wallet transfers are not shown.
- Without a key, the public API allows only a few checks per minute.

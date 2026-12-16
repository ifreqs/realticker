<img src="docs/logo.svg" width="64" alt="RealTicker logo">

# RealTicker

**Live: https://ifreqs.github.io/realticker/**

Type a Solana ticker or paste a token address. See which token is verified, its key facts and its recent trades.

Anyone can create a token called BONK. RealTicker shows which one is listed on Coingecko and verified on Jupiter, and lists the others with the same name.

One click also checks the top 10 Solana tokens trending right now: which are verified, and which show warning signs.

Data by [Coingecko API](https://www.coingecko.com/en/api).

## Screenshots

Searching for BONK (Dec 13, 2026): one token is verified, five others use the same name.

![Verified BONK result](screenshots/verified.png)

One of the others, opened from the same list:

![Unverified token with the same name](screenshots/copy.png)

A risk check on an unverified token named Punch:

![Risk check with 6 warning signs](screenshots/risk.png)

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
| `token_report` | Price, liquidity, holders, risk warning signs, 30-day price, holder spread and recent trades for one address |
| `scan_name` | Runs the risk check on every token that shares a ticker or name, and counts each risk level |
| `scan_trending` | Takes the Solana tokens trending on Coingecko right now and shows which are verified and which show warning signs |

Optional environment variables: `COINGECKO_API_KEY` (uses the Pro API) and `SOLANA_RPC`.

To run the website locally: `npx serve docs`, then open the address it prints.

Built from scratch in December 2026 for the Long Tail hackathon.

## What "verified" means

- **Verified:** listed on Coingecko and marked verified on Jupiter.
- **Partly verified:** only one of the two.
- **Not verified:** neither.

Verified does not mean safe, and it is not financial advice.

## Risk check

Each report runs 15 checks and lists the warning signs it finds: active mint or freeze authority, permanent delegate, accounts frozen by default, transfer hook, transfer fee, Coingecko's honeypot flag, low liquidity, token age, creator holdings, top-10 share, few holders, a sharp price drop, almost no sellers, and missing verification.

- **High risk:** at least one serious sign.
- **Some warning signs:** only smaller signs.
- **No warning signs found:** nothing in this data. It does not mean the token is safe.
- **Not enough data:** more than half of the checks could not run.

It does not give a scam probability, because the thresholds are our own rules and have not been tested against past scams. Checks that could not run are listed as such. Issuers of verified tokens such as USDC keep mint and freeze authority on purpose, so there these count as smaller signs.

## Check all tokens with a name

After a ticker search, **Check all N tokens with this name** runs the risk check on every token in the list, one at a time, and sums it up. On Dec 15, 2026, PUNCH gave: *18 tokens checked: 16 high risk, 1 some warning signs, 1 no warning signs found.* The one with no signs was the verified token.

## How Coingecko API is used

Onchain endpoints: pool search, `tokens/multi`, token info, pool trades and pool OHLCV (daily closes for the 30-day price line). They supply the Coingecko listing, price, liquidity, volume, holder spread (top 10, 11 to 20, 21 to 40, everyone else), creator holdings, honeypot flag, 24-hour buyers and sellers, links and trades. Jupiter supplies the first trading date.

## How Solana is used

Mint and freeze authority, and Token-2022 controls (permanent delegate, transfer hook, transfer fee, default frozen state), are read from the token's mint account through Solana RPC (`getAccountInfo`).

**Name and logo link** shows whether someone can still change the token's name, ticker or logo link. It is read from the Metaplex metadata account, or from the mint itself for Token-2022 tokens that store their metadata there.

- **Can be changed:** an update authority (or metadata pointer authority) is still set.
- **Locked:** nobody can change that record. The files behind the link may still change if they are hosted on an ordinary server.

This is a fact, not a warning sign, and it is not part of the risk check. The verified BONK can still be changed, while some copies are locked.

## Limits

- Only tokens with the exact same ticker or name are compared, and only those the search results return. There can be more copies.
- Recent trades come from the token's top pool and are $10 or more. Plain wallet-to-wallet transfers are not shown.
- Without a key, the public API allows only a few checks per minute.

// Turns facts about a token into plain warning signs. It gives no probability: there is no tested model behind one.
const usd = n => '$' + Math.round(n).toLocaleString('en-US');
const thin = v => v < 100 ? 'Almost no money is left in its trading pools, so you may not be able to sell.' : `Only ${usd(v)} in trading pools, so selling can move the price a lot.`;
const DAY = 86400000;

// Reads the token-program controls that matter to a holder. `info` is parsed mint data from Solana RPC.
export function mintControls(info) {
  const ext = Object.fromEntries((info.extensions ?? []).map(e => [e.extension, e.state ?? {}]));
  const fee = ext.transferFeeConfig;
  return {
    mint_authority_active: !!info.mintAuthority, freeze_authority_active: !!info.freezeAuthority,
    permanent_delegate: !!ext.permanentDelegate?.delegate,
    transfer_hook: !!ext.transferHook?.programId,
    frozen_by_default: ext.defaultAccountState?.accountState === 'frozen',
    // The newer fee may only start next epoch, so take the higher of the two.
    transfer_fee_pct: fee ? Math.max(fee.newerTransferFee?.transferFeeBasisPoints ?? 0, fee.olderTransferFee?.transferFeeBasisPoints ?? 0) / 100 : 0,
  };
}

// Each check returns: null = could not be checked, '' = no sign, or [level, text].
export function riskCheck(t, now = Date.now()) {
  const m = t.controls, verified = t.status === 'verified';
  // Issuers of verified tokens such as USDC keep these powers on purpose, so there they are only worth knowing.
  const control = verified ? 'check' : 'high';
  const flag = (v, text, level = control) => (v == null ? null : v ? [level, text] : '');
  const steps = (v, high, check, text) => (v == null ? null : high(v) ? ['high', text(v)] : check(v) ? ['check', text(v)] : '');
  const age = t.first_pool_at ? (now - Date.parse(t.first_pool_at)) / DAY : null;
  const enoughTrades = t.buyers24 != null && t.buyers24 >= 20;
  const checks = {
    'Verification': t.status === 'not verified' ? ['check', 'Neither Coingecko nor Jupiter backs this token.'] : t.status === 'partly' ? ['check', 'Only one of the two sources backs this token.'] : '',
    'Honeypot flag': t.honeypot == null ? null : flag(t.honeypot, 'Coingecko flags this token as a honeypot: buyers may not be able to sell.', 'high'),
    'Mint authority': flag(m?.mint_authority_active, 'The creator can still make new tokens, which dilutes holders.'),
    'Freeze authority': flag(m?.freeze_authority_active, 'The creator can freeze tokens in your wallet.'),
    'Permanent delegate': flag(m?.permanent_delegate, 'One account can move or burn tokens from any wallet.'),
    'Default freeze': flag(m?.frozen_by_default, 'New token accounts start frozen, so you may not be able to sell.'),
    'Transfer hook': flag(m?.transfer_hook, 'A custom program runs on every transfer and could block it.', 'check'),
    'Transfer fee': steps(m?.transfer_fee_pct, v => v >= 10, v => v > 0, v => `Every transfer is charged a ${v}% fee.`),
    'Liquidity': verified ? (t.liquidity_usd == null ? null : t.liquidity_usd < 10000 ? ['check', thin(t.liquidity_usd)] : '')
      : steps(t.liquidity_usd, v => v < 10000, v => v < 50000, thin),
    'Token age': steps(age, v => v < 1, v => v < 7, v => v < 1 ? 'It started trading less than 24 hours ago.' : `It started trading ${Math.floor(v)} day${v < 2 ? '' : 's'} ago.`),
    'Creator holdings': steps(t.creator_pct, v => v >= 20, v => v >= 5, v => `The creator wallet holds ${v.toFixed(1)}% of the supply.`),
    'Top 10 wallets': steps(t.top10_pct, v => !verified && v >= 80, v => v >= 50, v => `The top 10 wallets hold ${v.toFixed(1)}%. These can include pools and exchanges.`),
    'Holders': steps(t.holders, () => false, v => v < 100, v => `Only ${v} wallet${v === 1 ? '' : 's'} hold${v === 1 ? 's' : ''} it.`),
    'Price drop': steps(t.change24_pct, v => v <= -80, v => v <= -50, v => `The price fell ${v < -99 ? 'more than 99' : Math.abs(v).toFixed(0)}% in 24 hours.`),
    'Sellers': t.buyers24 == null || t.sellers24 == null ? null : enoughTrades && t.sellers24 < t.buyers24 * 0.05 ? ['high', `${t.buyers24} wallets bought in 24 hours but only ${t.sellers24} sold. Selling may be blocked.`] : '',
    'Creator history': t.creator_tokens == null ? null : !verified && t.creator_tokens >= 50 ? ['check', `The creator wallet has made ${t.creator_tokens.toLocaleString('en-US')} tokens.`] : '',
  };
  const all = Object.entries(checks);
  const signs = all.filter(([, r]) => r).map(([name, [level, text]]) => ({ name, level, text })).sort((a, b) => (a.level === 'high' ? 0 : 1) - (b.level === 'high' ? 0 : 1));
  const unknown = all.filter(([, r]) => r === null).map(([n]) => n), passed = all.filter(([, r]) => r === '').map(([n]) => n);
  const level = signs.some(s => s.level === 'high') ? 'high' : unknown.length > all.length / 2 ? 'unknown' : signs.length ? 'some' : 'none';
  return { level, signs, passed, unknown,
    note: 'These are warning signs, not a probability. A token with no signs can still be a scam or lose all its value.' };
}

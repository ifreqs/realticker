// Finds out who can still rename a token. Reads Solana accounts only. No dependencies.
const A = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const NOBODY = '11111111111111111111111111111111'; // system program: it cannot sign, so it counts as "no one"
const METADATA_PROGRAM = 'metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s';

export function decode58(s) {
  let n = 0n;
  for (const c of s) n = n * 58n + BigInt(A.indexOf(c));
  const out = new Uint8Array(32);
  for (let i = 31; i >= 0; i--) { out[i] = Number(n & 255n); n >>= 8n; }
  return out;
}
export function encode58(bytes) {
  let n = bytes.reduce((x, b) => (x << 8n) + BigInt(b), 0n), s = '';
  while (n) { s = A[Number(n % 58n)] + s; n /= 58n; }
  for (const b of bytes) { if (b) break; s = '1' + s; }
  return s;
}

// A program address must not be a point on the ed25519 curve.
const P = 2n ** 255n - 19n;
const pow = (b, e) => { let r = 1n; for (b %= P; e; e >>= 1n, b = b * b % P) if (e & 1n) r = r * b % P; return r; };
const D = (P - 121665n) * pow(121666n, P - 2n) % P;
function onCurve(bytes) {
  let y = 0n;
  for (let i = 31; i >= 0; i--) y = (y << 8n) + BigInt(i === 31 ? bytes[i] & 127 : bytes[i]);
  const yy = y * y % P, x2 = (yy - 1n + P) * pow(D * yy + 1n, P - 2n) % P;
  return x2 === 0n || pow(x2, (P - 1n) / 2n) === 1n;
}
// The address where the Metaplex metadata program stores a token's name, ticker and logo link.
export async function metadataAddress(mint) {
  const text = s => new TextEncoder().encode(s), program = decode58(METADATA_PROGRAM);
  for (let bump = 255; bump >= 0; bump--) {
    const seed = [...text('metadata'), ...program, ...decode58(mint), bump, ...program, ...text('ProgramDerivedAddress')];
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(seed)));
    if (!onCurve(hash)) return encode58(hash);
  }
  return null;
}

// Metaplex account: key(1) authority(32) mint(32) name, symbol, uri (length + text) fee(2) creators(optional) sold(1) mutable(1)
export function parseMetadata(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let o = 65;
  for (let i = 0; i < 3; i++) o += 4 + v.getUint32(o, true);
  o += 2;
  o += b[o] ? 5 + 34 * v.getUint32(o + 1, true) : 1;
  if (o + 1 >= b.length) return null;
  return { authority: encode58(b.subarray(1, 33)), mutable: b[o + 1] === 1 };
}
const holder = a => (a && a !== NOBODY ? a : null);

// true = someone can still change the name, ticker or logo link. false = no one can. null = could not be read.
// `info` is parsed mint data, `getBytes(address)` returns the raw account or null when it does not exist.
export async function nameChangeable(mint, info, getBytes) {
  const ext = Object.fromEntries((info.extensions ?? []).map(e => [e.extension, e.state ?? {}]));
  if (holder(ext.metadataPointer?.authority)) return true; // can point the token at a different name
  if (ext.tokenMetadata) return !!holder(ext.tokenMetadata.updateAuthority);
  const bytes = await getBytes(await metadataAddress(mint));
  const m = bytes && parseMetadata(bytes);
  return m ? m.mutable && !!holder(m.authority) : null;
}

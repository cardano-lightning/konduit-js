import { sha512 } from "@noble/hashes/sha2.js";
import type { Ed25519Backend } from "../src/backend.js";
import { loadLibsodium } from "../src/libsodium.js";
import { loadNoble } from "../src/noble.js";

export const loadAll = async (): Promise<Ed25519Backend[]> => [
  await loadLibsodium(),
  await loadNoble(),
];

export const L = 2n ** 252n + 27742317777372353535851937790883648493n;
export const P = 2n ** 255n - 19n;

export const hex = (b: Uint8Array): string => Buffer.from(b).toString("hex");
export const fromHex = (s: string): Uint8Array =>
  new Uint8Array(Buffer.from(s, "hex"));

export const toLE = (n: bigint, length = 32): Uint8Array => {
  const out = new Uint8Array(length);
  for (let i = 0; i < length; i++, n >>= 8n) out[i] = Number(n & 0xffn);
  return out;
};

export const fromLE = (bytes: Uint8Array): bigint => {
  let n = 0n;
  for (let i = bytes.length - 1; i >= 0; i--) n = (n << 8n) | BigInt(bytes[i]!);
  return n;
};

export const concat = (...parts: Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
};

/** Deterministic byte stream (SHA-512 in counter mode), so failures reproduce. */
export const seededRandom = (seed: string) => {
  let counter = 0;
  let pool: Uint8Array = new Uint8Array(0);
  return (length: number): Uint8Array => {
    const out = new Uint8Array(length);
    let filled = 0;
    while (filled < length) {
      if (pool.length === 0)
        pool = sha512(new TextEncoder().encode(`${seed}:${counter++}`));
      const take = Math.min(pool.length, length - filled);
      out.set(pool.subarray(0, take), filled);
      pool = pool.subarray(take);
      filled += take;
    }
    return out;
  };
};

/** RFC 8032 secret expansion: clamped scalar and nonce prefix. */
export const expand = (
  secret: Uint8Array,
): { a: Uint8Array; prefix: Uint8Array } => {
  const h = sha512(secret);
  const a = h.slice(0, 32);
  a[0]! &= 248;
  a[31]! &= 63;
  a[31]! |= 64;
  return { a, prefix: h.slice(32) };
};

/** RFC 8032 signing over backend primitives, as cardano-keys does it. */
export const signWith = (
  b: Ed25519Backend,
  secret: Uint8Array,
  msg: Uint8Array,
): Uint8Array => {
  const { a, prefix } = expand(secret);
  const A = b.scalarMultBase(a);
  const r = b.scalarReduce(sha512(concat(prefix, msg)));
  const R = b.scalarMultBase(r);
  const k = b.scalarReduce(sha512(concat(R, A, msg)));
  return concat(R, b.scalarAdd(b.scalarMul(k, a), r));
};

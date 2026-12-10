import { Point } from "@noble/ed25519";
import { sha512 } from "@noble/hashes/sha2.js";
import type { Ed25519Backend, LoadBackend } from "./backend.js";

// Order of the base point.
const L = 2n ** 252n + 27742317777372353535851937790883648493n;

const G = Point.BASE;

const assertLength = (
  name: string,
  bytes: Uint8Array,
  length: number,
): void => {
  if (!(bytes instanceof Uint8Array) || bytes.length !== length) {
    throw new Error(`invalid ${name} length`);
  }
};

const fromLE = (bytes: Uint8Array): bigint => {
  let n = 0n;
  for (let i = bytes.length - 1; i >= 0; i--) n = (n << 8n) | BigInt(bytes[i]!);
  return n;
};

const to32LE = (n: bigint): Uint8Array => {
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++, n >>= 8n) out[i] = Number(n & 0xffn);
  return out;
};

const modL = (n: bigint): bigint => n % L;

// libsodium's ge25519_has_small_order rejects the 8 torsion points by their
// encoding. Decoding and checking 8·P = 0 is equivalent for every encoding
// that decodes.
const isSmallOrder = (p: Point): boolean => p.isSmallOrder();

const scalarMultBase = (scalar: Uint8Array): Uint8Array => {
  assertLength("scalar", scalar, 32);
  const masked = scalar.slice();
  masked[31]! &= 0x7f;
  // G has order L, so reducing first gives the same point and meets noble's
  // 0 < n < L requirement.
  const n = modL(fromLE(masked));
  if (n === 0n) throw new Error("scalar is 0");
  return G.multiply(n).toBytes();
};

const pointAdd = (p: Uint8Array, q: Uint8Array): Uint8Array => {
  assertLength("p", p, 32);
  assertLength("q", q, 32);
  // zip215 decoding is the lenient one: y < 2^255, x = 0 with sign bit allowed.
  // Point.fromBytes throws if the point is not on the curve.
  return Point.fromBytes(p, true).add(Point.fromBytes(q, true)).toBytes();
};

const scalarReduce = (wide: Uint8Array): Uint8Array => {
  assertLength("sample", wide, 64);
  return to32LE(modL(fromLE(wide)));
};

const scalarAdd = (a: Uint8Array, b: Uint8Array): Uint8Array => {
  assertLength("x", a, 32);
  assertLength("y", b, 32);
  // libsodium adds in 256 bits and drops the carry before reducing.
  return to32LE(modL((fromLE(a) + fromLE(b)) % 2n ** 256n));
};

const scalarMul = (a: Uint8Array, b: Uint8Array): Uint8Array => {
  assertLength("x", a, 32);
  assertLength("y", b, 32);
  return to32LE(modL(fromLE(a) * fromLE(b)));
};

const bytesEqual = (a: Uint8Array, b: Uint8Array): boolean => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
  return diff === 0;
};

// Mirrors libsodium's crypto_sign_ed25519_verify_detached. noble's own
// `verify` differs: it checks the cofactored equation and re-encodes R and A
// before hashing, so it is not used here.
const verify = (sig: Uint8Array, msg: Uint8Array, pub: Uint8Array): boolean => {
  assertLength("signature", sig, 64);
  assertLength("publicKey", pub, 32);
  const rBytes = sig.subarray(0, 32);
  const s = fromLE(sig.subarray(32, 64));
  if (s >= L) return false;

  let R: Point, A: Point;
  try {
    // Strict decoding: rejects y >= p, and x = 0 with the sign bit set.
    R = Point.fromBytes(rBytes, false);
    A = Point.fromBytes(pub, false);
  } catch {
    return false;
  }
  if (isSmallOrder(R) || isSmallOrder(A)) return false;

  const h = modL(fromLE(sha512(new Uint8Array([...rBytes, ...pub, ...msg]))));
  const sG = s === 0n ? Point.ZERO : G.multiply(s, false);
  const hA = h === 0n ? Point.ZERO : A.multiply(h, false);
  return bytesEqual(sG.subtract(hA).toBytes(), rBytes);
};

const backend: Ed25519Backend = {
  name: "noble",
  scalarMultBase,
  pointAdd,
  scalarReduce,
  scalarAdd,
  scalarMul,
  verify,
};

/** Pure JS, nothing to load: resolves immediately. */
export const loadNoble: LoadBackend = async () => backend;

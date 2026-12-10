/**
 * The Ed25519 curve operations `@konduit/cardano-keys` needs, behind one
 * interface so the implementation can be swapped.
 *
 * Hashes, HMAC and randomness are not here: use `@noble/hashes` directly.
 *
 * The doc comments are the contract. They describe libsodium's behaviour
 * (the reference), and every backend must match it exactly, including when
 * it throws. `test/differential.test.ts` enforces this.
 *
 * Encoding: scalars and points are 32-byte little-endian, as in RFC 8032.
 * Every method throws on an input of the wrong length.
 */
export interface Ed25519Backend {
  readonly name: string;

  /**
   * Base-point multiplication, without clamping.
   *
   * Bit 255 of the scalar is ignored. Any other value is accepted, including
   * scalars >= L. Throws if the (masked) scalar is 0 mod L, since the result
   * would be the identity.
   */
  scalarMultBase(scalar: Uint8Array): Uint8Array;

  /**
   * Point addition. Decoding is lenient: a non-canonical y (p <= y < 2^255)
   * is reduced mod p and the sign bit of x = 0 is ignored. Throws if either
   * input is not on the curve. The result may be the identity.
   */
  pointAdd(p: Uint8Array, q: Uint8Array): Uint8Array;

  /** 64-byte little-endian input reduced mod L, 32-byte output. */
  scalarReduce(wide: Uint8Array): Uint8Array;

  /**
   * ((a + b) mod 2^256) mod L: the carry out of bit 256 is dropped before
   * reducing, as libsodium does. Equal to (a + b) mod L when a, b < L.
   */
  scalarAdd(a: Uint8Array, b: Uint8Array): Uint8Array;

  /** (a * b) mod L. Inputs may be any 32-byte value, including >= L. */
  scalarMul(a: Uint8Array, b: Uint8Array): Uint8Array;

  /**
   * Strict RFC 8032 verification, matching libsodium (not ZIP-215):
   * rejects s >= L, small-order R, and a non-canonical or small-order
   * public key. The check is cofactorless: encode(s·G - h·A) must equal R
   * byte for byte. Throws if `sig` is not 64 bytes or `pub` not 32.
   */
  verify(sig: Uint8Array, msg: Uint8Array, pub: Uint8Array): boolean;
}

/** Async because libsodium must load its wasm; noble resolves immediately. */
export type LoadBackend = () => Promise<Ed25519Backend>;

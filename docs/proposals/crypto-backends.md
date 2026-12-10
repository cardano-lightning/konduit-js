# Proposal: `@konduit/crypto` with swappable backends

Status: steps 1–3 implemented, awaiting decision (step 4) · 2026-12-10

## Summary

Move every Ed25519 / hash primitive that `@konduit/cardano-keys` needs behind a
small backend interface in a new package, `@konduit/crypto`, with two
implementations: `libsodium` (today's behaviour) and `noble` (pure JS). Both run
against the same test vectors and a differential test. We then build the app
with each and decide on numbers, not guesses, whether libsodium earns its place.

## Context

libsodium is used only in `packages/cardano-keys` (`rfc8032.ts`,
`bip32Ed25519.ts`, `ready.ts`). Everything else in the workspace already uses
`@noble/*`:

| Package            | Crypto deps                                                                      |
| ------------------ | -------------------------------------------------------------------------------- |
| `cardano-keys`     | `libsodium-wrappers-sumo`, `@noble/hashes` (pbkdf2 in `cip3.ts`), `@scure/bip39` |
| `konduit-consumer` | `@noble/hashes` (sha2, blake2b, randomBytes)                                     |
| `bln`              | `@noble/secp256k1`, `@noble/hashes`                                              |
| `konduit-app`      | `@noble/ed25519`, `@noble/hashes` (`src/cardano/keys.ts`)                        |

Bundle cost, measured on the package files (not yet on a build):

| Module                                    | raw      | gzip   |
| ----------------------------------------- | -------- | ------ |
| `libsodium-sumo` (wasm inlined as base64) | 1,109 kB | 365 kB |
| `libsodium-wrappers-sumo`                 | 113 kB   | 14 kB  |
| `@noble/ed25519`                          | 25 kB    | 9 kB   |

The app's main chunk is 1,920 kB (615 kB gzip); libsodium is roughly two thirds
of it. libsodium also forces async init (`await ready` before first render in
`konduit-app/src/main.ts`, plus `test/setup.ts` in three packages) and emits a
`COMMONJS_VARIABLE_IN_ESM` build warning.

### The libsodium surface we actually use

`cardano-keys` does its own RFC 8032 signing and BIP32-Ed25519 derivation over
low-level primitives (extended keys rule out a high-level `sign(seed, msg)`).
The complete set of calls:

| libsodium call                            | Used for                                |
| ----------------------------------------- | --------------------------------------- |
| `crypto_hash_sha512`                      | key expansion, nonce, `hram`            |
| `crypto_hash_sha256`                      | chain code from root secret             |
| `crypto_auth_hmacsha512`                  | BIP32-Ed25519 child derivation          |
| `randombytes_buf`                         | secret generation                       |
| `crypto_scalarmult_ed25519_base_noclamp`  | public keys, `R = r·G`, soft derivation |
| `crypto_core_ed25519_add`                 | public (xpub) derivation                |
| `crypto_core_ed25519_scalar_reduce`       | `r`, `hram` mod L                       |
| `crypto_core_ed25519_scalar_add` / `_mul` | `s = r + hram·a mod L`                  |
| `crypto_sign_verify_detached`             | verification                            |

Ten functions. The hash/HMAC/random ones are already available from
`@noble/hashes` and WebCrypto; only the curve operations really differ.

## Design

### Package

```
packages/crypto/
  src/
    backend.ts        # the Ed25519Backend interface + shared types
    libsodium.ts      # libsodium implementation
    noble.ts          # @noble/ed25519 implementation
    index.ts          # re-exports backend.ts only (no implementation)
  test/
    vectors.test.ts   # runs every backend against the same vectors
    differential.test.ts
    bench.bench.ts    # vitest bench, per backend
```

End-to-end benchmarks (derive, sign, verify) and a cross-backend key test live
in `packages/cardano-keys/test/` (`bench.bench.ts`, `backends.test.ts`), since
`crypto` cannot depend on `cardano-keys`.

Subpath exports `@konduit/crypto/libsodium` and `@konduit/crypto/noble`, so a
consumer that imports one never bundles the other.

### Interface

Hashes stay on `@noble/hashes` directly; they are already in every bundle and
not in question. The backend covers only the curve:

```ts
export interface Ed25519Backend {
  readonly name: string;
  /** Base-point multiplication, no clamping. Bit 255 ignored; throws if scalar ≡ 0 mod L. */
  scalarMultBase(scalar: Uint8Array): Uint8Array;
  /** Point addition. Lenient decoding (non-canonical y reduced); throws if off-curve. */
  pointAdd(p: Uint8Array, q: Uint8Array): Uint8Array;
  /** 64-byte LE input reduced mod L, 32-byte output. */
  scalarReduce(wide: Uint8Array): Uint8Array;
  /** ((a + b) mod 2^256) mod L: the carry is dropped, as libsodium does. */
  scalarAdd(a: Uint8Array, b: Uint8Array): Uint8Array;
  /** (a · b) mod L. */
  scalarMul(a: Uint8Array, b: Uint8Array): Uint8Array;
  /** libsodium's verification exactly: see "Semantics" below. */
  verify(sig: Uint8Array, msg: Uint8Array, pub: Uint8Array): boolean;
}

/** Async because libsodium must load its wasm; noble resolves immediately. */
export type LoadBackend = () => Promise<Ed25519Backend>;
```

The full contract is in the doc comments in `packages/crypto/src/backend.ts`. It
is libsodium's behaviour, including when it throws (every method throws on a
wrong-length input); the noble backend must match it exactly, and the
differential test enforces it.

### How `cardano-keys` gets a backend

Two options:

1. **Injected.** Functions that touch the curve take the backend as a parameter,
   or `cardano-keys` exposes `make(backend)` returning the API. Explicit,
   testable, no global state; changes the public API.
2. **Registered once.** `cardano-keys` keeps its API and reads a module-level
   backend set by `useBackend(await loadNoble())` at startup; calling anything
   before that throws. Smallest diff; same shape as today's `ready`.

Recommendation: **2 for the experiment**, since it keeps the diff to the call
sites and makes the A/B build a one-line change in `main.ts`. Revisit if we keep
both backends long term.

### Semantics pinned in the noble backend

Found by probing libsodium 1.0.21 (`libsodium-wrappers-sumo` 0.8.2) and by the
differential test:

- **Scalars ≥ L.** BIP32-Ed25519 scalars can exceed L. libsodium's `_noclamp`
  accepts them; noble's `Point.BASE.multiply` requires `0 < s < L`. Reduce mod L
  first (same point, since G has order L). libsodium also **clears bit 255**
  before multiplying and **throws** ("scalar is 0") when the result would be the
  identity; noble does the same.
- **`scalarAdd` drops the carry.** libsodium adds in 256 bits and discards the
  carry before reducing, so `add(2^255, 2^255) = 0`. Only differs from
  `(a + b) mod L` for inputs ≥ L, but matched anyway.
- **`pointAdd` decodes leniently.** Non-canonical y (p ≤ y < 2^255) is reduced
  and the sign bit of x = 0 is ignored; off-curve input throws; the identity is
  a valid result. This is noble's ZIP-215 decoding.
- **Verification: noble's `verify` cannot be used, even with
  `{ zip215: false }`.** libsodium rejects s ≥ L, small-order R, and a
  non-canonical or small-order A, then checks the _cofactorless_ equation
  `encode(s·G − h·A) == R` byte for byte, hashing the raw R and A bytes. noble
  checks the _cofactored_ equation and does not reject small-order R, so it
  accepts signatures with a torsion component (mixed-order A or R) that
  libsodium rejects. The noble backend implements libsodium's algorithm on top
  of noble's `Point`. Cardano's ledger verifies via libsodium, so this is what
  we want.
- **Encoding.** All scalars and points 32-byte little-endian, as libsodium.

## Assessment

What we measure, and what would decide it.

| Criterion   | How                                                                                                                                                                                                    | Decides against libsodium if                                 |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| Bundle size | `yarn build` of `konduit-app` with each backend; record main chunk raw and gzip, and precache total                                                                                                    | Saving is material (expected ~1.2 MB raw / ~380 kB gzip)     |
| Startup     | Time from navigation to first render, cold cache, mid-range phone                                                                                                                                      | noble removes a visible delay                                |
| Speed       | `vitest bench`: derive 1852 path, sign 1 kB, verify                                                                                                                                                    | noble is fast enough for wallet use (single-digit ms per op) |
| Correctness | Existing `test-vectors.json` (cardano-signer) for both backends; differential test of every interface method on random inputs, including scalars ≥ L, 0, and malformed/small-order points for `verify` | Any mismatch is a blocker for noble until fixed              |
| Security    | noble: audited, aims for constant time in JS. libsodium: C, constant-time by construction. Compare against our threat model (client-side wallet, keys in the browser)                                  | We accept JS-level timing guarantees for client-side signing |
| Maintenance | Deps removed, async init removed, build warnings removed                                                                                                                                               | Fewer moving parts with no loss elsewhere                    |

### Results

Measured 2026-12-10 on a desktop (Linux, Node, `yarn build` of `konduit-app`).

**Bundle size.** Only the main chunk changes.

|           | main chunk raw   | main chunk gzip | precache total    |
| --------- | ---------------- | --------------- | ----------------- |
| libsodium | 1,919.58 kB      | 613.00 kB       | 3,600.03 KiB      |
| noble     | 706.20 kB        | 233.14 kB       | 2,415.09 KiB      |
| saving    | −1,213 kB (−63%) | −380 kB (−62%)  | −1,185 KiB (−33%) |

The noble bundle contains no libsodium code, and the `COMMONJS_VARIABLE_IN_ESM`
warning goes away with it.

**Startup.** Not measured on a phone. Proxy in Node on the desktop: importing
libsodium takes ~30 ms plus ~10–13 ms for `ready` (wasm instantiation);
importing `@noble/ed25519` takes ~1.5 ms. On a mid-range phone expect several
times that, on top of downloading and parsing 380 kB more gzip. Worth confirming
on a device before deciding on startup alone.

**Speed.** Mean time per operation, `yarn bench` in `cardano-keys` (end to end)
and `crypto` (primitives):

| Operation                   | libsodium | noble   | ratio |
| --------------------------- | --------- | ------- | ----- |
| derive m/1852'/1815'/0'/0/0 | 0.22 ms   | 0.51 ms | 2.3×  |
| sign 1 kB                   | 0.13 ms   | 0.43 ms | 3.3×  |
| verify 1 kB                 | 0.11 ms   | 1.78 ms | 16×   |
| `scalarMultBase`            | 0.043 ms  | 0.18 ms | 4.2×  |
| `pointAdd`                  | 0.023 ms  | 0.20 ms | 8.8×  |

noble is slower everywhere, but every operation is under 2 ms, well inside
"single-digit ms" for a wallet that signs a handful of things per user action.
Verify is the slowest because it is a variable-base multiplication (`h·A`) in
BigInt with no precomputation; the app rarely verifies.

**Correctness.** All tests pass on both backends: `packages/crypto` runs the RFC
8032 vectors and a differential test (every method against libsodium on random
inputs plus crafted cases: scalars ≥ L, 0, 2^255, all 8 small-order points,
non-canonical encodings, mixed-order A and R, forgeries against small-order
keys, wrong lengths). `cardano-keys` runs the cardano-signer vectors on both,
plus a cross-backend test of private and public (xpub) derivation over soft and
hardened paths. Each guard in the noble `verify` was checked to be load-bearing
by removing it and confirming a test fails. The differential test found two real
divergences, both now fixed (the `scalarAdd` carry, and noble's own `verify`;
see "Semantics").

**Security.** Unchanged from the table above: noble's base-point multiplication
uses a constant-time-oriented wNAF with fake-point additions, but JS BigInt
gives no hard timing guarantees. `verify` touches only public data, so its
variable-time multiplication is not a concern.

**Maintenance.** With noble the app drops `libsodium-wrappers-sumo`, its wasm
and the build warning. The async load stays for now (`LoadBackend` is async for
libsodium's sake) but would become synchronous if libsodium goes.

## Plan

1. ✅ Create `packages/crypto` with the interface and the libsodium backend.
   Port `cardano-keys` to it (option 2: `useBackend`, replacing `ready`). No
   behaviour change; all existing tests pass. The app and test setups still use
   libsodium.
2. ✅ Add the noble backend. Run vectors + differential tests against both.
3. ✅ Add benchmarks (`yarn bench` in `crypto` and `cardano-keys`). Build the
   app with each backend and fill in the numbers above. Still open: startup on a
   real phone.
4. Decide: drop libsodium, keep it, or keep both behind the interface. If we
   drop it, `ready`/`useBackend` can become synchronous and the `test/setup.ts`
   files go away.

## Risks and open questions

- The differential test is only as good as its edge cases. The `verify`
  strictness cases are deliberately constructed (see Results), but the test only
  compares against the libsodium version installed; a libsodium upgrade that
  changes behaviour would show up as a test failure, not silently.
- `konduit-app/src/cardano/keys.ts` is a separate, naive Ed25519 path on
  `@noble/ed25519`. Should it move onto `cardano-keys` as part of this?
- Does `konduit-consumer`'s wasm (`konduit_wasm`, 1.3 MB) duplicate any of this
  crypto? If so, a third "backend" may be worth measuring.
- Should `bln`'s secp256k1 use eventually live in `@konduit/crypto` too, or is
  this package Ed25519-only?

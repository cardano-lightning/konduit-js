# noble's Ed25519 `verify` is not libsodium's

2026-12-10 · found while implementing [ADR 0001](../adr/0001-ed25519-backend.md)

## Finding

`@noble/ed25519` `verify(sig, msg, pub, { zip215: false })` accepts signatures
that libsodium's `crypto_sign_verify_detached` rejects. Cardano's ledger
verifies with libsodium, so noble's `verify` must not be used where results have
to match the chain.

## Why

| Check                                  | libsodium 1.0.21                                     | noble 3.0.1, `zip215: false`             |
| -------------------------------------- | ---------------------------------------------------- | ---------------------------------------- |
| s < L                                  | yes                                                  | yes                                      |
| small-order R rejected                 | yes                                                  | **no**                                   |
| small-order / non-canonical A rejected | yes                                                  | yes                                      |
| equation                               | cofactorless: `encode(s·G − h·A) == R` byte for byte | **cofactored**: `8·(R + h·A − s·G) == 0` |

So noble accepts a signature with a torsion component (A + T or R + T, T
small-order) whenever the cofactored equation holds; libsodium rejects it.

A side note. Client is not at risk from weaker verify: they use it only to
resync with server, not as something used on-chain.

## Fix

`packages/crypto/src/noble.ts` reimplements libsodium's algorithm on noble's
`Point`. `packages/crypto/test/differential.test.ts` covers it: "mixed-order
public key", "mixed-order R" and "small-order R" fail with noble's built-in
`verify`.

## Other libsodium behaviour matched in the noble backend

- `crypto_scalarmult_ed25519_base_noclamp` clears bit 255 and throws if the
  result would be the identity.
- `crypto_core_ed25519_scalar_add` drops the carry out of bit 256 before
  reducing mod L.
- `crypto_core_ed25519_add` decodes leniently (non-canonical y reduced mod p).

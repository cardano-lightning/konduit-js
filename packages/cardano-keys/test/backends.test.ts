// The vectors in index.test.ts only cover CIP-1852 paths. This checks the
// rest of the key API produces identical bytes on every backend, including
// public (xpub) derivation, which is the only user of `pointAdd`.
import { describe, expect, it } from "vitest";
import { loadLibsodium } from "@konduit/crypto/libsodium";
import { loadNoble } from "@konduit/crypto/noble";
import type { Ed25519Backend } from "@konduit/crypto";
import { sha512 } from "@noble/hashes/sha2.js";
import { useBackend } from "../src/index";
import { derivePrivatePath, derivePublicPath } from "../src/cip1852";
import {
  ChainCode,
  type DerivationIdx,
  Ed25519XPrv,
  type Ed25519XPub,
  extractExpandedSecret,
  HardenedIdx,
  NonHardenedIdx,
} from "../src/bip32Ed25519";
import {
  Ed25519PublicKey,
  Ed25519Secret,
  sign,
  type Ed25519Signature,
  unsafeUnwrap,
  verify,
} from "../src/rfc8032";

const backends = [await loadLibsodium(), await loadNoble()];

// Deterministic inputs so a mismatch reproduces.
const bytes = (label: string, n: number): Uint8Array =>
  sha512(new TextEncoder().encode(label)).slice(0, n);
const xprvFrom = (label: string): Ed25519XPrv => {
  const raw = new Uint8Array(96);
  raw.set(sha512(new TextEncoder().encode(label)));
  raw.set(bytes(`${label}:cc`, 32), 64);
  raw[0]! &= 0xf8;
  raw[31] = (raw[31]! & 0x1f) | 0x40;
  return unsafeUnwrap(Ed25519XPrv.fromBytes(raw));
};

const soft = (n: number) => unsafeUnwrap(NonHardenedIdx.fromNumber(n));
const hard = (n: number) => unsafeUnwrap(HardenedIdx.fromNumber(n));
const softPaths: NonHardenedIdx[][] = [
  [soft(0)],
  [soft(1), soft(2)],
  [soft(0), soft(2 ** 31 - 1), soft(7), soft(42)],
];
const mixedPaths: DerivationIdx[][] = [
  [hard(0)],
  [hard(1), soft(2)],
  [hard(1852), hard(1815), hard(0), soft(2), soft(19)],
];

const xpubOf = (xprv: Ed25519XPrv): Ed25519XPub => {
  const pk = Ed25519PublicKey.fromExpandedSecret(extractExpandedSecret(xprv));
  const out = new Uint8Array(64);
  out.set(pk);
  out.set(ChainCode.fromXPrv(xprv), 32);
  return out as Ed25519XPub;
};

const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");

/** Everything the key API produces for one root, as hex. */
const transcript = (backend: Ed25519Backend, label: string): string[] => {
  useBackend(backend);
  const root = xprvFrom(label);
  const out: string[] = [];
  const msg = bytes(`${label}:msg`, 64);
  for (const path of [...softPaths, ...mixedPaths]) {
    const child = derivePrivatePath(root, path);
    const pub = Ed25519PublicKey.fromExpandedSecret(
      extractExpandedSecret(child),
    );
    out.push(hex(child), hex(pub));
  }
  for (const path of softPaths) {
    // Soft derivation commutes with taking the public key.
    const viaPub = derivePublicPath(xpubOf(root), path);
    expect(hex(viaPub)).toBe(hex(xpubOf(derivePrivatePath(root, path))));
    out.push(hex(viaPub));
  }
  const secret = unsafeUnwrap(
    Ed25519Secret.fromBytes(bytes(`${label}:secret`, 32)),
  );
  const sig = sign(msg, secret);
  const pub = Ed25519PublicKey.fromSecret(secret);
  expect(verify(msg, sig, pub)).toBe(true);
  const bad = sig.slice() as Ed25519Signature;
  bad[0]! ^= 1;
  expect(verify(msg, bad, pub)).toBe(false);
  out.push(hex(sig), hex(pub));
  return out;
};

describe("every backend produces identical keys and signatures", () => {
  const [reference, ...others] = backends;
  it.each(others.map((b) => [b.name, b] as const))(
    "%s matches libsodium",
    (_, b) => {
      for (let i = 0; i < 10; i++) {
        expect(transcript(b, `root-${i}`)).toStrictEqual(
          transcript(reference!, `root-${i}`),
        );
      }
    },
  );
});

// End-to-end key operations, libsodium vs noble side by side.
// Run with `yarn bench`.
import { it } from "vitest";
import { loadLibsodium } from "@konduit/crypto/libsodium";
import { loadNoble } from "@konduit/crypto/noble";
import { sha512 } from "@noble/hashes/sha2.js";
import {
  useBackend,
  Ed25519RootPrivateKey,
  KeyIndex,
  KeyRole,
  WalletIndex,
} from "../src/index";
import { Ed25519XPrv } from "../src/bip32Ed25519";
import { unsafeUnwrap } from "../src/rfc8032";

const backends = [await loadLibsodium(), await loadNoble()];

const raw = new Uint8Array(96);
raw.set(sha512(new TextEncoder().encode("bench root")));
raw.set(sha512(new TextEncoder().encode("bench cc")).subarray(0, 32), 64);
raw[0]! &= 0xf8;
raw[31] = (raw[31]! & 0x1f) | 0x40;
const root = new Ed25519RootPrivateKey(
  unsafeUnwrap(Ed25519XPrv.fromBytes(raw)),
);
const kB = new Uint8Array(1024).map((_, i) => i);

const derive = () =>
  root.deriveSigningKey(
    WalletIndex.fromSmallInt(0),
    KeyRole.External,
    KeyIndex.fromSmallInt(0),
  );

const fixtures = new Map(
  backends.map((b) => {
    useBackend(b);
    const sKey = derive();
    return [
      b,
      { sKey, vKey: sKey.toVerificationKey(), sig: sKey.sign(kB) },
    ] as const;
  }),
);

it("derive m/1852'/1815'/0'/0/0", async ({ bench }) => {
  await bench.compare(
    ...backends.map((b) =>
      bench(b.name, { beforeAll: () => useBackend(b) }, () => {
        derive();
      }),
    ),
  );
});

it("sign 1 kB", async ({ bench }) => {
  await bench.compare(
    ...backends.map((b) =>
      bench(b.name, { beforeAll: () => useBackend(b) }, () => {
        fixtures.get(b)!.sKey.sign(kB);
      }),
    ),
  );
});

it("verify 1 kB", async ({ bench }) => {
  await bench.compare(
    ...backends.map((b) => {
      const { vKey, sig } = fixtures.get(b)!;
      return bench(b.name, { beforeAll: () => useBackend(b) }, () => {
        vKey.verify(kB, sig);
      });
    }),
  );
});

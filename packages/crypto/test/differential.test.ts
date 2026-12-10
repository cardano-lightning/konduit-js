// Every non-reference backend must agree with libsodium on every input:
// same output bytes, or both throw.
import { describe, expect, it } from "vitest";
import { Point } from "@noble/ed25519";
import { sha512 } from "@noble/hashes/sha2.js";
import type { Ed25519Backend } from "../src/backend.js";
import {
  concat,
  expand,
  fromLE,
  hex,
  L,
  loadAll,
  P,
  seededRandom,
  signWith,
  toLE,
} from "./helpers.js";

const [reference, ...others] = await loadAll();
const ref = reference!;

const SEED = "konduit-crypto-differential";
const RANDOM_CASES = 300;

type Outcome = { ok: string } | { throws: true };
const run = (f: () => Uint8Array | boolean): Outcome => {
  try {
    const r = f();
    return { ok: typeof r === "boolean" ? String(r) : hex(r) };
  } catch {
    return { throws: true };
  }
};

const byte = (n: number) => new Uint8Array([n]);

// --- Interesting inputs -----------------------------------------------------

const scalarEdgeCases: bigint[] = [
  0n,
  1n,
  2n,
  8n,
  L - 1n,
  L,
  L + 1n,
  2n * L,
  8n * L,
  8n * L + 1n,
  2n ** 252n,
  2n ** 254n,
  2n ** 255n - 1n,
  2n ** 255n,
  2n ** 255n + 1n,
  2n ** 255n + L,
  2n ** 256n - 1n,
];

// All 8 small-order points: the torsion component L·Q of some point Q,
// picked so it has order exactly 8, and its multiples.
const torsionPoints = (): Point[] => {
  for (let y = 2n; ; y++) {
    let q: Point;
    try {
      q = Point.fromBytes(toLE(y), false);
    } catch {
      continue;
    }
    const t = q.multiply(L - 1n, false).add(q);
    if (!t.double().double().is0()) {
      const out: Point[] = [Point.ZERO];
      for (let i = 1; i < 8; i++) out.push(out[i - 1]!.add(t));
      return out;
    }
  }
};
const torsion = torsionPoints();
const torsionBytes = torsion.map((t) => t.toBytes());

// Non-canonical encodings: y in [p, 2^255) for y - p in 0..18, with and
// without the sign bit. Some decode (on curve), some do not.
const nonCanonical: Uint8Array[] = [];
for (let d = 0n; d < 19n; d++) {
  const enc = toLE(P + d);
  nonCanonical.push(enc);
  const neg = enc.slice();
  neg[31]! |= 0x80;
  nonCanonical.push(neg);
}

// The identity and (0, -1) with the sign bit set (x = 0, "negative").
const signedZeroX = [toLE(1n), toLE(P - 1n)].map((b) => {
  const c = b.slice();
  c[31]! |= 0x80;
  return c;
});

const rnd = seededRandom(SEED);
const randomPoints = Array.from({ length: 20 }, () =>
  ref.scalarMultBase(rnd(32)),
);

const pointCases: Uint8Array[] = [
  ...randomPoints,
  ...torsionBytes,
  ...nonCanonical,
  ...signedZeroX,
  // Honest point plus torsion: on the curve, not in the prime-order subgroup.
  ...torsion
    .slice(1)
    .map((t) => Point.fromBytes(randomPoints[0]!).add(t).toBytes()),
  new Uint8Array(32),
  new Uint8Array(32).fill(0xff),
];

// --- Tests ------------------------------------------------------------------

describe.each(others)("$name agrees with libsodium", (b: Ed25519Backend) => {
  const agree = (f: (x: Ed25519Backend) => Uint8Array | boolean) => {
    expect(run(() => f(b))).toStrictEqual(run(() => f(ref)));
  };

  describe("scalarMultBase", () => {
    it("edge-case scalars", () => {
      for (const s of scalarEdgeCases)
        agree((x) => x.scalarMultBase(toLE(s % 2n ** 256n)));
    });
    it("random scalars", () => {
      const rnd = seededRandom(`${SEED}:smb`);
      for (let i = 0; i < RANDOM_CASES; i++) {
        const s = rnd(32);
        agree((x) => x.scalarMultBase(s));
      }
    });
    it("BIP32-Ed25519 shaped scalars (top bits 010, may exceed L)", () => {
      const rnd = seededRandom(`${SEED}:bip32`);
      for (let i = 0; i < RANDOM_CASES; i++) {
        const s = rnd(32);
        s[0]! &= 0xf8;
        s[31]! = (s[31]! & 0x1f) | 0x40;
        agree((x) => x.scalarMultBase(s));
      }
    });
    it("wrong lengths", () => {
      for (const n of [0, 31, 33, 64])
        agree((x) => x.scalarMultBase(new Uint8Array(n)));
    });
  });

  describe("pointAdd", () => {
    it("every pair of interesting points", () => {
      for (const p of pointCases)
        for (const q of pointCases) agree((x) => x.pointAdd(p, q));
    });
    it("random bytes", () => {
      const rnd = seededRandom(`${SEED}:add`);
      for (let i = 0; i < RANDOM_CASES; i++) {
        const p = rnd(32);
        agree((x) => x.pointAdd(p, randomPoints[i % randomPoints.length]!));
      }
    });
    it("wrong lengths", () => {
      agree((x) => x.pointAdd(new Uint8Array(31), randomPoints[0]!));
      agree((x) => x.pointAdd(randomPoints[0]!, new Uint8Array(33)));
    });
  });

  describe("scalar arithmetic", () => {
    const scalars = [...scalarEdgeCases.map((s) => toLE(s % 2n ** 256n))];
    const rnd = seededRandom(`${SEED}:sc`);
    for (let i = 0; i < 30; i++) scalars.push(rnd(32));

    it("scalarReduce", () => {
      const wide = [0n, L - 1n, L, 2n ** 512n - 1n, L * L, 2n ** 256n * L - 1n];
      for (const w of wide) agree((x) => x.scalarReduce(toLE(w, 64)));
      for (let i = 0; i < RANDOM_CASES; i++) {
        const w = rnd(64);
        agree((x) => x.scalarReduce(w));
      }
      for (const n of [32, 63, 65])
        agree((x) => x.scalarReduce(new Uint8Array(n)));
    });
    it("scalarAdd and scalarMul", () => {
      for (const a of scalars)
        for (const c of scalars) {
          agree((x) => x.scalarAdd(a, c));
          agree((x) => x.scalarMul(a, c));
        }
      agree((x) => x.scalarAdd(new Uint8Array(31), scalars[0]!));
      agree((x) => x.scalarMul(scalars[0]!, new Uint8Array(33)));
    });
  });

  describe("verify", () => {
    const rnd = seededRandom(`${SEED}:verify`);
    const msg = new TextEncoder().encode("konduit");

    const honest = Array.from({ length: 20 }, () => {
      const secret = rnd(32);
      const { a } = expand(secret);
      return {
        secret,
        a,
        pub: ref.scalarMultBase(a),
        sig: signWith(ref, secret, msg),
      };
    });

    it("valid signatures and tampered ones", () => {
      for (const { pub, sig } of honest) {
        agree((x) => x.verify(sig, msg, pub));
        agree((x) => x.verify(sig, concat(msg, byte(0)), pub));
        for (const i of [0, 31, 32, 63]) {
          const bad = sig.slice();
          bad[i]! ^= 1;
          agree((x) => x.verify(bad, msg, pub));
        }
      }
    });

    it("non-canonical s (s + L, s + 2L, ...)", () => {
      for (const { pub, sig } of honest) {
        const s = fromLE(sig.subarray(32));
        for (const k of [1n, 2n, 8n]) {
          if (s + k * L >= 2n ** 256n) continue;
          agree((x) =>
            x.verify(concat(sig.subarray(0, 32), toLE(s + k * L)), msg, pub),
          );
        }
      }
    });

    it("small-order, non-canonical and off-curve R and A", () => {
      const { pub, sig } = honest[0]!;
      for (const p of pointCases) {
        agree((x) => x.verify(concat(p, sig.subarray(32)), msg, pub));
        agree((x) => x.verify(sig, msg, p));
        // s = 0 with a small-order R and A: valid under some permissive rules.
        agree((x) => x.verify(concat(p, new Uint8Array(32)), msg, p));
        for (const t of torsionBytes)
          agree((x) => x.verify(concat(t, new Uint8Array(32)), msg, p));
      }
    });

    it("small-order R from the key holder (R = T, s = h·a)", () => {
      // s·G - h·A = identity, so only the small-order R check rejects the
      // identity R; for mixed-order A, s·G - h·(A + T') = -h·T' can hit any T.
      for (const { a, pub } of honest.slice(0, 5)) {
        for (const pubT of [
          pub,
          ...torsion.slice(1).map((t) => Point.fromBytes(pub).add(t).toBytes()),
        ]) {
          for (const R of torsionBytes) {
            const h = ref.scalarReduce(sha512(concat(R, pubT, msg)));
            agree((x) => x.verify(concat(R, ref.scalarMul(h, a)), msg, pubT));
          }
        }
      }
    });

    it("forgery for a small-order public key (A = T, 8 | h, sig = (r·G, r))", () => {
      // s·G - h·T = r·G when h·T = 0, so only the small-order A check rejects.
      for (const A of torsionBytes) {
        let found = 0;
        for (let i = 0; found < 3 && i < 200; i++) {
          const r = ref.scalarReduce(rnd(64));
          const R = ref.scalarMultBase(r);
          const h = fromLE(ref.scalarReduce(sha512(concat(R, A, msg))));
          if (h % 8n !== 0n) continue;
          found++;
          agree((x) => x.verify(concat(R, r), msg, A));
        }
        expect(found).toBe(3);
      }
    });

    it("mixed-order public key (A + T), signed honestly over A + T", () => {
      // Cofactored verification accepts these; libsodium (cofactorless)
      // accepts only when h·T = 0.
      for (const { a, pub } of honest.slice(0, 5)) {
        for (const t of torsion.slice(1)) {
          const pubT = Point.fromBytes(pub).add(t).toBytes();
          for (let i = 0; i < 8; i++) {
            const m = concat(msg, byte(i));
            const r = ref.scalarReduce(rnd(64));
            const R = ref.scalarMultBase(r);
            const h = ref.scalarReduce(sha512(concat(R, pubT, m)));
            const sig = concat(R, ref.scalarAdd(ref.scalarMul(h, a), r));
            agree((x) => x.verify(sig, m, pubT));
          }
        }
      }
    });

    it("mixed-order R (R + T)", () => {
      for (const { a, pub } of honest.slice(0, 5)) {
        for (const t of torsion.slice(1)) {
          const r = ref.scalarReduce(rnd(64));
          const RT = Point.fromBytes(ref.scalarMultBase(r)).add(t).toBytes();
          const h = ref.scalarReduce(sha512(concat(RT, pub, msg)));
          const sig = concat(RT, ref.scalarAdd(ref.scalarMul(h, a), r));
          agree((x) => x.verify(sig, msg, pub));
        }
      }
    });

    it("random bytes", () => {
      for (let i = 0; i < RANDOM_CASES; i++) {
        const sig = rnd(64);
        const pub = i % 2 ? rnd(32) : honest[i % honest.length]!.pub;
        agree((x) => x.verify(sig, msg, pub));
      }
    });

    it("wrong lengths", () => {
      const { pub, sig } = honest[0]!;
      agree((x) => x.verify(sig.subarray(0, 63), msg, pub));
      agree((x) => x.verify(concat(sig, byte(0)), msg, pub));
      agree((x) => x.verify(sig, msg, pub.subarray(0, 31)));
    });
  });
});

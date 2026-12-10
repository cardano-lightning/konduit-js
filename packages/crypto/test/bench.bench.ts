// Curve primitives, libsodium vs noble side by side. End-to-end numbers
// (derive, sign, verify) are in packages/cardano-keys/test/bench.bench.ts.
import { it } from "vitest";
import type { Ed25519Backend } from "../src/backend.js";
import { expand, loadAll, seededRandom, signWith } from "./helpers.js";

const backends = await loadAll();
const rnd = seededRandom("bench");
const scalar = rnd(32);
scalar[31]! &= 0x7f;
const wide = rnd(64);
const msg = rnd(1024);
const secret = rnd(32);

const fixtures = new Map(
  backends.map((b) => {
    const pub = b.scalarMultBase(expand(secret).a);
    const sig = signWith(b, secret, msg);
    if (!b.verify(sig, msg, pub))
      throw new Error(`${b.name}: bench signature does not verify`);
    return [b, { pub, sig }] as const;
  }),
);

const ops: [string, (b: Ed25519Backend) => unknown][] = [
  ["scalarMultBase", (b) => b.scalarMultBase(scalar)],
  ["pointAdd", (b) => b.pointAdd(fixtures.get(b)!.pub, fixtures.get(b)!.pub)],
  ["scalarReduce", (b) => b.scalarReduce(wide)],
  ["scalarMul", (b) => b.scalarMul(scalar, scalar)],
  ["sign 1 kB (from primitives)", (b) => signWith(b, secret, msg)],
  [
    "verify 1 kB",
    (b) => b.verify(fixtures.get(b)!.sig, msg, fixtures.get(b)!.pub),
  ],
];

for (const [name, op] of ops) {
  it(name, async ({ bench }) => {
    await bench.compare(
      ...backends.map((b) =>
        bench(b.name, () => {
          op(b);
        }),
      ),
    );
  });
}

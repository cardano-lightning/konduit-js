import { err, ok, type Result } from "neverthrow";
import type { JsonCodec, JsonError } from "../json/codecs.js";
import {
  json2BigIntCodec,
  json2BigIntThroughStringCodec,
} from "../json/codecs.js";
import type { Tagged } from "type-fest";
import type { Codec } from "../codec.js";
import * as codec from "../codec.js";
import type {
  Small,
  SmallPositive,
  ZeroToNine,
  OneToNine,
} from "./smallish.js";
import type { Json } from "../json.js";
import { mkOrdForScalar } from "../tagged.js";
import { cbor2IntCodec, type CborCodec } from "../cbor/codecs/sync.js";
import type { NonNegativeDecimal, PositiveDecimal } from "../decimals.js";
import { unwrapOrPanic } from "../neverthrow.js";

// Positive BigInt (> 0n)
export type PositiveBigInt = Tagged<bigint, "PositiveBigInt">;
export const bigInt2PositiveBigIntCodec: Codec<
  bigint,
  PositiveBigInt,
  JsonError
> = {
  deserialise: (value: bigint): Result<PositiveBigInt, JsonError> => {
    if (value <= 0n) {
      return err(`Expected positive bigint, got ${value}`);
    }
    return ok(value as PositiveBigInt);
  },
  serialise: (tagged: PositiveBigInt): bigint => tagged as bigint,
};
export const json2PositiveBigIntCodec: JsonCodec<PositiveBigInt> = codec.pipe(
  json2BigIntCodec,
  bigInt2PositiveBigIntCodec,
);
export const json2PositiveBigIntThroughStringCodec: JsonCodec<PositiveBigInt> =
  codec.pipe(json2BigIntThroughStringCodec, bigInt2PositiveBigIntCodec);
export const cbor2PositiveBigIntCodec: CborCodec<PositiveBigInt> = codec.pipe(
  cbor2IntCodec,
  bigInt2PositiveBigIntCodec,
);
export namespace PositiveBigInt {
  export const fromSmallNumber = (n: SmallPositive) =>
    BigInt(n) as PositiveBigInt;
  export const fromDigits = (
    n1: OneToNine,
    n2?: ZeroToNine,
    n3?: ZeroToNine,
    n4?: ZeroToNine,
    n5?: ZeroToNine,
    n6?: ZeroToNine,
    n7?: ZeroToNine,
    n8?: ZeroToNine,
    n9?: ZeroToNine,
    n10?: ZeroToNine,
    n11?: ZeroToNine,
    n12?: ZeroToNine,
    n13?: ZeroToNine,
    n14?: ZeroToNine,
    n15?: ZeroToNine,
    n16?: ZeroToNine,
    n17?: ZeroToNine,
    n18?: ZeroToNine,
    n19?: ZeroToNine,
  ): PositiveBigInt => {
    let digits = [
      n2,
      n3,
      n4,
      n5,
      n6,
      n7,
      n8,
      n9,
      n10,
      n11,
      n12,
      n13,
      n14,
      n15,
      n16,
      n17,
      n18,
      n19,
    ].filter((d): d is ZeroToNine => d !== undefined);
    let value = BigInt(n1);
    for (let digit of digits) {
      value = value * 10n + BigInt(digit);
    }
    return value as PositiveBigInt;
  };
  export const fromBigInt = (n: bigint) =>
    bigInt2PositiveBigIntCodec.deserialise(n);
  export const fromString = (s: string) => {
    try {
      const n = BigInt(s);
      return fromBigInt(n);
    } catch (e) {
      return err(`Invalid string for PositiveBigInt: ${s}`);
    }
  };
  // This can fail as the floor of a fraction can be zero.
  export const fromPositiveDecimalFloor = (d: PositiveDecimal) =>
    fromBigInt(BigInt(d.floor().toString()));
  export const fromJson = (n: Json) => json2PositiveBigIntCodec.deserialise(n);
  export const successor = (n: PositiveBigInt): PositiveBigInt =>
    (n + 1n) as PositiveBigInt;
  export const add = (a: PositiveBigInt, b: PositiveBigInt): PositiveBigInt =>
    (a + b) as PositiveBigInt;
  export const one = 1n as PositiveBigInt;
  export const multiply = (
    a: PositiveBigInt,
    b: PositiveBigInt,
  ): PositiveBigInt => (a * b) as PositiveBigInt;
  export const ord = mkOrdForScalar<PositiveBigInt>();
  export const jsonCodec = json2PositiveBigIntCodec;
  export const jsonThroughStringCodec = json2PositiveBigIntThroughStringCodec;
  export const cborCodec = cbor2PositiveBigIntCodec;
}

// Non-negative BigInt (>= 0n)
export type NonNegativeBigInt = Tagged<bigint, "NonNegativeBigInt">;
// TODO: In between migration - move those codecs directly into the namespace body.
export const bigInt2NonNegativeBigIntCodec: Codec<
  bigint,
  NonNegativeBigInt,
  JsonError
> = {
  deserialise: (value: bigint): Result<NonNegativeBigInt, JsonError> => {
    if (value < 0n) {
      return err(`Expected non-negative bigint, got ${value}`);
    }
    return ok(value as NonNegativeBigInt);
  },
  serialise: (tagged: NonNegativeBigInt): bigint => tagged as bigint,
};
export const json2NonNegativeBigIntCodec: JsonCodec<NonNegativeBigInt> =
  codec.pipe(json2BigIntCodec, bigInt2NonNegativeBigIntCodec);
export const json2NonNegativeBigIntThroughStringCodec: JsonCodec<NonNegativeBigInt> =
  codec.pipe(json2BigIntThroughStringCodec, bigInt2NonNegativeBigIntCodec);
export const cbor2NonNegativeBigIntCodec: CborCodec<NonNegativeBigInt> =
  codec.pipe(cbor2IntCodec, bigInt2NonNegativeBigIntCodec);
export namespace NonNegativeBigInt {
  export const fromPositiveBigInt = (n: PositiveBigInt) =>
    n as bigint as NonNegativeBigInt;
  export const fromSmallNumber = (n: Small) => BigInt(n) as NonNegativeBigInt;
  export const fromDigits = (
    n0: ZeroToNine,
    n1?: ZeroToNine,
    n2?: ZeroToNine,
    n3?: ZeroToNine,
    n4?: ZeroToNine,
    n5?: ZeroToNine,
    n6?: ZeroToNine,
    n7?: ZeroToNine,
    n8?: ZeroToNine,
    n9?: ZeroToNine,
    n10?: ZeroToNine,
    n11?: ZeroToNine,
    n12?: ZeroToNine,
    n13?: ZeroToNine,
    n14?: ZeroToNine,
    n15?: ZeroToNine,
    n16?: ZeroToNine,
    n17?: ZeroToNine,
    n18?: ZeroToNine,
    n19?: ZeroToNine,
  ): NonNegativeBigInt => {
    let digits = [
      n1,
      n2,
      n3,
      n4,
      n5,
      n6,
      n7,
      n8,
      n9,
      n10,
      n11,
      n12,
      n13,
      n14,
      n15,
      n16,
      n17,
      n18,
      n19,
    ].filter((d): d is ZeroToNine => d !== undefined);
    let value = BigInt(n0);
    for (let digit of digits) {
      value = value * 10n + BigInt(digit);
    }
    return value as NonNegativeBigInt;
  };
  export const fromBigInt = (n: bigint) =>
    bigInt2NonNegativeBigIntCodec.deserialise(n);
  export const fromNonNegativeDecimalFloor = (d: NonNegativeDecimal) => {
    return unwrapOrPanic(
      fromBigInt(BigInt(d.floor().toString())),
      `Conversion between NonNegativeDecimal and NonNegativeBigInt failed: ${d.toString()}!`,
    );
  };
  export const fromAbs = (n: bigint) => (n < 0n ? -n : n) as PositiveBigInt;
  export const fromJson = (n: Json) =>
    json2NonNegativeBigIntCodec.deserialise(n);
  export const successor = (n: NonNegativeBigInt): NonNegativeBigInt =>
    (n + 1n) as NonNegativeBigInt;

  export const zero = 0n as NonNegativeBigInt;
  export const add = (
    a: NonNegativeBigInt,
    b: NonNegativeBigInt,
  ): NonNegativeBigInt => (a + b) as NonNegativeBigInt;
  export const one = 1n as NonNegativeBigInt;
  export const multiply = (
    a: NonNegativeBigInt,
    b: NonNegativeBigInt,
  ): NonNegativeBigInt => (a * b) as NonNegativeBigInt;
  export const distance = (
    a: NonNegativeBigInt,
    b: NonNegativeBigInt,
  ): NonNegativeBigInt => (a >= b ? a - b : b - a) as NonNegativeBigInt;
  export const ord = mkOrdForScalar<NonNegativeBigInt>();
  export const jsonCodec = json2NonNegativeBigIntCodec;
  export const jsonThroughStringCodec =
    json2NonNegativeBigIntThroughStringCodec;
  export const cborCodec = cbor2NonNegativeBigIntCodec;
}

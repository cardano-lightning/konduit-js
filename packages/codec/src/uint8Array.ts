import * as hexString from "./hexString.js";
import type { HexString } from "./hexString.js";
import type { JsonCodec, JsonError } from "./json/codecs.js";
import { lmap, pipe, rmap, type Codec } from "./codec.js";
import { err, ok, Result } from "neverthrow";
import * as base64String from "./base64String.js";
import type { Json } from "./json.js";

// Uint8Array to Tagged Uint8Array Codec with validation. The tag is optional and only used for error messages.
export const mkTaggedUint8ArrayCodec = <T>(
  tag: string,
  validate: (arr: Uint8Array) => boolean,
): Codec<Uint8Array, T, JsonError> => {
  return {
    deserialise: (arr: Uint8Array): Result<T, JsonError> => {
      if (!validate(arr)) {
        if (tag) {
          return err(
            `Uint8Array validation failed for tagged type ${tag}. Value parsed: ${hexString.fromUint8Array(arr)}, value length: ${arr.length}`,
          );
        }
        return err("Uint8Array validation failed for tagged type");
      }
      return ok(arr as unknown as T);
    },
    serialise: (tagged: T): Uint8Array => {
      return tagged as unknown as Uint8Array;
    },
  };
};

export const mkTaggedHexStringCodec = <T>(
  tag: string,
  validate: (arr: Uint8Array) => boolean,
): Codec<HexString, T, JsonError> => {
  return lmap(
    mkTaggedUint8ArrayCodec(tag, validate),
    hexString.toUint8Array,
    hexString.fromUint8Array,
  );
};

// Narrower typing
export const stringCodec: Codec<string, Uint8Array, JsonError> = rmap(
  hexString.stringCodec,
  hexString.toUint8Array,
  hexString.fromUint8Array,
);
export const jsonCodec: JsonCodec<Uint8Array> =
  stringCodec as JsonCodec<Uint8Array>;

export const mkTaggedJsonCodec = <T>(
  tag: string,
  validate: (arr: Uint8Array) => boolean,
): JsonCodec<T> => {
  return pipe(hexString.jsonCodec, mkTaggedHexStringCodec<T>(tag, validate));
};

export const json2Uint8ArrayThroughBase64Codec = rmap(
  base64String.jsonCodec,
  base64String.toUint8Array,
  base64String.fromUint8Array,
);

export const concat = (arrays: Uint8Array[]): Uint8Array => {
  let total = 0;
  for (const a of arrays) total += a.length;
  const result = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    result.set(a, offset);
    offset += a.length;
  }
  return result;
};

export const writeUInt32LE = (
  arr: Uint8Array,
  value: number,
  offset: number,
): void => {
  new DataView(arr.buffer, arr.byteOffset, arr.byteLength).setUint32(
    offset,
    value,
    true,
  );
};

export const writeUInt8 = (
  arr: Uint8Array,
  value: number,
  offset: number,
): void => {
  new DataView(arr.buffer, arr.byteOffset, arr.byteLength).setUint8(
    offset,
    value,
  );
};

export const equal = (a: Uint8Array, b: Uint8Array): boolean => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] || 0) !== (b[i] || 0)) {
      return false;
    }
  }
  return a.length === b.length;
};

export const alloc = (size: number): Uint8Array => {
  return new Uint8Array(size);
};

export const toUtf8 = (str: string): Uint8Array => {
  return new TextEncoder().encode(str);
};

export const fromUtf8 = (arr: Uint8Array): string => {
  return new TextDecoder("utf-8", { fatal: false }).decode(arr);
};

export const readUInt16BE = (arr: Uint8Array, offset: number): number => {
  return new DataView(arr.buffer, arr.byteOffset + offset, 2).getUint16(
    0,
    false,
  );
};

export const writeUInt16BE = (
  arr: Uint8Array,
  value: number,
  offset: number,
): void => {
  new DataView(arr.buffer, arr.byteOffset + offset, 2).setUint16(
    0,
    value,
    false,
  );
};

export const readUInt32BE = (arr: Uint8Array, offset: number): number => {
  return new DataView(arr.buffer, arr.byteOffset + offset, 4).getUint32(
    0,
    false,
  );
};

export const writeUInt32BE = (
  arr: Uint8Array,
  value: number,
  offset: number,
): void => {
  new DataView(arr.buffer, arr.byteOffset + offset, 4).setUint32(
    0,
    value,
    false,
  );
};

export const readFloat32BE = (arr: Uint8Array, offset: number): number => {
  return new DataView(arr.buffer, arr.byteOffset + offset, 4).getFloat32(
    0,
    false,
  );
};

export const writeFloat32BE = (
  arr: Uint8Array,
  value: number,
  offset: number,
): void => {
  new DataView(arr.buffer, arr.byteOffset + offset, 4).setFloat32(
    0,
    value,
    false,
  );
};

export const readFloat64BE = (arr: Uint8Array, offset: number): number => {
  return new DataView(arr.buffer, arr.byteOffset + offset, 8).getFloat64(
    0,
    false,
  );
};

export const writeFloat64BE = (
  arr: Uint8Array,
  value: number,
  offset: number,
): void => {
  new DataView(arr.buffer, arr.byteOffset + offset, 8).setFloat64(
    0,
    value,
    false,
  );
};

export const toArrayBuffer = (uint8Array: Uint8Array): ArrayBuffer => {
  return uint8Array.buffer.slice(
    uint8Array.byteOffset,
    uint8Array.byteOffset + uint8Array.byteLength,
  ) as ArrayBuffer;
};

// Friendly helper for debugging.
//
// FIXME: It should be moved to a json module but it requires some
// rearrangement to avoid circular dependencies which we avoid.
export type Jsonifable = Json | Uint8Array;

export const jsonify = (data: Jsonifable): Json => {
  if (data instanceof Uint8Array) {
    return hexString.fromUint8Array(data);
  }
  if (Array.isArray(data)) {
    return data.map(jsonify);
  }
  if (typeof data === "object" && data !== null) {
    const result: { [key: string]: Json } = {};
    for (const key in data) {
      result[key] = jsonify(data[key]!);
    }
    return result;
  }
  return data;
};

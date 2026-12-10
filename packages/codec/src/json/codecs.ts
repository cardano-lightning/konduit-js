import { err, ok, type Result } from "neverthrow";
import type { Json } from "../json.js";
import {
  onBigInt,
  onBoolean,
  onArray,
  onObject,
  onNull,
  nullJson,
  onString,
  stringify,
  onNumber,
} from "../json.js";
import * as json from "../json.js";
import {
  altCodecs,
  mkIdentityCodec,
  pipe,
  type Codec,
  type Deserialiser,
  type ExtractCodecInput,
  type Serialiser,
  type UnionOfCodecsOutputs,
} from "../codec.js";

// We actually represent parsing errors as JSON too :-P
export type JsonError = Json;

export const toJsonError = (error: Json): JsonError => {
  return error as JsonError;
};

export type JsonSerialiser<O> = Serialiser<O, Json>;

export type JsonDeserialiser<O> = Deserialiser<Json, O, JsonError>;

export type JsonCodec<O> = Codec<Json, O, JsonError>;

export const mkParser = <T>(
  codec: JsonCodec<T>,
): ((jsonStr: string) => Result<T, JsonError>) => {
  return (jsonStr: string): Result<T, JsonError> => {
    return json.parse(jsonStr).match(
      (parsedJson) => codec.deserialise(parsedJson),
      (parseErr) => err(parseErr),
    );
  };
};

export const mkStringifier = <T>(
  codec: JsonCodec<T>,
): ((value: T) => string) => {
  return (value: T, indent = 2): string => {
    const jsonValue = codec.serialise(value);
    return json.stringify(jsonValue, undefined, indent);
  };
};

// Codec for string
export const json2StringCodec: JsonCodec<string> = {
  deserialise: onString(
    (val) =>
      err(`Expected string but got: ${stringify(val)}`) as Result<
        string,
        JsonError
      >,
  )(ok),
  serialise: (value: string) => value,
};

// Default codec for bigint
export const json2BigIntCodec: JsonCodec<bigint> = {
  deserialise: (val) => {
    const handleNumber = onNumber(
      (val) =>
        err(
          `Expected either number or bigint but got: ${stringify(val)}`,
        ) as Result<bigint, JsonError>,
    )((num) => {
      if (Number.isSafeInteger(num)) {
        return ok(BigInt(num));
      } else {
        return err(
          `Number value ${num} is outside safe integer range [${Number.MIN_SAFE_INTEGER}, ${Number.MAX_SAFE_INTEGER}]`,
        );
      }
    });
    return onBigInt(handleNumber)(ok)(val);
  },
  serialise: (value: bigint) => value as Json,
};

// Codec for bigint which is provided as a string
export const json2BigIntThroughStringCodec = pipe(json2StringCodec, {
  deserialise: (str: string) => {
    try {
      return ok(BigInt(str));
    } catch (e) {
      return err(`Invalid BigInt string: ${str}`);
    }
  },
  serialise: (bigInt: bigint) => bigInt.toString(),
});

export const json2NumberCodec: JsonCodec<number> = {
  deserialise: onNumber(
    (val) =>
      err(`Expected number but got: ${stringify(val)}`) as Result<
        number,
        JsonError
      >,
  )(ok),
  serialise: (value: number) => value,
};

export const json2NumberThroughStringCodec = pipe(json2StringCodec, {
  deserialise: (str: string) => {
    const num = Number(str);
    if (isNaN(num)) {
      return err(`Invalid number string: ${str}`);
    }
    if (num > Number.MAX_SAFE_INTEGER || num < Number.MIN_SAFE_INTEGER) {
      return err(
        `Number value ${num} is outside safe integer range [${Number.MIN_SAFE_INTEGER}, ${Number.MAX_SAFE_INTEGER}]`,
      );
    }
    return ok(num);
  },
  serialise: (num: number) => num.toString(),
});

// Codec for boolean
export const json2BooleanCodec: JsonCodec<boolean> = {
  deserialise: onBoolean(
    (val) =>
      err(`Expected boolean but got: ${stringify(val)}`) as Result<
        boolean,
        JsonError
      >,
  )(ok),
  serialise: (value: boolean) => value,
};

// Codec for null
export const json2NullCodec: JsonCodec<null> = {
  deserialise: onNull(
    (val) =>
      err(`Expected null but got: ${stringify(val)}`) as Result<
        null,
        JsonError
      >,
  )(() => ok(null)),
  serialise: () => nullJson,
};

export const json2ArrayCodec: JsonCodec<Json[]> = {
  deserialise: onArray(err("Expected array") as Result<Json[], JsonError>)(ok),
  serialise: (value: Json[]) => value,
};

export const json2ObjectCodec: JsonCodec<{ [key: string]: Json }> = {
  deserialise: onObject(
    (value: Json) =>
      err(`Expected object but got ${stringify(value)}`) as Result<
        { [key: string]: Json },
        JsonError
      >,
  )(ok),
  serialise: (value: { [key: string]: Json }) => value as Json,
};

export const identityCodec: JsonCodec<Json> = mkIdentityCodec();

// I'm not sure why but some parts of the original altCodecs type can be be unified with concrete parts of
// the JsonCodec, but some not. So I'm leaving this mutant here to help the TS compiler a bit :-P
export const altJsonCodecs = <Codecs extends readonly JsonCodec<any>[]>(
  codecs: [...Codecs],
  caseSerialisers: (
    ...serialisers: {
      [K in keyof Codecs]: Codecs[K] extends Codec<Json, infer O, any>
        ? Serialiser<O, Json>
        : never;
    }
  ) => Serialiser<
    UnionOfCodecsOutputs<Codecs>,
    ExtractCodecInput<Codecs[number]>
  >,
): Codec<
  ExtractCodecInput<Codecs[number]>,
  UnionOfCodecsOutputs<Codecs>,
  JsonError
> => {
  const combineErrs = (...errors: JsonError[]): JsonError => errors;

  return altCodecs(codecs, caseSerialisers, combineErrs as any);
};

export const optionalDeserialiser =
  <O>(deserialise: JsonDeserialiser<O>): JsonDeserialiser<O | undefined> =>
  (data: Json): Result<O | undefined, JsonError> => {
    if (data === null) {
      return ok(undefined);
    }
    return deserialise(data).map((value) => value as O | undefined);
  };

export const optional = <O>(codec: JsonCodec<O>): JsonCodec<O | undefined> => {
  return {
    deserialise: optionalDeserialiser(codec.deserialise),
    serialise: (value: O | undefined): Json => {
      if (value === undefined) {
        return nullJson;
      }
      return codec.serialise(value);
    },
  };
};

export const nullableDeserialiser =
  <O>(deserialise: JsonDeserialiser<O>): JsonDeserialiser<O | null> =>
  (data: Json): Result<O | null, JsonError> => {
    if (data === null) {
      return ok(null);
    }
    return deserialise(data).map((value) => value as O | null);
  };

export const nullable = <O>(codec: JsonCodec<O>): JsonCodec<O | null> => {
  return {
    deserialise: nullableDeserialiser(codec.deserialise),
    serialise: (value: O | null): Json => {
      if (value === null) {
        return nullJson;
      }
      return codec.serialise(value);
    },
  };
};

export const constant = <C extends string | number | boolean | bigint>(
  constant: C,
): JsonCodec<C> => {
  return {
    deserialise: (data: Json): Result<C, JsonError> => {
      if (data === constant) {
        return ok(constant);
      }
      return err(
        `Expected constant value ${constant}, got ${JSON.stringify(data)}`,
      );
    },
    serialise: (_value: C): Json => {
      return constant as Json;
    },
  };
};

// Type to extract the output type from a codec
type DeserialiserOutput<D> = D extends JsonDeserialiser<infer O> ? O : never;

type DeserialisersToObject<T extends Record<string, JsonDeserialiser<any>>> = {
  [K in keyof T]: DeserialiserOutput<T[K]>;
};

export const objectOfDeserialiser =
  <T extends Record<string, JsonDeserialiser<any>>>(fieldDeserialisers: T) =>
  (data: Json): Result<DeserialisersToObject<T>, JsonError> => {
    // Check if input is an object
    return onObject(
      (value: Json) =>
        err(`Expected object but got ${stringify(value)}`) as Result<
          { [key: string]: Json },
          JsonError
        >,
    )(ok)(data).match(
      (obj) => {
        const result: any = {};
        const errors: { [key: string]: Json } = {};
        let hasErrors = false;

        for (const fieldName in fieldDeserialisers) {
          const fieldDeserialise = fieldDeserialisers[fieldName]!;
          const fieldValue = obj[fieldName];

          // If field is missing, pass undefined to the codec
          const valueToDeserialise =
            fieldValue === undefined ? nullJson : fieldValue;
          fieldDeserialise(valueToDeserialise).match(
            (res) => (result[fieldName] = res),
            (error) => {
              errors[fieldName] = error;
              hasErrors = true;
            },
          );
        }
        if (hasErrors) {
          return err(errors);
        }
        return ok(result as DeserialisersToObject<T>);
      },
      (error) => err(error),
    );
  };

// Type to extract the output type from a codec
type CodecOutput<C> = C extends JsonCodec<infer O> ? O : never;

// Type to convert an object of codecs to an object of their output types
type CodecsToObject<T extends Record<string, JsonCodec<any>>> = {
  [K in keyof T]: CodecOutput<T[K]>;
};

export const objectOf = <T extends Record<string, JsonCodec<any>>>(
  fieldCodecs: T,
): JsonCodec<CodecsToObject<T>> => {
  return {
    deserialise: (data: Json): Result<CodecsToObject<T>, JsonError> => {
      // Check if input is an object
      return onObject(
        (value: Json) =>
          err(`Expected object but got ${stringify(value)}`) as Result<
            { [key: string]: Json },
            JsonError
          >,
      )(ok)(data).match(
        (obj) => {
          const result: any = {};
          const errors: { [key: string]: Json } = {};
          let hasErrors = false;

          for (const fieldName in fieldCodecs) {
            const fieldCodec = fieldCodecs[fieldName]!;
            const fieldValue = obj[fieldName];

            // If field is missing, pass undefined to the codec
            const valueToDeserialise =
              fieldValue === undefined ? nullJson : fieldValue;
            fieldCodec.deserialise(valueToDeserialise).match(
              (res) => (result[fieldName] = res),
              (error) => {
                errors[fieldName] = error;
                hasErrors = true;
              },
            );
          }
          if (hasErrors) {
            return err(errors);
          }
          return ok(result as CodecsToObject<T>);
        },
        (error) => err(error),
      );
    },
    serialise: (value: CodecsToObject<T>): Json => {
      const result: { [key: string]: Json } = {};
      for (const fieldName in fieldCodecs) {
        const fieldCodec = fieldCodecs[fieldName]!;
        const fieldValue = (value as any)[fieldName];
        if (fieldValue !== undefined) {
          result[fieldName] = fieldCodec.serialise(fieldValue);
        }
      }
      return result;
    },
  };
};

export const dictOfDeserialiser = <O>(
  deserialise: JsonDeserialiser<O>,
): JsonDeserialiser<{ [key: string]: O }> => {
  return (data: Json): Result<{ [key: string]: O }, JsonError> => {
    return onObject(
      (value: Json) =>
        err(`Expected object but got ${stringify(value)}`) as Result<
          { [key: string]: O },
          JsonError
        >,
    )((obj) => {
      const result: { [key: string]: O } = {};
      const errors: { [key: string]: Json } = {};
      let hasErrors = false;

      for (const key in obj) {
        const value = obj[key]!;
        const decoded = deserialise(value);

        if (decoded.isOk()) {
          result[key] = decoded.value;
        } else {
          errors[key] = decoded.error;
          hasErrors = true;
        }
      }

      if (hasErrors) {
        // Collect per-field errors as a JSON object
        return err(errors);
      }

      return ok(result);
    })(data);
  };
};

export const dictOf = <O>(
  codec: JsonCodec<O>,
): JsonCodec<{ [key: string]: O }> => {
  return {
    deserialise: (data: Json): Result<{ [key: string]: O }, JsonError> => {
      return onObject(
        (value: Json) =>
          err(`Expected object but got ${stringify(value)}`) as Result<
            { [key: string]: O },
            JsonError
          >,
      )((obj) => {
        const result: { [key: string]: O } = {};
        const errors: { [key: string]: Json } = {};
        let hasErrors = false;

        for (const key in obj) {
          const value = obj[key]!;
          const decoded = codec.deserialise(value);

          if (decoded.isOk()) {
            result[key] = decoded.value;
          } else {
            errors[key] = decoded.error;
            hasErrors = true;
          }
        }

        if (hasErrors) {
          // Collect per-field errors as a JSON object
          return err(errors);
        }

        return ok(result);
      })(data);
    },
    serialise: (value: { [key: string]: O }): Json => {
      const result: { [key: string]: Json } = {};
      for (const key in value) {
        const v = value[key]!;
        result[key] = codec.serialise(v);
      }
      return result;
    },
  };
};

export const arrayOfDeserialiser = <O>(
  deserialiser: JsonDeserialiser<O>,
): JsonDeserialiser<O[]> => {
  return (data: Json): Result<O[], JsonError> => {
    return onArray(
      (value: Json) =>
        err(`Expected array but got ${stringify(value)}`) as Result<
          O[],
          JsonError
        >,
    )((items) => {
      const result: O[] = [];
      const errors: JsonError[] = [];
      let hasErrors = false;

      for (const item of items) {
        const decoded = deserialiser(item);
        if (decoded.isOk()) {
          result.push(decoded.value);
        } else {
          errors.push(decoded.error);
          hasErrors = true;
        }
      }

      if (hasErrors) {
        // Collect per-element errors as a JSON array
        return err(errors as unknown as JsonError);
      }

      return ok(result);
    })(data);
  };
};

export const arrayOf = <O>(codec: JsonCodec<O>): JsonCodec<O[]> => {
  return {
    deserialise: arrayOfDeserialiser(codec.deserialise),
    serialise: (value: O[]): Json => {
      return value.map((v) => codec.serialise(v)) as Json;
    },
  };
};

export const tupleOf = <Codecs extends readonly JsonCodec<any>[]>(
  ...codecs: Codecs
): Codec<
  Json, // input: must be a Json array, enforced at runtime
  { [K in keyof Codecs]: Codecs[K] extends JsonCodec<infer O> ? O : never },
  JsonError
> => {
  type TupleOut = {
    [K in keyof Codecs]: Codecs[K] extends JsonCodec<infer O> ? O : never;
  };

  return {
    deserialise: (data: Json): Result<TupleOut, JsonError> => {
      return onArray(
        (value: Json) =>
          err(
            `Expected array (for tupleOf) but got ${stringify(value)}`,
          ) as Result<TupleOut, JsonError>,
      )((items) => {
        if (items.length !== codecs.length) {
          return err(
            `Expected tuple of length ${codecs.length} but got array of length ${items.length}`,
          );
        }

        const result: any[] = [];
        const errors: JsonError[] = [];
        let hasErrors = false;

        codecs.forEach((codec, index) => {
          const value = items[index]!;
          const decoded = codec.deserialise(value);
          if (decoded.isOk()) {
            result[index] = decoded.value;
          } else {
            errors.push(decoded.error);
            hasErrors = true;
          }
        });

        if (hasErrors) {
          // Collect per-element errors as a JSON array
          return err(errors as unknown as JsonError);
        }

        return ok(result as TupleOut);
      })(data);
    },

    serialise: (value: TupleOut): Json => {
      const arr: Json[] = [];

      codecs.forEach((codec, index) => {
        const v = (value as any)[index];
        arr.push(codec.serialise(v));
      });

      return arr as Json;
    },
  };
};

import type { Tagged } from "type-fest";
import { Result } from "neverthrow";
import { ok } from "neverthrow";
import {
  AdaptorInfo,
  json2AdaptorInfoCodec,
} from "./adaptorClient/adaptorInfo.js";
import type { HttpEndpointError } from "./http.js";
import {
  mkGetStaticEndpoint,
  mkPostEndpoint,
  RequestSerialiser,
  ResponseDeserialiser,
} from "./http.js";
import {
  hexString2KeyTagCodec,
  KeyTag,
  type ChannelTag,
} from "./channel/core.js";
import type { LockedCheque, Squash } from "./channel/squash.js";
import { cbor2SquashCodec } from "./channel/squash.js";
import type { ConsumerEd25519VerificationKey } from "./channel/core.js";
import * as codec from "@konduit/codec";
import * as jsonCodecs from "@konduit/codec/json/codecs";
import { json2StringCodec, type JsonCodec } from "@konduit/codec/json/codecs";
import {
  json2QuoteBodySerialiser,
  json2QuoteCodec,
  type Quote,
  type QuoteBody,
} from "./adaptorClient/quote.js";
import {
  mkJson2SquashResponseCodec,
  type SquashResponse,
} from "./adaptorClient/squash.js";
import {
  json2PayBodyCodec,
  mkJson2PayResponseCodec,
  type PayBody,
  type PayResponse,
} from "./adaptorClient/pay.js";
import type { Invoice } from "./bitcoin/bolt11.js";
import { AdaptorFx } from "./adaptorClient/fx.js";

export { Quote } from "./adaptorClient/quote.js";
export type { QuoteBody } from "./adaptorClient/quote.js";
export type { SquashResponse } from "./adaptorClient/squash.js";

export { AdaptorInfo } from "./adaptorClient/adaptorInfo.js";

export type AdaptorUrl = Tagged<string, "AdaptorUrl">;

export const json2AdaptorUrlCodec = codec.pipe(json2StringCodec, {
  deserialise: (s: string) => ok(s as AdaptorUrl),
  serialise: (url: AdaptorUrl) => url as string,
});

const mkInfoEndpoint = (baseUrl: AdaptorUrl) =>
  mkGetStaticEndpoint(
    baseUrl,
    "/info",
    ResponseDeserialiser.fromJsonDeserialiser(
      json2AdaptorInfoCodec.deserialise,
    ),
  );

const mkFxEndpoint = (baseUrl: AdaptorUrl) =>
  mkGetStaticEndpoint(
    baseUrl,
    "/opt/fx",
    ResponseDeserialiser.fromJsonDeserialiser(AdaptorFx.jsonCodec.deserialise),
  );

const mkQuoteEndpoint = (baseUrl: AdaptorUrl) =>
  mkPostEndpoint(
    `${baseUrl}/ch/quote`,
    RequestSerialiser.fromJsonSerialiser(json2QuoteBodySerialiser),
    ResponseDeserialiser.fromJsonDeserialiser(json2QuoteCodec.deserialise),
  );

export type AdaptorFullInfo = Tagged<
  [AdaptorUrl, AdaptorInfo],
  "AdaptorFullInfo"
>;
export namespace AdaptorFullInfo {
  export const fromString = async (
    url: string,
  ): Promise<Result<AdaptorFullInfo, HttpEndpointError>> => {
    const normalisedUrl = url.endsWith("/")
      ? (url.slice(0, -1) as AdaptorUrl)
      : (url as AdaptorUrl);
    const infoEndpoint = mkInfoEndpoint(normalisedUrl);
    const possibleAdaptorInfo = await infoEndpoint();
    return possibleAdaptorInfo.map(
      (adaptorInfo) => [normalisedUrl, adaptorInfo] as AdaptorFullInfo,
    );
  };
}

export type AdaptorClient = {
  adaptorUrl: AdaptorUrl;
  info: () => Promise<Result<AdaptorInfo, HttpEndpointError>>;
  fx: () => Promise<Result<AdaptorFx, HttpEndpointError>>;
  chSquash: (
    keyTag: KeyTag,
    squash: Squash,
  ) => Promise<Result<SquashResponse, HttpEndpointError>>;
  chQuote: (
    keyTag: KeyTag,
    quoteBody: QuoteBody,
    signal?: AbortSignal,
  ) => Promise<Result<Quote, HttpEndpointError>>;
  chPay: (
    keyTag: KeyTag,
    cheque: LockedCheque,
    invoice: Invoice,
    signal?: AbortSignal,
  ) => Promise<Result<PayResponse, HttpEndpointError>>;
};

export const json2AdaptorClientCodec: JsonCodec<AdaptorClient> = codec.rmap(
  jsonCodecs.objectOf({
    adaptor_url: json2AdaptorUrlCodec,
    type: jsonCodecs.constant("AdaptorClient" as const),
  }),
  (r) => {
    const client = mkAdaptorClient(r.adaptor_url);
    return client;
  },
  (client: AdaptorClient) => {
    return {
      adaptor_url: client.adaptorUrl,
      type: "AdaptorClient" as const,
    };
  },
);

export const mkAdaptorClient = (baseUrl: AdaptorUrl): AdaptorClient => {
  const mkKonduitHeader = (keyTag: KeyTag): [string, string] => [
    "KONDUIT",
    hexString2KeyTagCodec.serialise(keyTag),
  ];

  return {
    adaptorUrl: baseUrl,
    info: mkInfoEndpoint(baseUrl),
    fx: mkFxEndpoint(baseUrl),
    chSquash: async (keyTag: KeyTag, squash: Squash) => {
      const { key, tag } = KeyTag.split(keyTag);
      const json2SquashResponseCodec = mkJson2SquashResponseCodec(tag, key);
      const chSquashEndpoint = mkPostEndpoint(
        `${baseUrl}/ch/squash`,
        RequestSerialiser.fromCborSerialiser(cbor2SquashCodec.serialise),
        ResponseDeserialiser.fromJsonDeserialiser(
          json2SquashResponseCodec.deserialise,
        ),
      );

      return chSquashEndpoint(squash, [mkKonduitHeader(keyTag)]);
    },
    chQuote: async (
      keyTag: KeyTag,
      quoteBody: QuoteBody,
      signal?: AbortSignal,
    ) => {
      const quoteEndpoint = mkQuoteEndpoint(baseUrl);
      return quoteEndpoint(quoteBody, [mkKonduitHeader(keyTag)], signal);
    },
    chPay: async (
      keyTag: KeyTag,
      cheque: LockedCheque,
      invoice: Invoice,
      signal?: AbortSignal,
    ) => {
      const { key, tag } = KeyTag.split(keyTag);
      const json2PayResponseCodec = mkJson2PayResponseCodec(tag, key);
      const chPayEndpoint = mkPostEndpoint(
        `${baseUrl}/ch/pay`,
        RequestSerialiser.fromJsonSerialiser(json2PayBodyCodec.serialise),
        ResponseDeserialiser.fromJsonDeserialiser(
          json2PayResponseCodec.deserialise,
        ),
      );
      const body: PayBody = {
        chequeBody: cheque.body,
        signature: cheque.signature,
        invoice,
      };
      return chPayEndpoint(body, [mkKonduitHeader(keyTag)], signal);
    },
  };
};

// Make client version scoped to a specific channel.
export const mkAdaptorChannelClient = (
  adaptorUrl: AdaptorUrl,
  consumerEd25519VerificationKey: ConsumerEd25519VerificationKey,
  channelTag: ChannelTag,
) => {
  const keyTag = KeyTag.fromKeyAndTag(
    consumerEd25519VerificationKey,
    channelTag,
  );
  const adaptorClient = mkAdaptorClient(adaptorUrl);
  return {
    adaptorUrl: adaptorUrl,
    keyTag: keyTag,
    chSquash: (squash: Squash) => adaptorClient.chSquash(keyTag, squash),
    chQuote: (quoteBody: QuoteBody, signal?: AbortSignal) =>
      adaptorClient.chQuote(keyTag, quoteBody, signal),
    chPay: (cheque: LockedCheque, invoice: Invoice, signal?: AbortSignal) =>
      adaptorClient.chPay(keyTag, cheque, invoice, signal),
    info: () => adaptorClient.info(),
    fx: () => adaptorClient.fx(),
  };
};

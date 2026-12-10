// Interface only. Import an implementation from `@konduit/crypto/libsodium`
// or `@konduit/crypto/noble`, so a bundle only ever contains the one it uses.
export type { Ed25519Backend, LoadBackend } from "./backend.js";

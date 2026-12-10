import sodium from "libsodium-wrappers-sumo";
import type { Ed25519Backend, LoadBackend } from "./backend.js";

const u8 = "uint8array" as const;

const backend: Ed25519Backend = {
  name: "libsodium",
  scalarMultBase: (scalar) =>
    sodium.crypto_scalarmult_ed25519_base_noclamp(scalar, u8),
  pointAdd: (p, q) => sodium.crypto_core_ed25519_add(p, q, u8),
  scalarReduce: (wide) => sodium.crypto_core_ed25519_scalar_reduce(wide, u8),
  scalarAdd: (a, b) => sodium.crypto_core_ed25519_scalar_add(a, b, u8),
  scalarMul: (a, b) => sodium.crypto_core_ed25519_scalar_mul(a, b, u8),
  verify: (sig, msg, pub) => sodium.crypto_sign_verify_detached(sig, msg, pub),
};

/** Loads libsodium's wasm, then returns the backend. */
export const loadLibsodium: LoadBackend = async () => {
  await sodium.ready;
  return backend;
};

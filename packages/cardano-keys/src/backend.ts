import type { Ed25519Backend } from "@konduit/crypto";

let current: Ed25519Backend | undefined;

/**
 * Sets the Ed25519 backend used by every key operation in this package. Call
 * it once at startup, before anything else from this package:
 *
 *   import { loadNoble } from "@konduit/crypto/noble";
 *   useBackend(await loadNoble());
 */
export const useBackend = (backend: Ed25519Backend): void => {
  current = backend;
};

export const backend = (): Ed25519Backend => {
  if (current === undefined) {
    throw new Error(
      "@konduit/cardano-keys: no Ed25519 backend set; call useBackend(...) at startup",
    );
  }
  return current;
};

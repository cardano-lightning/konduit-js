import { useBackend } from "@konduit/cardano-keys";
import { loadLibsodium } from "@konduit/crypto/libsodium";

// cardano-keys needs an Ed25519 backend before any key operation runs.
useBackend(await loadLibsodium());

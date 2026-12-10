import Decimal from "decimal.js";
import { createApp } from "vue";
import router from "./router";
import App from "./App.vue";
import Toastification from "vue-toastification";
import { Notifications } from "./composables/notifications";
import { appBackPlugin } from "./composables/history";
import { useBackend } from "@konduit/cardano-keys";

// ALT crypto backend
// import { loadLibsodium } from "@konduit/crypto/libsodium";
// useBackend(await loadLibsodium());

// Ed25519 backend for @konduit/cardano-keys. Swap to loadNoble from
// "@konduit/crypto/noble" for the pure-JS build.
import { loadNoble } from "@konduit/crypto/noble";
useBackend(await loadNoble());

Decimal.set({ precision: 50 });

// Application level styles are defined in the `App.vue` file
createApp(App)
  .use(router)
  .use(appBackPlugin)
  .use(Toastification, {
    maxToasts: 1,
    newestOnTop: true,
    position: "top-center",
    // Good for styling testing:
    // timeout: 500000,
    toastClassName: "cl-toast",
    // transition: "fade",
    transition: "Vue-Toastification__bounce",
  })
  .use(Notifications)
  .mount("#app");

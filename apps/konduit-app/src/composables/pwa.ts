import { watch } from "vue";
import { useRegisterSW } from "virtual:pwa-register/vue";
import { useToast } from "vue-toastification";

// Registers the service worker built by vite-plugin-pwa (registerType
// "prompt") and offers a reload when a new version has been downloaded.
// The new worker waits until the user accepts, so code is never swapped under
// an open session.
export function usePwaUpdates() {
  const toast = useToast();
  const { needRefresh, updateServiceWorker } = useRegisterSW({
    immediate: true,
    onRegisterError(error) {
      // The app works without a service worker (no offline support or
      // install), so this is not fatal.
      console.warn("Service worker registration failed:", error);
    },
  });

  watch(needRefresh, (ready) => {
    if (!ready) return;
    toast.info("A new version is available. Tap here to reload.", {
      timeout: false,
      closeOnClick: true,
      onClick: () => void updateServiceWorker(true),
    });
  });
}

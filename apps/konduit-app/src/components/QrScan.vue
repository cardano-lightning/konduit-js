<script setup lang="ts">
import { ref, onMounted, onUnmounted, type Ref } from "vue";
import Worker from "../utils/qrScanWorker.js?worker";

const emit = defineEmits(["payload"]);

const props = { scanRate: 500 };

const videoRef: Ref<HTMLVideoElement | null> = ref(null);
const containerRef: Ref<HTMLElement | null> = ref(null);
const snapshotCanvasRef: Ref<HTMLCanvasElement | null> = ref(null);
const resizeObserver: Ref<ResizeObserver | null> = ref(null);
const animationFramId: Ref<number | null> = ref(null);

type Dimensions = { width: number; height: number };
const containerSize: Ref<Dimensions> = ref({ width: 0, height: 0 });

const isFrontCamera = ref(false);

let lastScanTime = 0;

let stopAnimationLoop = false;

const animationLoop = (currentTime: number) => {
  if (!videoRef.value || !snapshotCanvasRef.value || stopAnimationLoop) return;

  const video = videoRef.value;
  const canvas = snapshotCanvasRef.value;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  const timeSinceLastScan = currentTime - lastScanTime;

  // Process a frame if enough time has passed and the video is ready
  if (
    context &&
    timeSinceLastScan > props.scanRate &&
    video.readyState === video.HAVE_ENOUGH_DATA
  ) {
    lastScanTime = currentTime;

    // Crop a square from the center of the video feed
    const videoWidth = video.videoWidth;
    const videoHeight = video.videoHeight;
    const size = Math.min(videoWidth, videoHeight);
    const sx = (videoWidth - size) / 2;
    const sy = (videoHeight - size) / 2;

    // Set canvas dimensions to match the cropped size for accurate image data
    canvas.width = size;
    canvas.height = size;

    context.drawImage(video, sx, sy, size, size, 0, 0, size, size);
    const imageData = context.getImageData(0, 0, size, size);

    // Send the image data to the worker
    if (imageData && qrWorker.value) {
      // Transfer the buffer to the worker for performance
      qrWorker.value.postMessage(imageData, [imageData.data.buffer]);
    }
  }
  animationFramId.value = requestAnimationFrame(animationLoop);
};

const videoStream = ref<MediaStream | null>(null);
const initializeCamera = async () => {
  if (videoRef.value) {
    try {
      videoStream.value = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: "environment" },
      });
      const videoTrack = videoStream.value.getVideoTracks()[0];
      if (videoTrack) {
        const settings = videoTrack.getSettings();
        isFrontCamera.value =
          settings.facingMode === "user" || settings.facingMode === undefined;
      }
      videoRef.value.srcObject = videoStream.value;
    } catch (error) {
      console.error("Camera access was denied or an error occurred:", error);
    }
  }
};
const stopCamera = () => {
  if (videoStream.value != null) {
    videoStream.value.getTracks().forEach((track) => track.stop());
    if (videoRef.value) videoRef.value.srcObject = null;
  }
  if (animationFramId.value) {
    cancelAnimationFrame(animationFramId.value);
    animationFramId.value = null;
  }
};

const qrWorker: Ref<Worker | null> = ref(null);
const initializeWorker = () => {
  qrWorker.value = new Worker();
  qrWorker.value.onmessage = (event) => {
    if (event.data && event.data.length > 0) {
      emit("payload", event.data[0].rawValue);
    }
  };
};
const stopWorker = () => {
  if (qrWorker.value) {
    qrWorker.value.terminate();
    qrWorker.value = null;
  }
};

const initializePreviewResizing = () => {
  // Set up a resize observer to keep the video element square
  if (containerRef.value) {
    resizeObserver.value = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) {
        containerSize.value = {
          width: entry.contentRect.width,
          height: entry.contentRect.width,
        };
      }
    });
    resizeObserver.value.observe(containerRef.value);
  }
};
const stopPreviewResizing = () => {
  if (resizeObserver.value) {
    resizeObserver.value.disconnect();
  }
};

const init = async () => {
  initializeWorker();
  await initializeCamera();
  initializePreviewResizing();
};

const cleanup = () => {
  stopWorker();
  stopCamera();
  stopPreviewResizing();
  stopAnimationLoop = true;
};

onMounted(async () => {
  await init();
  if (stopAnimationLoop) {
    cleanup();
  } else {
    animationFramId.value = requestAnimationFrame(animationLoop);
  }
});
onUnmounted(cleanup);
</script>

<template>
  <div class="qr-scan-container">
    <div ref="containerRef" class="scanner-view">
      <div>
        <video
          ref="videoRef"
          class="video-feed"
          autoplay
          playsinline
          muted
          :class="{ mirror: isFrontCamera }"
          :style="{
            width: `${containerSize.width}px`,
            height: `${containerSize.height}px`,
          }"
        />
        <div class="overlay"><div class="crosshair" /></div>
      </div>
    </div>
    <!-- Hidden canvas for capturing snapshots -->
    <canvas ref="snapshotCanvasRef" class="hidden-canvas" />
  </div>
</template>

<style scoped>
.qr-scan-container {
  width: 100%;
  margin-left: auto;
  margin-right: auto;
  text-align: center;
}

.result-display {
  background-color: #dcfce7;
  color: #166534;
}

.result-title {
  font-weight: 600;
}

.result-value {
  margin-top: 0.5rem;
  word-break: break-all;
}

.scanner-view {
  position: relative;
  aspect-ratio: 1 / 1;
  overflow: hidden;
  border: 2px solid var(--frame-border-color);
  /* I'm not sure if I understand the source of the possible gap between
     the video feed and the border, but we can have such a gap.
     As a workaround we use the same background color as the border so it
     blends in seamlessly. */
  background-color: var(--frame-border-color);
}

.video-feed {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.overlay {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}

.crosshair {
  width: 83%;
  height: 83%;
  border: 3px dashed var(--frame-border-color);
}

.hidden-canvas {
  display: none;
}

.mirror {
  -webkit-transform: scaleX(-1);
  transform: scaleX(-1);
}
</style>

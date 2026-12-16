import { createMotionSDKFrame } from "./core.js";
import { FilesetResolver, PoseLandmarker } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";

const WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

/** Camera and pose adapter for the creator. It emits the same normalized frame contract as the platform SDK. */
export class MotionCamera {
  constructor() {
    this.stream = null;
    this.landmarker = null;
    this.video = null;
    this.frameId = 0;
    this.running = false;
    this.onFrame = null;
    this.lastVideoTime = -1;
    this.busy = false;
    this.profile = "seated";
  }

  setProfile(profile) {
    this.profile = profile === "seated" ? "seated" : "standing";
    return this.profile;
  }

  async start(video, onFrame) {
    if (this.running) return;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Браузер не поддерживает доступ к камере.");
    if (!video || typeof onFrame !== "function") throw new TypeError("Для камеры нужны video и обработчик кадров.");
    this.video = video;
    this.onFrame = onFrame;
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
    });
    video.srcObject = this.stream;
    video.muted = true;
    video.playsInline = true;
    await video.play();
    try {
      const vision = await FilesetResolver.forVisionTasks(WASM_URL);
      const options = {
        runningMode: "VIDEO",
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      };
      try {
        this.landmarker = await PoseLandmarker.createFromOptions(vision, {
          ...options, baseOptions: { modelAssetPath: MODEL_URL, delegate: "GPU" },
        });
      } catch (gpuError) {
        console.warn("Motion camera GPU delegate unavailable; switching to CPU:", gpuError);
        this.landmarker = await PoseLandmarker.createFromOptions(vision, {
          ...options, baseOptions: { modelAssetPath: MODEL_URL, delegate: "CPU" },
        });
      }
    } catch (error) {
      this.stop();
      throw error;
    }
    this.running = true;
    this.lastVideoTime = -1;
    this.tick();
  }

  tick = () => {
    if (!this.running || !this.video || !this.landmarker) return;
    this.frameId = requestAnimationFrame(this.tick);
    if (this.busy || this.video.readyState < 2 || this.video.currentTime === this.lastVideoTime) return;
    this.lastVideoTime = this.video.currentTime;
    this.busy = true;
    try {
      const result = this.landmarker.detectForVideo(this.video, performance.now());
      const landmarks = result.landmarks?.[0] ?? null;
      this.onFrame?.(createMotionSDKFrame(landmarks, Date.now(), { profile: this.profile }));
    } catch (error) {
      console.warn("Creator motion frame failed:", error);
    } finally {
      this.busy = false;
    }
  };

  stop() {
    this.running = false;
    if (this.frameId) cancelAnimationFrame(this.frameId);
    this.frameId = 0;
    try { this.landmarker?.close(); } catch {}
    this.landmarker = null;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    if (this.video) this.video.srcObject = null;
    this.video = null;
    this.onFrame = null;
    this.lastVideoTime = -1;
  }
}

const ACTIONS = Object.freeze(["reach.left", "reach.right", "lean.x"]);
const GESTURES = Object.freeze(["hands.up", "hands.together", "torso.visible"]);
const ACTION_POINTS = Object.freeze({
  "reach.left": ["leftShoulder", "leftWrist"],
  "reach.right": ["rightShoulder", "rightWrist"],
  "lean.x": ["head", "leftHip", "rightHip"],
});
const GESTURE_POINTS = Object.freeze({
  "hands.up": ["leftWrist", "rightWrist", "leftShoulder", "rightShoulder"],
  "hands.together": ["leftWrist", "rightWrist"],
  "torso.visible": ["leftShoulder", "rightShoulder", "leftHip", "rightHip"],
});
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

/**
 * Converts normalized MotionSDK frames into one-shot game events.
 * Only actions currently produced by createMotionSDKFrame are exposed.
 */
export class MotionGameBridge {
  constructor({ onEvent, threshold = 0.35, minConfidence = 0.55, staleAfterMs = 300, cooldownMs = 180 } = {}) {
    if (typeof onEvent !== "function") throw new TypeError("MotionGameBridge requires an onEvent callback.");
    this.onEvent = onEvent;
    this.threshold = clamp(Number.isFinite(threshold) ? threshold : 0.35, 0.1, 0.95);
    this.minConfidence = clamp(Number.isFinite(minConfidence) ? minConfidence : 0.55, 0, 1);
    this.staleAfterMs = clamp(Number.isFinite(staleAfterMs) ? staleAfterMs : 300, 0, 2000);
    this.cooldownMs = clamp(Number.isFinite(cooldownMs) ? cooldownMs : 180, 0, 2000);
    this.lastTimestamp = -Infinity;
    this.lastActionAt = Object.create(null);
    this.activeActions = new Set();
    this.activeGestures = new Set();
  }

  ingest(frame, now = frame?.timestamp) {
    if (!frame || frame.source !== "motion" || !Number.isFinite(frame.timestamp) ||
        !frame.actions || typeof frame.actions !== "object" ||
        !frame.gestures || typeof frame.gestures !== "object") {
      throw new TypeError("MotionGameBridge requires a normalized MotionSDK frame.");
    }
    if (!Number.isFinite(now) || frame.timestamp <= this.lastTimestamp ||
        now < frame.timestamp || now - frame.timestamp > this.staleAfterMs) {
      this.activeActions.clear();
      this.activeGestures.clear();
      return [];
    }
    this.lastTimestamp = frame.timestamp;
    const events = [];
    for (const name of ACTIONS) {
      const value = Number.isFinite(frame.actions[name]) ? clamp(frame.actions[name], -1, 1) : 0;
      const confident = ACTION_POINTS[name].every((point) =>
        Number.isFinite(frame.confidence?.[point]) && frame.confidence[point] >= this.minConfidence);
      const active = confident && (name.startsWith("reach.") ? value >= this.threshold : Math.abs(value) >= this.threshold);
      const wasActive = this.activeActions.has(name);
      if (active && !wasActive && now - (this.lastActionAt[name] ?? -Infinity) >= this.cooldownMs) {
        const event = Object.freeze({ type: "onMotionAction", action: name, value, profile: frame.profile === "seated" ? "seated" : "standing", timestamp: frame.timestamp });
        events.push(event);
        this.lastActionAt[name] = now;
        this.onEvent(event);
      }
      if (active) this.activeActions.add(name);
      else this.activeActions.delete(name);
    }
    for (const name of GESTURES) {
      const confident = GESTURE_POINTS[name].every((point) =>
        Number.isFinite(frame.confidence?.[point]) && frame.confidence[point] >= this.minConfidence);
      const active = confident && frame.gestures[name] === true;
      const wasActive = this.activeGestures.has(name);
      if (active && !wasActive) {
        const event = Object.freeze({ type: "onGesture", gesture: name, profile: frame.profile === "seated" ? "seated" : "standing", timestamp: frame.timestamp });
        events.push(event);
        this.onEvent(event);
      }
      if (active) this.activeGestures.add(name);
      else this.activeGestures.delete(name);
    }
    return events;
  }

  reset() {
    this.lastTimestamp = -Infinity;
    this.lastActionAt = Object.create(null);
    this.activeActions.clear();
    this.activeGestures.clear();
  }
}

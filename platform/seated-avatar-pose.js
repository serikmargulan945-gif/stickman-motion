const REQUIRED_SHOULDERS = ["leftShoulder", "rightShoulder"];
const UPPER_BODY_POINTS = [
  "head", "leftShoulder", "rightShoulder",
  "leftElbow", "rightElbow", "leftWrist", "rightWrist",
  "leftHip", "rightHip",
];

const clamp01 = (value) => Math.max(0, Math.min(1, value));

/**
 * Maps a normalized seated MotionSDK frame into avatar-relative joint positions.
 * Coordinates are measured in shoulder-width units; +Y is up and +X is right.
 * Missing/low-confidence joints are omitted so the renderer can retain its last
 * stable pose or blend toward its own neutral pose instead of snapping to zero.
 */
export function mapSeatedMotionToAvatarPose(frame, {
  minConfidence = 0.55,
  mirrorX = false,
} = {}) {
  if (!frame || frame.source !== "motion" || frame.profile !== "seated" ||
      !frame.positions || typeof frame.positions !== "object" ||
      !frame.confidence || typeof frame.confidence !== "object") {
    throw new TypeError("A seated normalized MotionSDK frame is required.");
  }
  const threshold = Number.isFinite(minConfidence) ? clamp01(minConfidence) : 0.55;
  const valid = (name) => {
    const point = frame.positions[name];
    const confidence = frame.confidence[name];
    return point && Number.isFinite(point.x) && Number.isFinite(point.y) &&
      Number.isFinite(point.z) && Number.isFinite(confidence) && confidence >= threshold;
  };
  if (!REQUIRED_SHOULDERS.every(valid)) {
    return Object.freeze({
      profile: "seated",
      timestamp: Number.isFinite(frame.timestamp) ? frame.timestamp : 0,
      ready: false,
      scale: null,
      joints: Object.freeze({}),
    });
  }

  const left = frame.positions.leftShoulder;
  const right = frame.positions.rightShoulder;
  const center = {
    x: (left.x + right.x) / 2,
    y: (left.y + right.y) / 2,
    z: (left.z + right.z) / 2,
  };
  const span = Math.hypot(right.x - left.x, right.y - left.y, right.z - left.z);
  if (!Number.isFinite(span) || span < 0.025) {
    return Object.freeze({
      profile: "seated",
      timestamp: Number.isFinite(frame.timestamp) ? frame.timestamp : 0,
      ready: false,
      scale: null,
      joints: Object.freeze({}),
    });
  }

  const joints = Object.create(null);
  for (const name of UPPER_BODY_POINTS) {
    if (!valid(name)) continue;
    const point = frame.positions[name];
    joints[name] = Object.freeze({
      x: (mirrorX ? -1 : 1) * (point.x - center.x) / span,
      y: (center.y - point.y) / span,
      z: (point.z - center.z) / span,
      confidence: clamp01(frame.confidence[name]),
    });
  }
  return Object.freeze({
    profile: "seated",
    timestamp: Number.isFinite(frame.timestamp) ? frame.timestamp : 0,
    ready: true,
    scale: span,
    joints: Object.freeze(joints),
  });
}

/** Shared, device-neutral contracts for Stickman Motion games.
 * No camera/model APIs live here. Game code consumes normalized actions only.
 */

export const PLATFORM_API_VERSION = "0.1";

const VALID_INPUTS = new Set(["touch", "keyboard", "controller", "motion"]);
const VALID_RATINGS = new Set(["everyone", "teen", "mature"]);

function nonEmptyString(value, field) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new TypeError("Game manifest requires " + field + ".");
  }
  return value.trim();
}

export function validateGameManifest(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("Game manifest must be an object.");
  }
  const id = nonEmptyString(input.id, "id");
  if (!/^[a-z0-9][a-z0-9._-]{2,63}$/.test(id)) {
    throw new TypeError("Game id must be 3–64 lowercase URL-safe characters.");
  }
  const title = nonEmptyString(input.title, "title");
  const version = nonEmptyString(input.version, "version");
  const creator = nonEmptyString(input.creator, "creator");
  const inputs = Array.isArray(input.supportedInputs) ? [...new Set(input.supportedInputs)] : [];
  if (inputs.length === 0 || inputs.some((name) => !VALID_INPUTS.has(name))) {
    throw new TypeError("supportedInputs must contain valid input types.");
  }
  const rating = input.rating ?? "everyone";
  if (!VALID_RATINGS.has(rating)) throw new TypeError("Invalid content rating.");
  return Object.freeze({
    id, title, version, creator,
    description: typeof input.description === "string" ? input.description.trim().slice(0, 500) : "",
    supportedInputs: Object.freeze(inputs), rating, apiVersion: PLATFORM_API_VERSION,
  });
}

/** Registry stores validated metadata only; it never executes uploaded code. */
export class GameRegistry {
  #games = new Map();
  register(manifest) {
    const game = validateGameManifest(manifest);
    if (this.#games.has(game.id)) throw new Error("Game already registered: " + game.id);
    this.#games.set(game.id, game);
    return game;
  }
  get(id) { return this.#games.get(id) ?? null; }
  list({ input, rating } = {}) {
    return [...this.#games.values()].filter((game) => {
      if (input && !game.supportedInputs.includes(input)) return false;
      if (rating && game.rating !== rating) return false;
      return true;
    });
  }
}

const clampUnit = (value) => Math.max(-1, Math.min(1, Number.isFinite(value) ? value : 0));

/** Build a normalized frame from non-camera controls.
 * Motion frames must come from createMotionSDKFrame so camera data stays isolated.
 */
export function createInputFrame(source, actions = {}, timestamp = 0) {
  if (!["touch", "keyboard", "controller"].includes(source)) {
    throw new TypeError("Input frame source must be touch, keyboard, or controller.");
  }
  if (!actions || typeof actions !== "object" || Array.isArray(actions)) {
    throw new TypeError("Input frame actions must be an object.");
  }
  const normalized = Object.create(null);
  for (const [name, value] of Object.entries(actions)) {
    if (typeof name !== "string" || name.trim() === "") {
      throw new TypeError("Input action names must be non-empty strings.");
    }
    if (Number.isFinite(value)) normalized[name] = clampUnit(value);
  }
  return Object.freeze({
    source,
    timestamp: Number.isFinite(timestamp) ? timestamp : 0,
    actions: Object.freeze(normalized),
  });
}

/** Convert MediaPipe Pose landmarks to stable, game-neutral actions.
 * Pose indices: nose 0, shoulders 11/12, wrists 15/16.
 */
export function createMotionInputFrame(landmarks, timestamp = 0, minConfidence = 0.55) {
  const point = (index) => {
    const p = landmarks?.[index];
    const confidence = p?.visibility ?? p?.presence ?? 0;
    if (!p || confidence < minConfidence || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
    return { x: p.x, y: p.y, z: Number.isFinite(p.z) ? p.z : 0 };
  };
  const leftShoulder = point(11), rightShoulder = point(12);
  const leftWrist = point(15), rightWrist = point(16), nose = point(0);
  const shoulderMid = leftShoulder && rightShoulder
    ? { x: (leftShoulder.x + rightShoulder.x) / 2, y: (leftShoulder.y + rightShoulder.y) / 2 } : null;
  const reach = (wrist, shoulder) => wrist && shoulder ? clampUnit((shoulder.y - wrist.y) * 2.5) : 0;
  return Object.freeze({
    source: "motion", timestamp: Number.isFinite(timestamp) ? timestamp : 0,
    actions: Object.freeze({
      "reach.left": reach(leftWrist, leftShoulder),
      "reach.right": reach(rightWrist, rightShoulder),
      "lean.x": shoulderMid && nose ? clampUnit((nose.x - shoulderMid.x) * 4) : 0,
      "lean.y": shoulderMid && nose ? clampUnit((shoulderMid.y - nose.y) * 4) : 0,
    }),
    confidence: Object.freeze({ shoulders: leftShoulder && rightShoulder ? 1 : 0, leftHand: leftWrist ? 1 : 0, rightHand: rightWrist ? 1 : 0, head: nose ? 1 : 0 }),
  });
}

/** Compose normalized input frames. Earlier sources in priority win. */
export class InputRouter {
  constructor(priority = ["motion", "controller", "keyboard", "touch"]) { this.priority = [...priority]; }
  compose(frames = []) {
    const ordered = [...frames].sort((a, b) => {
      const ai = this.priority.indexOf(a?.source), bi = this.priority.indexOf(b?.source);
      return (ai < 0 ? this.priority.length : ai) - (bi < 0 ? this.priority.length : bi);
    });
    const actions = Object.create(null);
    let timestamp = 0;
    for (const frame of ordered) {
      if (!frame || !frame.actions || typeof frame.actions !== "object") continue;
      timestamp = Math.max(timestamp, Number.isFinite(frame.timestamp) ? frame.timestamp : 0);
      for (const [name, value] of Object.entries(frame.actions)) {
        if (Number.isFinite(value) && !(name in actions)) actions[name] = clampUnit(value);
      }
    }
    return Object.freeze({ timestamp, actions: Object.freeze(actions) });
  }
}

/** Stable point names exposed to games and creator tools.
 * These are normalized image-space estimates, not physical measurements.
 */
const MOTION_POINT_INDEX = Object.freeze({
  head: 0,
  leftShoulder: 11, rightShoulder: 12,
  leftElbow: 13, rightElbow: 14,
  leftWrist: 15, rightWrist: 16,
  leftHip: 23, rightHip: 24,
  leftKnee: 25, rightKnee: 26,
  leftAnkle: 27, rightAnkle: 28,
});

/** Build a model-neutral observation for the shared Motion SDK.
 * The seated profile deliberately does not require legs or a T-pose.
 */
export function createMotionSDKFrame(landmarks, timestamp = 0, options = {}) {
  const profile = options.profile === "seated" ? "seated" : "standing";
  const minConfidence = Number.isFinite(options.minConfidence) ? options.minConfidence : 0.55;
  const indices = profile === "seated"
    ? ["head", "leftShoulder", "rightShoulder", "leftElbow", "rightElbow", "leftWrist", "rightWrist", "leftHip", "rightHip"]
    : Object.keys(MOTION_POINT_INDEX);
  const positions = Object.create(null);
  const confidence = Object.create(null);
  for (const name of indices) {
    const point = landmarks?.[MOTION_POINT_INDEX[name]];
    const score = point?.visibility ?? point?.presence ?? 0;
    confidence[name] = Number.isFinite(score) ? Math.max(0, Math.min(1, score)) : 0;
    positions[name] = point && confidence[name] >= minConfidence &&
      Number.isFinite(point.x) && Number.isFinite(point.y)
      ? Object.freeze({ x: point.x, y: point.y, z: Number.isFinite(point.z) ? point.z : 0 })
      : null;
  }
  const leftShoulder = positions.leftShoulder, rightShoulder = positions.rightShoulder;
  const leftHip = positions.leftHip, rightHip = positions.rightHip;
  const leftWrist = positions.leftWrist, rightWrist = positions.rightWrist;
  const head = positions.head;
  const shoulderMid = leftShoulder && rightShoulder
    ? { x: (leftShoulder.x + rightShoulder.x) / 2, y: (leftShoulder.y + rightShoulder.y) / 2 } : null;
  const hipMid = leftHip && rightHip
    ? { x: (leftHip.x + rightHip.x) / 2, y: (leftHip.y + rightHip.y) / 2 } : null;
  const shoulderSpan = leftShoulder && rightShoulder
    ? Math.max(0.04, Math.abs(leftShoulder.x - rightShoulder.x)) : 0;
  const reach = (wrist, shoulder) => wrist && shoulder ? clampUnit((shoulder.y - wrist.y) * 2.5) : 0;
  const actions = {
    "reach.left": reach(leftWrist, leftShoulder),
    "reach.right": reach(rightWrist, rightShoulder),
    "lean.x": head && hipMid && shoulderSpan
      ? clampUnit(((head.x - hipMid.x) / shoulderSpan) * 0.7) : 0,
    "head.pitch": head && shoulderMid
      ? clampUnit((shoulderMid.y - head.y) * 2.5) : 0,
  };
  const torsoVisible = Boolean(shoulderMid && hipMid);
  const handsUp = actions["reach.left"] >= 0.5 && actions["reach.right"] >= 0.5;
  const handsTogether = leftWrist && rightWrist && shoulderSpan
    ? Math.hypot(leftWrist.x - rightWrist.x, leftWrist.y - rightWrist.y) < shoulderSpan * 0.45
    : false;
  return Object.freeze({
    source: "motion", profile,
    timestamp: Number.isFinite(timestamp) ? timestamp : 0,
    positions: Object.freeze(positions),
    confidence: Object.freeze(confidence),
    actions: Object.freeze(actions),
    gestures: Object.freeze({ "hands.up": handsUp, "hands.together": Boolean(handsTogether), "torso.visible": torsoVisible }),
  });
}

/** Converts seated upper-body movement into neutral movement axes.
 * Requires only shoulders; legs and hips may be outside the camera frame.
 */
export class SeatedMotionController {
  constructor({ sensitivityX = 5.5, sensitivityZ = 6, deadZone = 0.12 } = {}) {
    this.sensitivityX = Number.isFinite(sensitivityX) ? Math.max(0.1, Math.min(12, sensitivityX)) : 5.5;
    this.sensitivityZ = Number.isFinite(sensitivityZ) ? Math.max(0.1, Math.min(12, sensitivityZ)) : 6;
    this.deadZone = Number.isFinite(deadZone) ? Math.max(0, Math.min(0.8, deadZone)) : 0.12;
    this.baseline = null;
  }

  update(frame) {
    const left = frame?.source === "motion" ? frame.positions?.leftShoulder : null;
    const right = frame?.source === "motion" ? frame.positions?.rightShoulder : null;
    if (!left || !right || ![left.x, left.z, right.x, right.z].every(Number.isFinite)) {
      this.baseline = null;
      return Object.freeze({ x: 0, z: 0, ready: false });
    }
    const center = { x: (left.x + right.x) / 2, z: (left.z + right.z) / 2 };
    if (!this.baseline) {
      this.baseline = center;
      return Object.freeze({ x: 0, z: 0, ready: true });
    }
    const applyDeadZone = (value) => {
      const magnitude = Math.abs(value);
      if (magnitude <= this.deadZone) return 0;
      return Math.sign(value) * (magnitude - this.deadZone) / (1 - this.deadZone);
    };
    const x = applyDeadZone(clampUnit((center.x - this.baseline.x) * this.sensitivityX));
    const z = applyDeadZone(clampUnit((center.z - this.baseline.z) * this.sensitivityZ));
    return Object.freeze({ x, z, ready: true });
  }

  reset() {
    this.baseline = null;
  }
}

/** Small stable façade for games. Stale camera frames are never replayed as live input. */
export class MotionSDK {
  constructor({ staleAfterMs = 300 } = {}) {
    this.staleAfterMs = Number.isFinite(staleAfterMs) ? Math.max(0, staleAfterMs) : 300;
    this.frame = null;
  }
  update(frame) {
    if (!frame || frame.source !== "motion" || !Number.isFinite(frame.timestamp)) {
      throw new TypeError("MotionSDK.update requires a valid motion frame.");
    }
    this.frame = frame;
    return frame;
  }
  getFrame(now = this.frame?.timestamp ?? 0) {
    if (!this.frame) return null;
    if (!Number.isFinite(now) || now - this.frame.timestamp > this.staleAfterMs || now < this.frame.timestamp) {
      return Object.freeze({
        source: "motion", profile: this.frame.profile, timestamp: this.frame.timestamp,
        positions: Object.freeze({}), confidence: Object.freeze({}),
        actions: Object.freeze(Object.fromEntries(Object.keys(this.frame.actions).map((name) => [name, 0]))),
        gestures: Object.freeze(Object.fromEntries(Object.keys(this.frame.gestures).map((name) => [name, false]))),
        stale: true,
      });
    }
    return this.frame;
  }
  getPosition(name, now) { return this.getFrame(now)?.positions?.[name] ?? null; }
  getAction(name, now) { return this.getFrame(now)?.actions?.[name] ?? 0; }
  getGesture(name, now) { return this.getFrame(now)?.gestures?.[name] ?? false; }
  getConfidence(name, now) { return this.getFrame(now)?.confidence?.[name] ?? 0; }
}

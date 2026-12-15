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
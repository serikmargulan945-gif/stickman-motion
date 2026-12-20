const JOINT_NAMES = Object.freeze([
  "head", "leftShoulder", "rightShoulder",
  "leftElbow", "rightElbow", "leftWrist", "rightWrist",
  "leftHip", "rightHip",
]);

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const freezePoint = (point) => Object.freeze({
  x: point.x, y: point.y, z: point.z,
  confidence: point.confidence,
});

/**
 * Stateful smoothing boundary between normalized seated pose data and a rig.
 * Output remains renderer-neutral: consumers decide how joint positions map
 * to bones. Missing joints are briefly held, then eased toward neutral.
 */
export class SeatedPoseSmoother {
  constructor({ response = 14, missingGraceMs = 120, staleAfterMs = 300 } = {}) {
    this.response = Number.isFinite(response) ? clamp(response, 0.1, 60) : 14;
    this.missingGraceMs = Number.isFinite(missingGraceMs) ? clamp(missingGraceMs, 0, 2000) : 120;
    this.staleAfterMs = Number.isFinite(staleAfterMs) ? clamp(staleAfterMs, 0, 5000) : 300;
    this.state = new Map();
    this.lastTimestamp = null;
  }

  reset() {
    this.state.clear();
    this.lastTimestamp = null;
  }

  update(pose, now = pose?.timestamp) {
    if (!pose || pose.profile !== "seated" || !Number.isFinite(pose.timestamp) ||
        !Number.isFinite(now) || !pose.joints || typeof pose.joints !== "object") {
      throw new TypeError("SeatedPoseSmoother requires a mapped seated avatar pose and finite time.");
    }
    const dt = this.lastTimestamp === null ? 1 / 60
      : clamp((now - this.lastTimestamp) / 1000, 0, 0.1);
    this.lastTimestamp = now;
    const alpha = 1 - Math.exp(-this.response * dt);
    const stale = now < pose.timestamp || now - pose.timestamp > this.staleAfterMs;
    const output = Object.create(null);

    for (const name of JOINT_NAMES) {
      const incoming = !stale && pose.ready ? pose.joints[name] : null;
      const previous = this.state.get(name);
      const age = previous ? Math.max(0, now - previous.seenAt) : Infinity;
      const hold = previous && age <= this.missingGraceMs;
      const target = incoming && [incoming.x, incoming.y, incoming.z, incoming.confidence].every(Number.isFinite)
        ? incoming : hold ? previous.value : { x: 0, y: 0, z: 0, confidence: 0 };
      const start = previous?.value ?? target;
      const value = {
        x: start.x + (target.x - start.x) * alpha,
        y: start.y + (target.y - start.y) * alpha,
        z: start.z + (target.z - start.z) * alpha,
        confidence: start.confidence + (target.confidence - start.confidence) * alpha,
      };
      const seenAt = incoming ? now : previous?.seenAt ?? now;
      this.state.set(name, { value, seenAt });
      output[name] = freezePoint(value);
    }

    return Object.freeze({
      profile: "seated",
      timestamp: now,
      ready: !stale && Boolean(pose.ready),
      stale,
      joints: Object.freeze(output),
    });
  }
}

export { JOINT_NAMES as SEATED_AVATAR_JOINTS };

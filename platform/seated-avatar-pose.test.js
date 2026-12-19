import test from "node:test";
import assert from "node:assert/strict";
import { mapSeatedMotionToAvatarPose } from "./seated-avatar-pose.js";

function seatedFrame(overrides = {}) {
  const positions = {
    head: { x: 0.5, y: 0.2, z: -0.1 },
    leftShoulder: { x: 0.4, y: 0.4, z: 0 },
    rightShoulder: { x: 0.6, y: 0.4, z: 0 },
    leftElbow: { x: 0.32, y: 0.55, z: 0.02 },
    rightElbow: { x: 0.68, y: 0.55, z: 0.02 },
    leftWrist: { x: 0.28, y: 0.65, z: 0.03 },
    rightWrist: { x: 0.72, y: 0.65, z: 0.03 },
    leftHip: { x: 0.44, y: 0.78, z: 0.01 },
    rightHip: { x: 0.56, y: 0.78, z: 0.01 },
  };
  const confidence = Object.fromEntries(Object.keys(positions).map((name) => [name, 0.95]));
  return {
    source: "motion", profile: "seated", timestamp: 123,
    positions: { ...positions, ...overrides.positions },
    confidence: { ...confidence, ...overrides.confidence },
  };
}

test("maps seated joints relative to shoulder center and width", () => {
  const pose = mapSeatedMotionToAvatarPose(seatedFrame());
  assert.equal(pose.ready, true);
  assert.equal(pose.timestamp, 123);
  assert.equal(pose.joints.leftShoulder.x, -0.5);
  assert.equal(pose.joints.rightShoulder.x, 0.5);
  assert.equal(pose.joints.head.y, 1);
  assert.equal(Object.isFrozen(pose.joints), true);
});

test("mirrors horizontal coordinates without changing vertical coordinates", () => {
  const pose = mapSeatedMotionToAvatarPose(seatedFrame(), { mirrorX: true });
  assert.equal(pose.joints.leftWrist.x, 1.1);
  assert.equal(pose.joints.leftWrist.y, -1.25);
});

test("omits low-confidence joints and waits for confident shoulder anchors", () => {
  const frame = seatedFrame({ confidence: { leftWrist: 0.2 } });
  const pose = mapSeatedMotionToAvatarPose(frame);
  assert.equal(pose.ready, true);
  assert.equal("leftWrist" in pose.joints, false);
  const notReady = mapSeatedMotionToAvatarPose(seatedFrame({
    confidence: { rightShoulder: 0.1 },
  }));
  assert.equal(notReady.ready, false);
  assert.deepEqual(Object.keys(notReady.joints), []);
});

test("rejects non-seated or malformed frames", () => {
  assert.throws(() => mapSeatedMotionToAvatarPose(null), TypeError);
  assert.throws(() => mapSeatedMotionToAvatarPose({
    ...seatedFrame(), profile: "standing",
  }), TypeError);
});

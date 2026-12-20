import test from "node:test";
import assert from "node:assert/strict";
import { SeatedPoseSmoother } from "./seated-avatar-pose-driver.js";

const pose = (timestamp, joints, ready = true) => ({ profile: "seated", timestamp, joints, ready });
const point = (x, confidence = 1) => ({ x, y: 0, z: 0, confidence });

test("smooths incoming joints and returns immutable renderer-neutral output", () => {
  const driver = new SeatedPoseSmoother({ response: 60 });
  const first = driver.update(pose(0, { head: point(1) }), 0);
  const next = driver.update(pose(16, { head: point(1) }), 16);
  assert.ok(next.joints.head.x > first.joints.head.x);
  assert.ok(next.joints.head.x < 1);
  assert.equal(Object.isFrozen(next.joints.head), true);
  assert.equal(next.joints.head.confidence > 0, true);
});

test("holds briefly then eases a missing joint toward neutral", () => {
  const driver = new SeatedPoseSmoother({ response: 14, missingGraceMs: 50 });
  driver.update(pose(0, { leftWrist: point(0.8) }), 0);
  const held = driver.update(pose(30, {}), 30);
  assert.ok(held.joints.leftWrist.x > 0);
  const faded = driver.update(pose(250, {}), 250);
  assert.ok(faded.joints.leftWrist.x < held.joints.leftWrist.x);
});

test("stale frames do not reintroduce old tracking positions", () => {
  const driver = new SeatedPoseSmoother({ response: 60, missingGraceMs: 0, staleAfterMs: 100 });
  driver.update(pose(0, { head: point(0.9) }), 0);
  const stale = driver.update(pose(0, { head: point(-0.9) }), 200);
  assert.equal(stale.stale, true);
  assert.ok(stale.joints.head.x < 0.9);
});

test("rejects non-seated or malformed frames", () => {
  const driver = new SeatedPoseSmoother();
  assert.throws(() => driver.update({ profile: "standing", timestamp: 0, joints: {} }, 0), TypeError);
});

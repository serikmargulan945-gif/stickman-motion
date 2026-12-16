import test from "node:test";
import assert from "node:assert/strict";
import { MotionGameBridge } from "./motion-bridge.js";

function frame(timestamp, overrides = {}) {
  const confidence = Object.fromEntries([
    "head", "leftShoulder", "rightShoulder", "leftWrist", "rightWrist", "leftHip", "rightHip",
  ].map((key) => [key, 0.95]));
  return {
    source: "motion", profile: "seated", timestamp, confidence,
    actions: { "reach.left": 0, "reach.right": 0, "lean.x": 0, "lean.y": 0, "head.pitch": 0 },
    gestures: { "hands.up": false, "hands.together": false, "torso.visible": false },
    ...overrides,
  };
}

test("dispatches a motion action only on threshold crossing", () => {
  const events = [];
  const bridge = new MotionGameBridge({ onEvent: (event) => events.push(event), cooldownMs: 0 });
  assert.equal(bridge.ingest(frame(100, { actions: { ...frame(0).actions, "reach.left": 0.8 } })).length, 1);
  assert.equal(bridge.ingest(frame(120, { actions: { ...frame(0).actions, "reach.left": 0.9 } })).length, 0);
  assert.equal(bridge.ingest(frame(140)).length, 0);
  assert.equal(bridge.ingest(frame(160, { actions: { ...frame(0).actions, "reach.left": 0.8 } })).length, 1);
  assert.equal(events[0].profile, "seated");
  assert.equal(events[0].action, "reach.left");
});

test("filters low-confidence actions and gestures", () => {
  const events = [];
  const confidence = { ...frame(0).confidence, leftWrist: 0.2, rightWrist: 0.2 };
  const bridge = new MotionGameBridge({ onEvent: (event) => events.push(event) });
  const f = frame(100, {
    confidence,
    actions: { ...frame(0).actions, "reach.left": 1 },
    gestures: { ...frame(0).gestures, "hands.up": true },
  });
  assert.deepEqual(bridge.ingest(f), []);
  assert.deepEqual(events, []);
});

test("dispatches gestures once until they are released", () => {
  const events = [];
  const bridge = new MotionGameBridge({ onEvent: (event) => events.push(event) });
  const up = (timestamp, active) => frame(timestamp, { gestures: { ...frame(0).gestures, "hands.up": active } });
  assert.equal(bridge.ingest(up(100, true)).length, 1);
  assert.equal(bridge.ingest(up(120, true)).length, 0);
  assert.equal(bridge.ingest(up(140, false)).length, 0);
  assert.equal(bridge.ingest(up(160, true)).length, 1);
  assert.equal(events.filter((event) => event.type === "onGesture").length, 2);
});

test("ignores stale, duplicate, and out-of-order frames", () => {
  const bridge = new MotionGameBridge({ onEvent: () => {} });
  assert.equal(bridge.ingest(frame(100), 500).length, 0);
  assert.equal(bridge.ingest(frame(200), 200).length, 0);
  assert.equal(bridge.ingest(frame(200), 200).length, 0);
  assert.equal(bridge.ingest(frame(150), 150).length, 0);
});

test("rejects malformed frames and resets edge state", () => {
  const bridge = new MotionGameBridge({ onEvent: () => {}, cooldownMs: 0 });
  assert.throws(() => bridge.ingest(null));
  const raised = (timestamp) => frame(timestamp, { actions: { ...frame(0).actions, "reach.right": 0.8 } });
  assert.equal(bridge.ingest(raised(100)).length, 1);
  bridge.reset();
  assert.equal(bridge.ingest(raised(90)).length, 1);
});


test("uses only actions produced by the shared MotionSDK frame contract", () => {
  const events = [];
  const bridge = new MotionGameBridge({ onEvent: (event) => events.push(event), cooldownMs: 0 });
  const base = frame(100);
  const input = {
    ...base,
    actions: { ...base.actions, "lean.x": 0.8 },
  };
  assert.equal(bridge.ingest(input).length, 1);
  assert.equal(events[0].action, "lean.x");
  assert.equal(events[0].type, "onMotionAction");
});

import test from "node:test";
import assert from "node:assert/strict";
import { GameRegistry, InputRouter, MotionSDK, createInputFrame, createMotionInputFrame, createMotionSDKFrame, SeatedMotionController, validateGameManifest } from "./core.js";

const manifest = { id: "sample.catch", title: "Catch Test", version: "1.0.0", creator: "Stickman Motion", supportedInputs: ["motion", "touch"] };

test("validates and normalizes a game manifest", () => {
  const game = validateGameManifest(manifest);
  assert.equal(game.id, "sample.catch");
  assert.equal(game.apiVersion, "0.1");
  assert.deepEqual(game.supportedInputs, ["motion", "touch"]);
});

test("rejects malformed IDs and unsupported input types", () => {
  assert.throws(() => validateGameManifest({ ...manifest, id: "../bad" }));
  assert.throws(() => validateGameManifest({ ...manifest, supportedInputs: ["camera-file"] }));
});

test("registry rejects duplicate IDs and filters supported input", () => {
  const registry = new GameRegistry();
  registry.register(manifest);
  assert.throws(() => registry.register(manifest), /already registered/);
  assert.equal(registry.list({ input: "motion" }).length, 1);
  assert.equal(registry.list({ input: "keyboard" }).length, 0);
});


test("normalizes touch, keyboard and controller frames for the shared router", () => {
  const touch = createInputFrame("touch", { "move.x": 1.4, "move.y": -0.4, ignored: NaN }, 25);
  assert.equal(touch.source, "touch");
  assert.equal(touch.timestamp, 25);
  assert.deepEqual({ ...touch.actions }, { "move.x": 1, "move.y": -0.4 });
  assert.equal(Object.isFrozen(touch), true);
  assert.equal(Object.isFrozen(touch.actions), true);
  const router = new InputRouter(["keyboard", "touch"]);
  const combined = router.compose([
    touch,
    createInputFrame("keyboard", { "move.x": -0.7, "jump": 1 }, 30),
  ]);
  assert.equal(combined.actions["move.x"], -0.7);
  assert.equal(combined.actions.jump, 1);
  assert.equal(combined.timestamp, 30);
});

test("keeps camera frames on the MotionSDK path and rejects malformed fallback frames", () => {
  assert.throws(() => createInputFrame("motion", { "move.x": 1 }));
  assert.throws(() => createInputFrame("keyboard", []));
  assert.throws(() => createInputFrame("touch", null));
});

test("missing landmarks produce neutral motion actions", () => {
  const frame = createMotionInputFrame([], 123);
  assert.equal(frame.timestamp, 123);
  assert.equal(frame.actions["reach.left"], 0);
  assert.equal(frame.actions["lean.x"], 0);
});

test("visible wrists and body lean map to normalized actions", () => {
  const landmarks = [];
  landmarks[0] = { x: 0.6, y: 0.2, visibility: 1 };
  landmarks[11] = { x: 0.4, y: 0.4, visibility: 1 };
  landmarks[12] = { x: 0.6, y: 0.4, visibility: 1 };
  landmarks[15] = { x: 0.4, y: 0.1, visibility: 1 };
  landmarks[16] = { x: 0.6, y: 0.4, visibility: 1 };
  const frame = createMotionInputFrame(landmarks, 456);
  assert.ok(frame.actions["reach.left"] > 0);
  assert.equal(frame.actions["reach.right"], 0);
  assert.ok(frame.actions["lean.x"] > 0);
});

test("input router clamps values and lets the highest-priority source win", () => {
  const router = new InputRouter(["motion", "keyboard"]);
  const result = router.compose([
    { source: "keyboard", timestamp: 5, actions: { "move.x": 0.5 } },
    { source: "motion", timestamp: 7, actions: { "move.x": 2, "reach.left": -2 } },
  ]);
  assert.equal(result.actions["move.x"], 1);
  assert.equal(result.actions["reach.left"], -1);
  assert.equal(result.timestamp, 7);
});

test("seated profile works without legs and exposes stable upper-body points", () => {
  const landmarks = [];
  landmarks[0] = { x: 0.51, y: 0.12, visibility: 0.95 };
  landmarks[11] = { x: 0.42, y: 0.32, visibility: 0.95 };
  landmarks[12] = { x: 0.60, y: 0.32, visibility: 0.95 };
  landmarks[13] = { x: 0.35, y: 0.42, visibility: 0.9 };
  landmarks[14] = { x: 0.67, y: 0.42, visibility: 0.9 };
  landmarks[15] = { x: 0.35, y: 0.10, visibility: 0.95 };
  landmarks[16] = { x: 0.67, y: 0.10, visibility: 0.95 };
  landmarks[23] = { x: 0.45, y: 0.68, visibility: 0.95 };
  landmarks[24] = { x: 0.57, y: 0.68, visibility: 0.95 };
  const frame = createMotionSDKFrame(landmarks, 1000, { profile: "seated" });
  assert.equal(frame.profile, "seated");
  assert.ok(frame.positions.head);
  assert.ok(frame.positions.leftWrist);
  assert.equal("leftAnkle" in frame.positions, false);
  assert.equal(frame.gestures["torso.visible"], true);
  assert.equal(frame.gestures["hands.up"], true);
});

test("MotionSDK provides position, action, gesture and confidence helpers", () => {
  const landmarks = [];
  landmarks[0] = { x: 0.5, y: 0.1, visibility: 0.9 };
  landmarks[11] = { x: 0.4, y: 0.3, visibility: 0.9 };
  landmarks[12] = { x: 0.6, y: 0.3, visibility: 0.9 };
  landmarks[15] = { x: 0.4, y: 0.09, visibility: 0.9 };
  landmarks[16] = { x: 0.6, y: 0.09, visibility: 0.9 };
  landmarks[23] = { x: 0.45, y: 0.65, visibility: 0.9 };
  landmarks[24] = { x: 0.55, y: 0.65, visibility: 0.9 };
  const sdk = new MotionSDK({ staleAfterMs: 250 });
  sdk.update(createMotionSDKFrame(landmarks, 1000, { profile: "seated" }));
  assert.ok(sdk.getPosition("head", 1100));
  assert.equal(sdk.getConfidence("head", 1100), 0.9);
  assert.ok(sdk.getAction("reach.left", 1100) > 0);
  assert.equal(sdk.getGesture("hands.up", 1100), true);
  assert.equal(sdk.getPosition("head", 1300), null);
  assert.equal(sdk.getAction("reach.left", 1300), 0);
  assert.equal(sdk.getFrame(1300).stale, true);
});

test("MotionSDK rejects invalid frames and preserves standing as the default profile", () => {
  const sdk = new MotionSDK();
  assert.throws(() => sdk.update(null));
  const frame = createMotionSDKFrame([], 42);
  assert.equal(frame.profile, "standing");
  assert.equal(frame.actions["reach.left"], 0);
});


test("seated movement uses shoulder motion without requiring hips or legs", () => {
  const controller = new SeatedMotionController({ deadZone: 0.05 });
  const frame = (x, z) => ({
    source: "motion",
    positions: {
      leftShoulder: { x: x - 0.1, z },
      rightShoulder: { x: x + 0.1, z },
    },
  });
  assert.deepEqual(controller.update(frame(0.5, 0.1)), { x: 0, z: 0, ready: true });
  const moved = controller.update(frame(0.62, 0.2));
  assert.ok(moved.x > 0);
  assert.ok(moved.z > 0);
  assert.equal(moved.ready, true);
});

test("seated movement resets its baseline when shoulders are lost", () => {
  const controller = new SeatedMotionController();
  const frame = (x) => ({
    source: "motion",
    positions: {
      leftShoulder: { x: x - 0.1, z: 0 },
      rightShoulder: { x: x + 0.1, z: 0 },
    },
  });
  controller.update(frame(0.5));
  assert.equal(controller.update({ source: "motion", positions: {} }).ready, false);
  assert.deepEqual(controller.update(frame(0.8)), { x: 0, z: 0, ready: true });
});

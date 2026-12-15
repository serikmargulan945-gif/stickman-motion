import test from "node:test";
import assert from "node:assert/strict";
import { GameRegistry, InputRouter, createMotionInputFrame, validateGameManifest } from "./core.js";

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
  landmarks[16] = { x: 0.6, y: 0.5, visibility: 1 };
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
import test from "node:test";
import assert from "node:assert/strict";
import { createEditorProject, addEditorScene, addSceneObject, addActionBlock } from "./editor.js";
import { createGameRuntime, dispatchGameEvent, stepGameRuntime } from "./runtime.js";
const manifest = { id: "runtime.demo", title: "Runtime test", version: "0.1.0", creator: "Tester", supportedInputs: ["touch", "motion"], rating: "everyone" };
function makeProject() {
  let p = addEditorScene(createEditorProject(manifest), { id: "main" });
  p = addSceneObject(p, "main", { id: "target_1", type: "target", x: 1, y: 2 });
  p = addSceneObject(p, "main", { id: "spawn_1", type: "spawn", visible: false });
  return p;
}
test("dispatches start and tap score events immutably", () => {
  let p = makeProject();
  p = addActionBlock(p, "main", { id: "start_1", event: "onStart", action: "addScore", value: 5 });
  p = addActionBlock(p, "main", { id: "tap_1", event: "onTap", action: "addScore", value: 2 });
  const initial = createGameRuntime(p, "main");
  const started = dispatchGameEvent(initial, "onStart");
  const tapped = dispatchGameEvent(started, "onTap", { targetId: "target_1" });
  assert.equal(initial.score, 0); assert.equal(started.score, 5); assert.equal(tapped.score, 7);
  assert.ok(Object.isFrozen(tapped) && Object.isFrozen(tapped.objects));
});
test("matches motion and gesture blocks", () => {
  let p = makeProject();
  p = addActionBlock(p, "main", { id: "move_1", event: "onMotionAction", when: "reach.right", action: "moveObject", targetId: "target_1", value: 3 });
  p = addActionBlock(p, "main", { id: "gesture_1", event: "onGesture", when: "hands.up", action: "addScore", value: 4 });
  let state = createGameRuntime(p, "main");
  state = dispatchGameEvent(state, "onMotionAction", { action: "reach.left" }); assert.equal(state.objects.target_1.x, 1);
  state = dispatchGameEvent(state, "onMotionAction", { action: "reach.right" }); assert.equal(state.objects.target_1.x, 4);
  state = dispatchGameEvent(state, "onGesture", { gesture: "hands.up" }); assert.equal(state.score, 4);
});
test("supports visibility and spawn actions", () => {
  let p = makeProject();
  p = addActionBlock(p, "main", { id: "hide_1", event: "onTap", action: "setVisible", targetId: "target_1", value: false });
  p = addActionBlock(p, "main", { id: "spawn_1", event: "onTap", action: "spawnObject" });
  const state = dispatchGameEvent(createGameRuntime(p, "main"), "onTap", { targetId: "target_1" });
  assert.equal(state.objects.target_1.visible, false); assert.equal(state.objects.spawn_1.visible, true);
});
test("clamps score and object movement", () => {
  let p = makeProject();
  p = addActionBlock(p, "main", { id: "score_1", event: "onTap", action: "addScore", value: 100000 });
  p = addActionBlock(p, "main", { id: "move_1", event: "onMotionAction", when: "reach.right", action: "moveObject", targetId: "target_1", value: 100 });
  let state = dispatchGameEvent(createGameRuntime(p, "main"), "onTap", { targetId: "target_1" });
  assert.equal(state.score, 100000);
  state = dispatchGameEvent(state, "onMotionAction", { action: "reach.right" }); assert.equal(state.objects.target_1.x, 100);
});

test("sprite falls under gravity and settles on the floor", () => {
  let p = addEditorScene(createEditorProject(manifest), { id: "main" });
  p = addSceneObject(p, "main", { id: "falling_sprite", type: "sprite", x: 0, y: 5 });
  let state = createGameRuntime(p, "main");
  const initial = state;
  state = stepGameRuntime(state, 0.05);
  assert.ok(state.objects.falling_sprite.y < 5);
  assert.equal(initial.objects.falling_sprite.y, 5);
  for (let i = 0; i < 100; i++) state = stepGameRuntime(state, 0.05);
  assert.equal(state.objects.falling_sprite.y, -9);
  assert.equal(state.objects.falling_sprite.grounded, true);
  assert.equal(state.objects.falling_sprite.velocityY, 0);
});
test("sprite lands on a platform instead of passing through it", () => {
  let p = addEditorScene(createEditorProject(manifest), { id: "main" });
  p = addSceneObject(p, "main", { id: "platform_1", type: "platform", x: 0, y: 0, scale: 1 });
  p = addSceneObject(p, "main", { id: "sprite_1", type: "sprite", x: 0, y: 8, scale: 1 });
  let state = createGameRuntime(p, "main");
  for (let i = 0; i < 100; i++) state = stepGameRuntime(state, 0.05);
  assert.equal(state.objects.sprite_1.y, 1.5);
  assert.equal(state.objects.sprite_1.grounded, true);
});
test("physics delta is bounded and static objects remain unchanged", () => {
  let p = makeProject();
  const state = createGameRuntime(p, "main");
  const advanced = stepGameRuntime(state, 10);
  assert.equal(advanced, state);
  assert.equal(advanced.objects.target_1.y, 2);
});

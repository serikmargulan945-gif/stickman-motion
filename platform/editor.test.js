import test from "node:test";
import assert from "node:assert/strict";
import { createEditorProject, addEditorScene, addSceneObject, updateSceneObject, addActionBlock, validateEditorProject } from "./editor.js";

const manifest = {
  id: "creator.demo", title: "Моя игра", version: "0.1.0", creator: "Player",
  supportedInputs: ["motion", "touch"], rating: "everyone",
};

test("creates an empty declarative project and adds a scene", () => {
  const project = addEditorScene(createEditorProject(manifest), { id: "main", name: "Главная сцена" });
  assert.equal(project.scenes.length, 1);
  assert.equal(project.scenes[0].name, "Главная сцена");
  assert.equal(validateEditorProject(project), true);
  assert.ok(Object.isFrozen(project) && Object.isFrozen(project.scenes[0]));
});

test("adds bounded scene objects without mutating the previous project", () => {
  const empty = addEditorScene(createEditorProject(manifest), { id: "main" });
  const project = addSceneObject(empty, "main", {
    id: "target-1", type: "target", name: "Цель", x: 2, y: 1, scale: 1.5,
  });
  assert.equal(empty.scenes[0].objects.length, 0);
  assert.equal(project.scenes[0].objects[0].x, 2);
  assert.throws(() => addSceneObject(project, "main", { id: "bad", type: "script" }));
  assert.throws(() => addSceneObject(project, "main", { id: "bad", type: "target", x: 1000 }));
});

test("adds safe visual action blocks for touch and motion events", () => {
  let project = addEditorScene(createEditorProject(manifest), { id: "main" });
  project = addSceneObject(project, "main", { id: "target-1", type: "target" });
  project = addActionBlock(project, "main", {
    id: "block-1", event: "onMotionAction", when: "reach.left",
    action: "moveObject", targetId: "target-1", value: 3,
  });
  project = addActionBlock(project, "main", {
    id: "block-2", event: "onGesture", when: "hands.up",
    action: "addScore", value: 10,
  });
  assert.equal(project.scenes[0].blocks.length, 2);
  assert.equal(validateEditorProject(project), true);
});

test("rejects executable or invalid blocks and missing references", () => {
  let project = addEditorScene(createEditorProject(manifest), { id: "main" });
  assert.throws(() => addActionBlock(project, "main", { id: "b1", event: "onTap", action: "eval" }));
  assert.throws(() => addActionBlock(project, "main", {
    id: "b1", event: "onMotionAction", when: "camera.raw", action: "addScore",
  }));
  assert.throws(() => addActionBlock(project, "main", {
    id: "b1", event: "onTap", action: "moveObject", targetId: "missing",
  }));
  assert.throws(() => addEditorScene(project, { id: "../bad" }));
});

test("moves and scales scene objects immutably within editor bounds", () => {
  let project = addEditorScene(createEditorProject(manifest), { id: "main" });
  project = addSceneObject(project, "main", { id: "target-1", type: "target", x: 0, y: 0 });
  const moved = updateSceneObject(project, "main", "target-1", { x: 4.5, y: -2, scale: 1.4 });
  assert.equal(project.scenes[0].objects[0].x, 0);
  assert.equal(moved.scenes[0].objects[0].x, 4.5);
  assert.equal(moved.scenes[0].objects[0].y, -2);
  assert.equal(moved.scenes[0].objects[0].scale, 1.4);
  assert.throws(() => updateSceneObject(moved, "main", "target-1", { x: 500 }));
  assert.throws(() => updateSceneObject(moved, "main", "missing", { x: 1 }));
});

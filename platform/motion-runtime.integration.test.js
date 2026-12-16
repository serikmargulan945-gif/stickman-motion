import test from "node:test";
import assert from "node:assert/strict";
import { createMotionSDKFrame } from "./core.js";
import { createEditorProject, addEditorScene, addSceneObject, addActionBlock } from "./editor.js";
import { createGameRuntime, dispatchGameEvent } from "./runtime.js";
import { MotionGameBridge } from "./motion-bridge.js";

test("connects pose landmarks through Motion Bridge to game runtime actions", () => {
  const landmarks = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 1 }));
  landmarks[0] = { x: 0.5, y: 0.2, z: 0, visibility: 1 };
  landmarks[11] = { x: 0.4, y: 0.4, z: 0, visibility: 1 };
  landmarks[12] = { x: 0.6, y: 0.4, z: 0, visibility: 1 };
  landmarks[15] = { x: 0.35, y: 0.1, z: 0, visibility: 1 };
  landmarks[16] = { x: 0.65, y: 0.1, z: 0, visibility: 1 };
  landmarks[23] = { x: 0.43, y: 0.7, z: 0, visibility: 1 };
  landmarks[24] = { x: 0.57, y: 0.7, z: 0, visibility: 1 };

  const manifest = {
    id: "motion.integration", title: "Motion integration", version: "0.1.0",
    creator: "Test", supportedInputs: ["motion", "touch"], rating: "everyone",
  };
  let project = addEditorScene(createEditorProject(manifest), { id: "main" });
  project = addSceneObject(project, "main", { id: "target_1", type: "target", x: 0, y: 0 });
  project = addActionBlock(project, "main", {
    id: "left_score", event: "onMotionAction", when: "reach.left", action: "addScore", value: 5,
  });
  project = addActionBlock(project, "main", {
    id: "right_move", event: "onMotionAction", when: "reach.right",
    action: "moveObject", targetId: "target_1", value: 2,
  });
  project = addActionBlock(project, "main", {
    id: "hands_score", event: "onGesture", when: "hands.up", action: "addScore", value: 2,
  });

  let runtime = createGameRuntime(project, "main");
  const bridge = new MotionGameBridge({
    cooldownMs: 0,
    onEvent: (event) => { runtime = dispatchGameEvent(runtime, event.type, event); },
  });
  const frame = createMotionSDKFrame(landmarks, 1000, { profile: "seated" });
  const events = bridge.ingest(frame, 1000);

  assert.equal(frame.profile, "seated");
  assert.ok(events.some((event) => event.action === "reach.left"));
  assert.ok(events.some((event) => event.action === "reach.right"));
  assert.ok(events.some((event) => event.gesture === "hands.up"));
  assert.equal(runtime.score, 7);
  assert.equal(runtime.objects.target_1.x, 2);
});

import { validateEditorProject } from "./editor.js";
const MAX_SCORE = 1_000_000;
const MAX_LOG = 50;
function freezeState(state) {
  for (const object of Object.values(state.objects)) Object.freeze(object);
  Object.freeze(state.objects); Object.freeze(state.eventLog);
  return Object.freeze(state);
}
export function createGameRuntime(project, sceneId) {
  validateEditorProject(project);
  const scene = project.scenes.find((item) => item.id === sceneId);
  if (!scene) throw new Error("Scene not found: " + sceneId);
  const objects = Object.create(null);
  for (const object of scene.objects) objects[object.id] = {
    id: object.id, type: object.type, name: object.name, x: object.x, y: object.y,
    z: object.z, scale: object.scale, visible: object.visible,
  };
  return freezeState({ project, sceneId, score: 0, objects, status: "running", eventLog: [] });
}
export function dispatchGameEvent(state, event, payload = {}) {
  if (!state || state.status !== "running") return state;
  const scene = state.project.scenes.find((item) => item.id === state.sceneId);
  if (!scene) throw new Error("Runtime scene no longer exists.");
  const next = { ...state, objects: Object.fromEntries(Object.entries(state.objects).map(([id, object]) => [id, { ...object }])), eventLog: [...state.eventLog] };
  const matching = scene.blocks.filter((block) => {
    if (block.event !== event) return false;
    if (event === "onMotionAction") return payload.action === block.when;
    if (event === "onGesture") return payload.gesture === block.when;
    if (event === "onTap" && block.targetId) return block.targetId === payload.targetId;
    return true;
  });
  for (const block of matching) {
    const target = block.targetId ? next.objects[block.targetId] : null;
    switch (block.action) {
      case "addScore": next.score = Math.max(-MAX_SCORE, Math.min(MAX_SCORE, next.score + block.value)); break;
      case "moveObject":
        if (target) { const axis = ["x", "y", "z"].includes(payload.axis) ? payload.axis : "x"; target[axis] = Math.max(-100, Math.min(100, target[axis] + block.value)); }
        break;
      case "setVisible": if (target) target.visible = block.value; break;
      case "spawnObject": { const spawn = target ?? Object.values(next.objects).find((object) => object.type === "spawn"); if (spawn) spawn.visible = true; break; }
      case "playSound": next.eventLog.push({ type: "playSound", value: block.value }); break;
      default: break;
    }
    next.eventLog.push({ type: "action", event, action: block.action, targetId: block.targetId });
  }
  if (next.eventLog.length > MAX_LOG) next.eventLog.splice(0, next.eventLog.length - MAX_LOG);
  return freezeState(next);
}

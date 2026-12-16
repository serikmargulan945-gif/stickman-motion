import { validateGameManifest } from "./core.js";

const OBJECT_TYPES = new Set(["sprite", "platform", "target", "spawn", "text"]);
const EVENTS = new Set(["onStart", "onTap", "onMotionAction", "onGesture"]);
const ACTIONS = new Set(["moveObject", "setVisible", "addScore", "playSound", "spawnObject"]);
const MOTION_ACTIONS = new Set(["reach.left", "reach.right", "lean.x"]);
const GESTURES = new Set(["hands.up", "hands.together", "torso.visible"]);
const AVATAR_PRESETS = new Set(["hero", "robot", "runner"]);
const AVATAR_OUTFITS = new Set(["explorer", "armor", "sport"]);
const AVATAR_ACCESSORIES = new Set(["none", "visor", "cap"]);
const AVATAR_COLORS = new Set(["#35c9a5", "#5d8df5", "#e5a34b", "#bd7ce8", "#e87591", "#e8edf2"]);
const ID_PATTERN = /^[a-z0-9][a-z0-9_-]{1,47}$/;

function requireId(value, label) {
  if (typeof value !== "string" || !ID_PATTERN.test(value)) throw new TypeError(label + " must be a safe 2–48 character ID.");
  return value;
}
function finiteRange(value, label, min, max, fallback) {
  const n = value === undefined ? fallback : value;
  if (!Number.isFinite(n) || n < min || n > max) throw new TypeError(label + " is out of range.");
  return n;
}
function freezeProject(project) {
  if (project.avatar && !Object.isFrozen(project.avatar)) Object.freeze(project.avatar);
  for (const scene of project.scenes) {
    for (const object of scene.objects) Object.freeze(object);
    for (const block of scene.blocks) Object.freeze(block);
    Object.freeze(scene.objects); Object.freeze(scene.blocks); Object.freeze(scene);
  }
  Object.freeze(project.scenes);
  return Object.freeze(project);
}

/** Creates a declarative project. It contains data blocks, never executable scripts. */
export function createEditorProject(manifestInput) {
  const manifest = validateGameManifest(manifestInput);
  return freezeProject({
    schemaVersion: 1,
    game: manifest,
    avatar: { preset: "hero", color: "#35c9a5", accent: "#e8edf2", outfit: "explorer", accessory: "none" },
    scenes: [],
  });
}

export function addEditorScene(project, sceneInput) {
  if (!project || project.schemaVersion !== 1 || !Array.isArray(project.scenes)) throw new TypeError("Invalid editor project.");
  const id = requireId(sceneInput?.id, "Scene ID");
  if (project.scenes.some((scene) => scene.id === id)) throw new Error("Scene already exists: " + id);
  const scene = Object.freeze({
    id,
    name: typeof sceneInput.name === "string" && sceneInput.name.trim() ? sceneInput.name.trim().slice(0, 60) : "Новая сцена",
    background: typeof sceneInput.background === "string" ? sceneInput.background.slice(0, 40) : "sky",
    objects: Object.freeze([]),
    blocks: Object.freeze([]),
  });
  return freezeProject({ ...project, scenes: [...project.scenes, scene] });
}

export function addSceneObject(project, sceneId, objectInput) {
  const scene = project?.scenes?.find((item) => item.id === sceneId);
  if (!scene) throw new Error("Scene not found: " + sceneId);
  const id = requireId(objectInput?.id, "Object ID");
  if (scene.objects.some((item) => item.id === id)) throw new Error("Object already exists: " + id);
  if (!OBJECT_TYPES.has(objectInput.type)) throw new TypeError("Unsupported scene object type.");
  const object = {
    id, type: objectInput.type,
    name: typeof objectInput.name === "string" ? objectInput.name.trim().slice(0, 60) : id,
    x: finiteRange(objectInput.x, "Object x", -100, 100, 0),
    y: finiteRange(objectInput.y, "Object y", -100, 100, 0),
    z: finiteRange(objectInput.z, "Object z", -100, 100, 0),
    scale: finiteRange(objectInput.scale, "Object scale", 0.1, 10, 1),
    visible: objectInput.visible !== false,
  };
  return replaceScene(project, sceneId, { ...scene, objects: [...scene.objects, object] });
}

/** Moves or resizes one object while keeping project updates immutable. */
export function updateSceneObject(project, sceneId, objectId, changes = {}) {
  const scene = project?.scenes?.find((item) => item.id === sceneId);
  if (!scene) throw new Error("Scene not found: " + sceneId);
  const current = scene.objects.find((item) => item.id === objectId);
  if (!current) throw new Error("Object not found: " + objectId);
  const updated = {
    ...current,
    x: changes.x === undefined ? current.x : finiteRange(changes.x, "Object x", -100, 100, current.x),
    y: changes.y === undefined ? current.y : finiteRange(changes.y, "Object y", -100, 100, current.y),
    z: changes.z === undefined ? current.z : finiteRange(changes.z, "Object z", -100, 100, current.z),
    scale: changes.scale === undefined ? current.scale : finiteRange(changes.scale, "Object scale", 0.1, 10, current.scale),
  };
  return replaceScene(project, sceneId, {
    ...scene,
    objects: scene.objects.map((item) => item.id === objectId ? updated : item),
  });
}

export function addActionBlock(project, sceneId, blockInput) {
  const scene = project?.scenes?.find((item) => item.id === sceneId);
  if (!scene) throw new Error("Scene not found: " + sceneId);
  const id = requireId(blockInput?.id, "Block ID");
  if (scene.blocks.some((item) => item.id === id)) throw new Error("Block already exists: " + id);
  const event = blockInput.event, action = blockInput.action;
  if (!EVENTS.has(event)) throw new TypeError("Unsupported block event.");
  if (!ACTIONS.has(action)) throw new TypeError("Unsupported block action.");
  if (event === "onMotionAction" && !MOTION_ACTIONS.has(blockInput.when)) throw new TypeError("Unsupported motion action.");
  if (event === "onGesture" && !GESTURES.has(blockInput.when)) throw new TypeError("Unsupported motion gesture.");
  const targetId = blockInput.targetId == null ? null : requireId(blockInput.targetId, "Target object ID");
  if (targetId && !scene.objects.some((object) => object.id === targetId)) throw new Error("Block target object does not exist.");
  if (["moveObject", "setVisible"].includes(action) && !targetId) throw new TypeError("This action requires a target object.");
  const block = {
    id, event, action, when: blockInput.when ?? null, targetId,
    value: action === "addScore" ? finiteRange(blockInput.value, "Score value", -100000, 100000, 1)
      : action === "moveObject" ? finiteRange(blockInput.value, "Move value", -100, 100, 1)
      : action === "setVisible" ? blockInput.value !== false
      : typeof blockInput.value === "string" ? blockInput.value.slice(0, 120) : null,
  };
  return replaceScene(project, sceneId, { ...scene, blocks: [...scene.blocks, block] });
}


/** Updates the project's visual avatar settings without allowing arbitrary markup or styles. */
export function updateEditorAvatar(project, changes = {}) {
  if (!project || project.schemaVersion !== 1) throw new TypeError("Invalid editor project.");
  const current = { preset: "hero", color: "#35c9a5", accent: "#e8edf2", outfit: "explorer", accessory: "none", ...(project.avatar ?? {}) };
  const next = {
    preset: changes.preset === undefined ? current.preset : changes.preset,
    color: changes.color === undefined ? current.color : changes.color,
    accent: changes.accent === undefined ? current.accent : changes.accent,
    outfit: changes.outfit === undefined ? current.outfit : changes.outfit,
    accessory: changes.accessory === undefined ? current.accessory : changes.accessory,
  };
  if (!AVATAR_PRESETS.has(next.preset)) throw new TypeError("Unsupported avatar preset.");
  if (!AVATAR_COLORS.has(next.color) || !AVATAR_COLORS.has(next.accent)) throw new TypeError("Unsupported avatar color.");
  if (!AVATAR_OUTFITS.has(next.outfit) || !AVATAR_ACCESSORIES.has(next.accessory)) throw new TypeError("Unsupported avatar style.");
  return freezeProject({ ...project, avatar: next });
}

export function validateEditorProject(project) {
  if (!project || project.schemaVersion !== 1 || !Array.isArray(project.scenes)) throw new TypeError("Invalid editor project.");
  validateGameManifest(project.game);
  if (project.avatar) {
    if (!AVATAR_PRESETS.has(project.avatar.preset) || !AVATAR_COLORS.has(project.avatar.color) || !AVATAR_COLORS.has(project.avatar.accent) || (project.avatar.outfit !== undefined && !AVATAR_OUTFITS.has(project.avatar.outfit)) || (project.avatar.accessory !== undefined && !AVATAR_ACCESSORIES.has(project.avatar.accessory))) throw new TypeError("Invalid avatar settings.");
  }
  const sceneIds = new Set();
  for (const scene of project.scenes) {
    requireId(scene.id, "Scene ID");
    if (sceneIds.has(scene.id)) throw new Error("Duplicate scene ID.");
    sceneIds.add(scene.id);
    const objectIds = new Set(scene.objects.map((object) => object.id));
    for (const block of scene.blocks) {
      if (block.targetId && !objectIds.has(block.targetId)) throw new Error("Block target object does not exist.");
      if (!EVENTS.has(block.event) || !ACTIONS.has(block.action)) throw new TypeError("Invalid action block.");
      if (block.event === "onMotionAction" && !MOTION_ACTIONS.has(block.when)) throw new TypeError("Invalid motion action.");
      if (block.event === "onGesture" && !GESTURES.has(block.when)) throw new TypeError("Invalid motion gesture.");
    }
  }
  return true;
}

function replaceScene(project, sceneId, replacement) {
  return freezeProject({
    ...project,
    scenes: project.scenes.map((scene) => scene.id === sceneId ? replacement : scene),
  });
}

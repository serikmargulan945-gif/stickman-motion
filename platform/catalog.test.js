import test from "node:test";
import assert from "node:assert/strict";
import { GameCatalog, STARTER_TEMPLATES, gameCatalog } from "./catalog.js";

test("starter catalog contains motion and ordinary game templates", () => {
  assert.ok(STARTER_TEMPLATES.some((item) => item.category === "motion"));
  assert.ok(STARTER_TEMPLATES.some((item) => item.category === "adventure"));
  assert.ok(STARTER_TEMPLATES.some((item) => item.category === "arcade"));
  assert.equal(gameCatalog.list().length, 4);
});

test("catalog filters by category, input and search query", () => {
  assert.equal(gameCatalog.list({ category: "motion" }).length, 2);
  assert.equal(gameCatalog.list({ input: "keyboard" }).length, 2);
  assert.equal(gameCatalog.list({ query: "лови" })[0].id, "motion-catch");
  assert.equal(gameCatalog.list({ category: "motion", input: "keyboard" }).length, 0);
});

test("catalog creates validated manifests from safe metadata", () => {
  const manifest = gameCatalog.createManifest("motion-catch", {
    id: "my-first-game",
    title: "Моя первая игра",
    creator: "Player",
  });
  assert.equal(manifest.id, "my-first-game");
  assert.equal(manifest.title, "Моя первая игра");
  assert.deepEqual(manifest.supportedInputs, ["motion", "touch"]);
  assert.equal(manifest.rating, "everyone");
});

test("catalog rejects invalid templates, duplicate IDs and unknown template IDs", () => {
  assert.throws(() => new GameCatalog([{ id: "../bad", supportedInputs: ["motion"] }]));
  assert.throws(() => new GameCatalog([
    { id: "same-id", supportedInputs: ["motion"] },
    { id: "same-id", supportedInputs: ["touch"] },
  ]), /Duplicate/);
  assert.throws(() => gameCatalog.createManifest("not-a-template", {
    id: "my-first-game", creator: "Player",
  }), /Unknown/);
  assert.throws(() => gameCatalog.createManifest("motion-catch", {
    id: "../bad", creator: "Player",
  }));
});

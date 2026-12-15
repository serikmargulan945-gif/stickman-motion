# Stickman Motion — Platform Architecture

## Product direction

Stickman Motion is a user-generated game platform. It supports conventional games (touch, keyboard, controller) and makes camera-based motion control a first-class input option. Motion capture is a shared platform capability, not a requirement for every game.

## Runtime layers

1. **Platform shell** — discovery, categories, search, player profiles, library, settings.
2. **Creator** — visual scene editor, reusable assets, event/action blocks, preview and publishing.
3. **Game runtime** — 2D/3D scenes, rendering, physics, audio, lifecycle and save-state interfaces.
4. **Input system** — normalized actions from touch, keyboard, controller and Motion Engine. Games consume actions, never camera/model-specific landmarks.
5. **Motion Engine** — camera acquisition, pose/hand inference, coordinate normalization, confidence, temporal filtering and seated/standing profiles.
6. **Platform services** — identity, cloud saves, game catalog, publishing, moderation, matchmaking and multiplayer.

## Critical boundary: Motion Engine → Input System

The Motion Engine owns camera and model details. It emits timestamped, normalized observations. The Input System converts observations into stable, game-neutral actions such as move.x, move.y, reach.left, reach.right, lean.x, and lean.y. Every game declares which action names it consumes. This lets the same game run with motion, touch, keyboard or controller input.

Pose landmarks are estimates, not guaranteed ground truth. Each observation carries confidence and timestamp. Games must tolerate missing or low-confidence input and offer non-camera controls where practical. Seated mode focuses on head, shoulders, elbows, wrists and torso; it must not depend on ankles or a full-body T-pose. Finger-level controls require a separate hand-tracking capability and must be optional.

## Game package and creator safety

User-created games should initially be declarative packages: metadata, scenes, assets, action bindings, events and allowlisted actions. Do not execute arbitrary uploaded JavaScript or native code in the first creator release. Validate package version, IDs, asset sizes, action names and resource limits before publishing. Add moderation, reporting, version rollback and private/unlisted drafts before public publishing.

Suggested package shape:

- manifest.json: id, title, creator, version, engine compatibility, supported inputs, age/content rating.
- scenes/: declarative scene graphs.
- assets/: images, audio and approved 3D assets.
- logic/: event/action graph data, not executable scripts.
- bindings: mappings from normalized actions to game actions.

## Platform phases

- **0.1 Motion foundation:** reliable camera lifecycle, pose/hand confidence, smoothing, seated/standing profiles and diagnostics.
- **0.2 Input contract:** normalized action frames and keyboard/touch fallback.
- **0.3 Game runtime:** multiple built-in games using the same input contract.
- **0.4 Discovery:** local game catalog, categories, favorites and player profile shell.
- **0.5 Creator MVP:** templates and visual event/action blocks.
- **0.6 Publishing:** package validation, drafts, moderation and versioning.
- **1.0 Online:** accounts, cloud saves, friends, rooms and multiplayer.

## Device strategy

Keep the web client as the cross-device discovery and creator surface where browser APIs permit. Keep Android camera and inference optimized natively where needed. Both clients must implement the same input contract and game-package format. Do not promise identical performance across devices; expose capability checks and graceful fallbacks.

## Current implementation boundary

The existing web prototype and Android prototype remain experimental clients. The first platform-core module defines the shared game manifest registry and normalized input contract. It does not yet imply that catalog, creator, cloud services or multiplayer are implemented.
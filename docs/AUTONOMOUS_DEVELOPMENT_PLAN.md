# Stickman Motion — Autonomous Development Plan

## Operating rules

- Preserve the existing project and all working features.
- Keep implementation on `experiment/instanthmr-android`; do not merge into `main` without explicit user approval.
- Work in small, reviewable, reversible commits. Never overwrite unrelated files.
- Prefer free and open-source dependencies. Do not add paid APIs, subscriptions, hosted inference, or required cloud services.
- Do not download or bundle model weights with restrictive or unclear terms. Review licensing and intended-use restrictions first.
- The user selected a feature-first sequence: defer automated checks, device/manual testing, and APK builds until the core feature set is implemented. The existing Android workflow is retained but temporarily changed to manual-only dispatch; restore push-triggered CI at the final verification phase. Do not claim anything was tested unless it was run and its result is available.
- Maintain a concise progress log with completed work, changed files, known limitations, and the next task.
- If a task requires a device, credentials, a paid service, legal approval, or user decision, record the blocker and continue with an independent task.

## Product direction

Stickman Motion is a game platform that supports ordinary input (touch, keyboard, controller) and optional camera-based motion input. Motion capture is a shared platform capability, not a requirement for every game. The Android camera prototype and web prototype remain separate clients until their shared contracts are stable.

The immediate experience target is a seated-friendly 3D game: a person can sit in front of a phone or computer camera, control a full 3D character with upper-body movement, and switch to touch/keyboard fallback. Full-body standing capture and higher-detail reconstruction remain later optional capabilities.

## Work phases and acceptance criteria

### Phase A — Preserve and map the current implementation
- Inventory web app, platform modules, creator, Android prototype, workflows, and documentation.
- Identify duplicated responsibilities and missing interfaces without rewriting working modules.
- Keep Android experimental branch isolated from `main`.
- Acceptance: architecture map and prioritized backlog are current.

### Phase B — Shared platform foundation
- Define stable game manifest, input action names, capability declarations, lifecycle, and save-state interfaces.
- Keep games independent of camera/model-specific landmarks.
- Add safe package validation boundaries; do not execute arbitrary uploaded scripts.
- Acceptance: built-in game can consume normalized input from at least one ordinary input source and the motion adapter contract.

### Phase C — 3D character and seated motion
- Improve connected torso/pelvis/limb geometry and stable joint orientation.
- Establish consistent left/right, up/down, depth, camera mirroring, and root coordinate conventions.
- Support seated upper-body tracking (head, shoulders, elbows, wrists, torso) without requiring ankles or a T-pose.
- Make hand/finger tracking optional; degrade gracefully when confidence is low or a joint is occluded.
- Acceptance: a coherent 3D character can be driven by normalized seated pose data, with touch/keyboard fallback.

### Phase D — Game runtime and first playable experience
- Implement a reusable scene/game lifecycle and first-person-friendly camera option.
- Add movement, crouch/lean, block/guard and interaction mappings only where the input signal is stable.
- Provide pause, settings, and accessible controls.
- Acceptance: one complete offline playable game loop using the shared input contract.

### Phase E — Creator and platform shell
- Integrate catalog, game launch, settings, creator templates, and declarative event/action blocks.
- Keep publishing private/unlisted until validation and moderation controls exist.
- Acceptance: users can select and launch built-in games; creator MVP can save a valid local project.

### Phase F — Android packaging and optimization
- Stabilize camera lifecycle, frame conversion, background inference, and Android/web input parity.
- Build a distributable Android package using free CI tooling.
- Acceptance: reproducible debug APK build; device-specific performance claims only after target-device measurements.

### Phase G — Final verification and release preparation
- Only after the core feature phases: run full automated checks, inspect build output, and prepare a manual device checklist.
- Resolve release blockers and document limitations. Do not claim production readiness until verified.

## Progress log

### 2026-12-16 — Autonomy setup
- Confirmed repository: `serikmargulan945-gif/stickman-motion`.
- Confirmed working branch: `experiment/instanthmr-android`; main remains separate.
- Inspected existing platform architecture, Android prototype, InstantHMR audit, and Android build workflow.
- Existing project already has a platform-core module, JVM tests, Android build workflow, and an isolated Android camera/pose prototype.
- Important limitation: current MediaPipe Pose-33/world landmarks are not InstantHMR/MHR and are not a production full-body reconstruction.
- Next: inspect current runtime and creator boundaries; update backlog with the smallest safe implementation tasks.


### 2026-12-16 — Background workflow and test deferral
- Added GitHub issue #1 as the persistent development backlog.
- Added a daily ChatGPT automation to inspect the roadmap, implement the next independent task on the experimental branch, commit small changes, and update this log. It is scheduled to begin 2026-12-17 at approximately 19:00 Asia/Almaty; it is a daily run, not a continuously running 24/7 process.
- Changed `.github/workflows/android-prototype.yml` to manual dispatch only. The existing syntax checks, unit tests, and Android APK build remain available for the final verification phase, but pushes no longer trigger them during feature development.
- Next: audit current 3D rendering and the creator/runtime integration, then implement the next scoped feature without a broad rewrite.

### 2026-12-17 — Normalized fallback input contract
- Files changed: `.github/workflows/android-prototype.yml`, `platform/core.js`, `platform/core.test.js`, and this progress log.
- Corrected the Android workflow trigger to `workflow_dispatch` only. The previous branch-push trigger was still present despite the earlier log claiming it had been removed. Existing syntax checks, unit tests, and APK packaging steps remain intact for the final manual verification phase.
- Added `createInputFrame(source, actions, timestamp)` for touch, keyboard, and controller input. It clamps finite action values to [-1, 1], ignores non-finite values, freezes the normalized frame, and rejects invalid sources/shapes. Camera frames remain on the separate MotionSDK path.
- Added focused unit-test cases for normalization, immutability, router priority, and invalid fallback inputs. Tests were not executed, per the feature-first instruction.
- Blockers: none for this task. Seated pose tracking and 3D rendering still need further implementation; no target-phone validation has been performed.
- Next: inspect the existing 3D avatar/runtime integration and implement one small seated upper-body animation improvement without changing the working renderer wholesale.


### 2026-12-18 — Seated preview pose for the 3D avatar
- Files changed: `platform/avatar-3d.js` and this progress log.
- Added a dedicated `Сидя` pose to the existing 3D avatar preview controls. The existing procedural rig now eases both legs into a seated configuration (thighs forward, knees flexed), adds a slight forward torso inclination, and keeps the existing head/arm animation and manual joint controls intact.
- This is a preview pose only: it does not yet create a chair, infer seat height, or connect live seated MotionSDK observations to the avatar. No new dependency or model weights were added.
- Blockers: visual verification and target-phone/manual testing remain deferred until the core feature set is implemented. The current avatar module loads Three.js from jsDelivr, so offline availability of that preview still depends on the browser cache/network; replacing that existing dependency is outside this scoped change.
- Next: add a small adapter that applies confidence-aware seated MotionSDK positions to the existing avatar joints, preserving the manual preview controls as fallback.


### 2026-12-19 — Seated avatar pose mapping contract
- Files changed: `platform/seated-avatar-pose.js`, `platform/seated-avatar-pose.test.js`, and this progress log.
- Added a renderer-neutral adapter that maps the existing seated MotionSDK frame into avatar-relative head, shoulder, elbow, wrist, and optional hip positions. Coordinates are centered between the shoulders and expressed in shoulder-width units, with +Y upward and an optional horizontal mirror.
- The adapter requires confident shoulder anchors before declaring the pose ready. Individual low-confidence or missing joints are omitted rather than replaced with zero, allowing a renderer to retain/blend its last stable pose. It does not mutate the input frame or depend on Three.js. Added focused unit-test cases for normalization, mirroring, confidence filtering, and invalid frames; these tests were not run.
- Blockers: the existing avatar preview still has no public rig-update API, so this adapter is not yet wired into live 3D rendering. No device/manual checks or automated tests were run.
- Next: add a small, explicit pose-application boundary to the existing avatar renderer and define how missing joints blend toward neutral without overwriting manual controls.

### 2026-12-20 — Seated pose smoothing boundary
- Files changed: `platform/seated-avatar-pose-driver.js`, `platform/seated-avatar-pose-driver.test.js`, and this progress log.
- Added a renderer-neutral `SeatedPoseSmoother` between mapped MotionSDK pose data and a future rig adapter. It applies time-based exponential smoothing, briefly holds missing joints, then eases them toward neutral; stale frames cannot reintroduce old positions. Output is immutable and uses named upper-body/hip joints.
- Added focused test cases for smoothing, missing-joint fallback, stale-frame handling, and malformed input. Tests were not executed; no target-phone/manual checks were performed.
- Blockers: the current procedural avatar preview is a self-contained script without an exported rig-update API. The new smoother is therefore a stable boundary module, not yet connected to visible 3D bones. The next integration should expose a narrow update method from the existing renderer rather than rewrite it.
- Next: add a minimal rig-update API to the current avatar preview and map smoothed head/arm/torso joint positions to its existing groups, retaining the seated preview pose and manual controls as fallback.


### 2026-12-21 — First renderer-facing seated motion bridge
- Files changed: `platform/avatar-3d.js` and this progress log.
- Added a narrow canvas API: `setSeatedPose(pose)` accepts the renderer-neutral seated pose output (including the smoother output), and `clearSeatedPose()` returns the preview to its relaxed fallback. Added a Motion mode selector. The existing renderer and procedural rig remain in place.
- The bridge maps shoulder-to-elbow and elbow-to-wrist vectors into shoulder/elbow rotations, uses shoulder alignment/depth for torso orientation, and maps head offsets to head rotation. Existing manual joint editing remains available; choosing Motion explicitly switches out of manual mode.
- Blockers/limitations: this is the first renderer connection, not a complete live camera pipeline. No code in this task connects the Android/web camera stream to the canvas API. Missing joints currently retain their existing joint rotation rather than using a dedicated per-joint neutral blend at the rig boundary. The canvas API is local to each avatar canvas and must be called by the future client integration.
- Validation: automated tests and manual/target-phone checks were not run, as requested. No performance or visual correctness claims are made.
- Next: inspect the web/creator runtime for the cleanest place to connect mapped + smoothed MotionSDK frames to `canvas.setSeatedPose`; preserve touch/manual fallback and avoid coupling the renderer to camera-specific landmarks.


### 2026-12-22 — Web creator seated motion to 3D avatar connection
- Files changed: `creator.js` and this progress log.
- Connected the existing seated MotionSDK frame callback to `mapSeatedMotionToAvatarPose`, then `SeatedPoseSmoother`, then the existing avatar canvas `setSeatedPose` bridge. The mapping enables horizontal mirroring to match the creator's mirrored front-camera preview. The smoother is reset and the avatar bridge is cleared when the camera is disabled or preview stops.
- This closes the previously missing web-creator connection between camera frames and the 3D preview, provided the existing avatar canvas has mounted. It does not establish Android parity or prove visual correctness; the preview still uses the existing remote MediaPipe WASM/model assets. No new model weights or paid services were added.
- Blockers/limitations: the creator uses MediaPipe Pose Landmarker Lite from remote CDN/storage URLs; fully offline inference and a self-contained distributable model remain unresolved. The canvas mount timing and visual coordinate conventions have not been verified in a browser. Automated tests and target-phone/manual checks were not run.
- Next: add a small, explicit readiness/diagnostic signal for the avatar motion path and ensure frames arriving before the canvas mounts are not silently lost; then audit seated torso/pelvis orientation and input fallback.

### 2026-12-23 — Retain seated pose while the 3D avatar initializes
- Files changed: `creator.js` and this progress log.
- Added a latest-pose handoff buffer between the camera callback and the 3D canvas. If a normalized/smoothed seated pose arrives before Three.js has mounted the avatar canvas, the newest pose is retained and retried from the preview animation loop instead of being silently discarded.
- Added a small runtime status distinction for avatar initialization, valid seated tracking, missing shoulder anchors, unavailable bridge, and non-seated profile. Clearing/stopping the camera and stopping the preview clear the buffered pose and reset the status.
- No dependencies, model weights, or hosted services were added. The change addresses the web creator's canvas mount race only; it does not solve remote MediaPipe asset availability or Android parity.
- Blockers: visual coordinate correctness and canvas timing still need browser verification later. Automated tests and target-phone/manual checks were not run, per the feature-first plan.
- Next: add a bounded stale-frame release for the avatar bridge, then audit torso/pelvis orientation and ensure manual/touch fallback is explicit when motion tracking is unavailable.

# InstantHMR integration plan

This document describes the intended native Android pipeline. It is a plan, not a claim that InstantHMR is already running in the app.

## Target result

A live camera image drives a rigged 3D character. The app must output a stable 3D pose, not merely draw a 2D skeleton. The first milestone is one tracked person and one 3D mannequin; multiplayer and combat logic remain out of scope until tracking is reliable.

## Verified upstream model contract

The upstream InstantHMR implementation is a multi-stage pipeline:

1. Find a person and produce a bounding box in full-frame pixel coordinates.
2. Crop the RGB frame around that box, resize to the model's 288-pixel input, and apply the exact normalization and camera-conditioning preprocessing used upstream.
3. Run an InstantHMR ONNX graph. Its inputs include `image` and `cliff_cond`; fit graphs also use crop and camera inputs.
4. Read MHR pose parameters, body-shape parameters, camera translation, and 2D keypoints.
5. Run the separate `mhr-body.onnx` graph to decode the parameters into 70 3D joints and a body mesh.
6. Apply causal temporal pose filtering, then map the 3D joints/rig parameters to the game's character skeleton.

The released 70-joint layout includes body landmarks and finger landmarks. This is promising for hand articulation, but it does not guarantee exact recovery when a hand is fully hidden behind the torso.

## Android implementation stages

### Stage A — camera measurements (current scaffold)

- CameraX front-camera preview.
- Keep-only-latest analysis strategy.
- Count frames delivered to ImageAnalysis, and display frame dimensions and rotation.
- Keep all camera frames on-device.

The displayed FPS is the ImageAnalysis delivery rate. It is not a measurement of the preview's screen refresh rate.

### Stage B — frame preparation

- Read the CameraX YUV frame without retaining it after processing.
- Respect the frame's rotation metadata.
- Convert to RGB efficiently and avoid unnecessary full-resolution copies.
- Keep the model input unmirrored; mirror only the visual preview if needed, so left/right joint semantics remain consistent.
- Add a repeatable test frame path before live inference is enabled.

### Stage B — frame preparation (partially implemented)

- CameraX YUV_420_888 frames are converted to upright RGB24 on the analysis executor.
- The diagnostic analyzer currently samples every second source pixel in each dimension to reduce conversion work. This is a performance-oriented intermediate frame, not the final model crop.
- Added `PersonCropPreprocessor` to create a padded square RGB crop from a person bounding box and convert that crop to ImageNet-normalized float32 NCHW data.
- The crop utility is not connected to a detector or ONNX model yet. Its affine sampling must still be compared against the upstream implementation with deterministic reference frames before it is treated as model-equivalent.
- The front-camera analysis input remains unmirrored. Any preview mirror transform must be applied consistently to displayed landmarks, not silently to model input.
- Added JVM unit tests for crop centering and geometry, zero-padding outside frame bounds, RGB-to-ImageNet NCHW channel ordering/normalization, and invalid input rejection. CI now runs `testDebugUnitTest` before assembling the debug APK.

### Stage C — person box

InstantHMR expects a person bounding box; it is not a raw-camera-to-pose model by itself. Evaluate an on-device single-person detector suitable for Android. Reuse the existing pose tracker only as a temporary source of a person box if necessary; do not treat its 2D landmarks as the final 3D result. Avoid porting the upstream Python RF-DETR demo unchanged into Android.

### Stage D — ONNX smoke test

- Add model files only after their licenses and redistribution terms are reviewed.
- Load a tiny test ONNX model first to verify ONNX Runtime initialization and available execution providers on the target phone.
- Then test the InstantHMR graph and the separate MHR body graph independently.
- Record provider, model load time, inference time, memory use, input dimensions, and output tensor shapes.
- Test CPU and Android hardware acceleration where supported; do not assume that a phone NPU is automatically selected.

### Stage E — exact InstantHMR port

Port the upstream preprocessing exactly: crop geometry, resize, channel order, normalization, camera conditioning, tensor names, tensor types, and output decoding. Keep the upstream graph metadata as the source of truth for input size and crop configuration. Start with a single crop / no-fit graph for a simpler smoke test, then compare fit-1 and fit-2 only after basic inference is correct.

### Stage F — 3D character

- Convert the 70-joint camera-space output into the game's coordinate system.
- Calibrate scale, facing direction, and camera-relative depth.
- Drive a rigged mannequin with joint rotations/positions rather than moving isolated points.
- Add a causal pose filter and tune it against fast arm and leg movements.
- Measure end-to-end capture FPS separately from camera preview and ImageAnalysis FPS.

## Important limitations and decisions

- A single RGB camera cannot directly observe a body part that is completely occluded. A model may infer a plausible pose from context, but hidden joints are estimates, not measurements.
- The upstream paper's phone timings are model-graph benchmarks on a Galaxy S23 NPU. They are not end-to-end latency guarantees and do not predict performance on this device.
- The upstream repository states that all weights and `mhr-body.onnx` are under the SAM License. The nano, tiny, small, and medium weights also have non-commercial-only restrictions; the medium-commercial weights remove that additional restriction but remain subject to the SAM License. Review the full license before packaging any weights, especially if the game may later be monetized.
- Do not add large model binaries to Git history. Use a controlled model download/cache strategy after licensing and offline-install behavior are decided.

## Completion criteria for the first 3D milestone

- The model loads on the phone without crashing.
- A person is detected consistently in portrait and landscape.
- The app produces 70-joint 3D outputs and the MHR body decoder produces a mesh.
- The mannequin follows torso, arms, hands, hips, and legs with stable left/right mapping.
- Brief occlusions do not cause violent jumps; long or complete occlusions are clearly treated as uncertain.
- End-to-end latency and sustained FPS are measured on the actual phone.

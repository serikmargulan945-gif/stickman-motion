# InstantHMR Android Porting Audit

Status: research/porting audit only. No InstantHMR weights or inference pipeline are installed in the Android app yet.

## Current verified app state

- Native Android Java app using CameraX front-camera preview and ImageAnalysis.
- ONNX Runtime Android dependency is present.
- Current diagnostic ONNX graph is a tiny Identity smoke test. A PASS only proves that ORT can create a session and execute a simple graph; it does not prove InstantHMR compatibility or acceleration.
- The current camera analyzer converts YUV_420_888 to upright RGB24 using a 2x sampling step, records conversion timing, and closes each ImageProxy. It does not yet run pose inference.
- Added MediaPipe Tasks Vision 1.2.3 and a Gradle model-download task that verifies the Pose Landmarker Lite model SHA-256 before packaging it into generated assets. The model binary is not committed to Git.
- Added `PoseLandmarkerEngine`, which wraps VIDEO-mode inference and copies 33 normalized landmarks, 33 relative-world landmarks, visibility values, and a landmark-derived normalized box. The wrapper is not yet connected to CameraX; no live inference or target-phone performance is claimed.
- AndroidManifest currently requests CAMERA only and does not declare INTERNET.
- The diagnostic APK is built on the isolated `experiment/instanthmr-android` branch. Do not merge to main until the user has reviewed and tested it.

## Verified upstream InstantHMR contract

Source inspected: Naturalpad-studio/InstantHMR, upstream `instanthmr/inference.py`, `pipeline.py`, `detector.py`, `models.py`, `skeleton.py`, `smoothing.py`, and README.

### Full frame pipeline

1. Obtain a camera frame in RGB order, with rotation and mirroring handled consistently.
2. Detect one person and obtain a tight bounding box `[x1,y1,x2,y2]` in full-frame pixel coordinates.
3. Estimate focal length. Upstream fallback is 1.05 times the image diagonal when the graph uses CLIFF focal conditioning.
4. Expand/crop the person to a square crop, with 1.2 crop expansion, using upstream-compatible affine sampling and zero padding.
5. Build CLIFF camera conditioning: `[atan((cx-w/2)/f), atan((cy-h/2)/f), size/f]` when `cliff_focal=true`; otherwise use normalized image coordinates.
6. Execute the selected InstantHMR graph.
7. Read `mhr_params`, `shape_params`, `cam_trans`, and `joints_2d`.
8. Execute the separate `mhr-body.onnx` graph to decode `joints_3d` and `vertices`.
9. Apply a causal pose filter / track association before mapping the pose to the app's rig.

### Tensor contract

The exact contract depends on model metadata and selected graph; inspect ONNX metadata and input/output names at runtime instead of hardcoding a graph variant.

- Base graph input `image`: batch x 3 x 288 x 288 float32, ImageNet-normalized RGB in NCHW layout.
- Base graph input `cliff_cond`: batch x 3 float32.
- Fit graph inputs include `image` as batch x crops x 288 x 288 x 3 uint8, `cliff_cond`, `crop_box` (x, y, width, height), and `cam` (focal, principal point x, principal point y). Read graph metadata for crop count/scales.
- Main graph outputs: `mhr_params` (204 values/person), `shape_params` (45/person), `cam_trans` (3/person), and `joints_2d` (70 x 2/person).
- Body graph inputs: `mhr_params` and `shape_params`.
- Body graph outputs: `joints_3d` (70 x 3/person) and `vertices` (18,439 x 3/person).
- Upstream 3D camera axes: x right, y down, z forward; units are metres.
- Upstream joint order is MHR70. It is not interchangeable with MediaPipe Pose's 33 landmark order.

## Android implementation order

### Gate 0 — device smoke test

User installs the diagnostic APK and confirms camera preview, increasing frame count, orientation changes, and ONNX Identity output. Record device model, Android version, ORT version/providers, frame size, rotation, and FPS.

### Gate 1 — camera frame correctness

Implement a bounded YUV_420_888 to RGB conversion, verify rotation/mirroring with a color/test frame, measure conversion time, and avoid retaining ImageProxy buffers. Add a deterministic image test so model preprocessing can be compared independently of the live camera.

### Gate 2 — person box

- Added a detector-output contract and `PersonBoxTracker`: it clips boxes to the frame, filters low-confidence/invalid detections, associates a single person between frames, smooths box jitter, and holds the last box briefly during a detector miss.
- Added deterministic JVM tests for smoothing, clipping, confidence filtering, and short occlusion/missed-detection hold.
- This is tracking logic only, not a person detector. No detector is connected to the camera yet.
- MediaPipe Pose Landmarker Lite is now integrated as a candidate single-person pose detector / 33-point baseline. Its landmark-derived box can feed the existing tracker after the live camera pipeline is connected.
- Its 33-point relative-world output is not MHR70 and is not an absolute camera-space reconstruction. Do not label it as InstantHMR.
- The Java wrapper is compile-gated in CI and is not yet connected to CameraX. Next, integrate it through a bounded background executor and measure end-to-end latency before mannequin work.

### Gate 3 — model files and metadata

Before downloading or bundling weights:
- confirm the user is legally able to accept the model terms;
- review the current SAM License and the intended use/distribution;
- select a weight variant compatible with intended use;
- obtain the model and `mhr-body.onnx` from the official model repository;
- record hashes, sizes, model metadata, input/output names, and tensor types;
- keep large binaries out of Git history.

### Gate 4 — isolated model inference

First load the model graph and body graph independently with CPU execution. Log model-load time, input/output metadata, inference time, output shapes, and memory. Only then evaluate NNAPI or another Android provider. Provider availability is not proof that a graph actually ran on that provider.

### Gate 5 — exact preprocessing and 3D output

Port crop geometry, normalization, camera conditioning, tensor layout, output decoding, and coordinate transforms exactly. Validate against a fixed reference image and expected output tensors before live camera integration.

### Gate 6 — mannequin

Map MHR70 / MHR parameters to the game's rig. Calibrate scale, facing direction, left/right, camera-relative depth, and root translation. Add temporal filtering and measure end-to-end latency separately from camera FPS.

## License and product-use gate

The upstream repository says code is generally Apache-2.0, but released weights and `mhr-body.onnx` are under the SAM License. The nano/tiny/small/medium weights have additional non-commercial-only restrictions; medium-commercial removes that additional restriction but remains under the SAM License. The SAM License also contains trade-control and military/warfare-use restrictions. Because this project has a fictional battle-game concept and may later be monetized, do not assume that any weight variant is suitable: review the complete current terms and intended-use interpretation before downloading, bundling, distributing, or monetizing with these materials. The license defines a licensee as someone old enough to provide legal consent, so an adult/authorized rights-holder may need to handle acceptance where applicable.

## Known technical limitations

- A single RGB camera cannot directly observe a body part fully occluded by the torso. Model predictions during occlusion are estimates.
- Upstream phone timings are graph-only benchmarks on a Galaxy S23 NPU; they are not end-to-end Android performance guarantees and do not predict this phone's speed.
- The first practical target should be stable torso/limb 3D tracking, not perfect hidden-hand recovery.
- Keep all work on `experiment/instanthmr-android` until the user tests and approves it. Main branch remains untouched.

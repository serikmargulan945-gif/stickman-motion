# InstantHMR Android camera proof of concept

This is an isolated native Android test app. It does not replace or modify the published web game.

## Current scope

- Opens the front camera using CameraX.
- Keeps the camera preview visible in portrait or landscape.
- Counts analyzed camera frames and reports approximate FPS.
- Initialises ONNX Runtime on-device and displays its version and available execution providers.
- Includes ONNX Runtime for Android as the inference runtime dependency.
- Does not request internet permission; camera frames are not uploaded.
- Does **not** run InstantHMR yet. The screen explicitly reports that the model is not connected.

## Build

A GitHub Actions workflow builds a debug APK:

1. Open the repository's Actions tab.
2. Select **Build InstantHMR Android camera test**.
3. Open the latest successful run on branch `experiment/instanthmr-android`.
4. Download artifact `instanthmr-camera-test-debug`.

The workflow is also triggered by changes to this folder on the experiment branch.

## Next engineering stage

InstantHMR is not a single model file that can be called with an unprocessed camera frame. Its current pipeline requires:
- person detection and bounding boxes;
- RGB crop generation and ImageNet normalisation;
- camera conditioning (`cliff_cond`) and focal-length handling;
- the InstantHMR network / kinematic-fit graph;
- the separate `mhr-body.onnx` graph to decode 3D joints and mesh;
- temporal pose filtering for stable video.

The upstream reference implementation is Python/OpenCV + RF-DETR + ONNX Runtime. Porting the detector, preprocessing, model metadata handling and MHR decoder to Android is the next substantial task. The upstream benchmark is for the model graph on a Galaxy S23 NPU; it is not a measured end-to-end result for this app or the target phone.

## Licensing

The upstream code is Apache-2.0 except noted components. Model weights and `mhr-body.onnx` are under the SAM License. The `nano`, `tiny`, `small` and `medium` weights have additional non-commercial-only restrictions; review the current upstream licence before bundling any checkpoint. Do not redistribute weights from this app until the licence and packaging terms have been checked.

## Test checklist

- [ ] APK builds successfully in GitHub Actions.
- [ ] App installs and requests camera permission.
- [ ] Front camera preview appears.
- [ ] FPS counter updates while camera is active.
- [ ] Portrait and landscape layouts both work.
- [ ] ONNX Runtime initialises successfully on the phone and displays its version/providers.
- [ ] Model files are installed locally and inference runs.
- [ ] End-to-end latency, memory, heat and stability are measured.

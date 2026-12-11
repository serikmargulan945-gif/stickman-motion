# InstantHMR Android experiment

This branch is an isolated experiment. The published web prototype on `main` is intentionally unchanged.

## Goal

Evaluate on-device 3D full-body pose recovery as a possible replacement for the current MediaPipe-based tracking path.

## Candidate model

- Project: https://github.com/Naturalpad-studio/InstantHMR
- Model files: https://huggingface.co/momolesang/InstantHMR
- Runtime candidate: ONNX Runtime for Android
- Android runtime docs: https://onnxruntime.ai/docs/install/

InstantHMR predicts MHR parameters and 70 2D keypoints from a person crop. The separate `mhr-body.onnx` graph decodes MHR parameters into 70 3D keypoints and a dense body mesh. The pipeline also needs person detection / crop preparation and the correct camera-conditioning inputs. This is not a drop-in browser JavaScript library.

## Proof-of-concept stages

1. Confirm the exact model graph inputs/outputs and metadata.
2. Build a minimal Android test app that reads camera frames locally.
3. Prepare a single-person crop and run the InstantHMR ONNX graph.
4. Run the MHR body graph and display the 3D joints / mesh.
5. Measure end-to-end latency, memory use, heat, and tracking stability on the target phone.
6. Only after the test succeeds, connect the resulting joints to the game's Three.js character.

## Runtime notes

- Prefer fully on-device inference; camera frames should not be uploaded.
- Start with one person and a reduced detector cadence if necessary.
- Test CPU first, then verify whether the Android NNAPI execution provider actually accelerates the graph on the target device. Do not assume NPU acceleration.
- Record total pipeline time, not just neural-network inference time.
- Test portrait and landscape camera orientation, plus hands moving toward/away from the camera and short occlusions.

## Important limitations

A single RGB camera cannot directly observe a body part fully hidden behind the torso. Temporal tracking and kinematic constraints may bridge short occlusions, but cannot guarantee the true hidden position.

## Licensing

Review the upstream InstantHMR code, model-weight, MHR body-model, and detector licenses before redistribution or commercial use. The upstream project distinguishes the `medium-commercial` weights from other model variants; do not assume every checkpoint has the same usage permissions.

## Status

Planning / integration experiment only. No Android build or on-device performance test has been completed yet.

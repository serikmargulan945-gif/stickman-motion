# MediaPipe Pose Landmarker baseline evaluation

Status: evaluated as a practical on-device baseline; not yet integrated into the Android app.

## Why evaluate it

InstantHMR is still the intended higher-detail 3D reconstruction path, but its released weights use a separate SAM License that needs a careful product-use review. MediaPipe Pose Landmarker Lite offers a lower-risk way to get an actual on-device 3D pose pipeline running while that review remains open.

## Verified model contract

- Official MediaPipe Android sample uses the Lite task bundle and verifies its SHA-256 before use.
- Artifact: `pose_landmarker_lite.task`, 5,777,746 bytes (about 5.8 MB), FP16.
- SHA-256: `59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a`.
- Model card reports Apache-2.0.
- Bundle contains a person pose detector and a pose-landmark model.
- Outputs include 33 screen-space landmarks, 33 3D world landmarks, pose presence, and a foreground segmentation mask.
- World landmarks are relative to a hip-centered origin and should not be treated as absolute camera-space body measurements.
- The model card lists single-person use and notes limitations for multiple people, distant people, and frames where the head is not visible.

## Proposed role in this project

1. Use Pose Landmarker Lite as the first live 3D pose baseline on Android.
2. Use its detected pose landmarks to generate a person box and feed the existing box tracker / crop diagnostics.
3. Drive a basic mannequin from the 33 world landmarks, with confidence-aware filtering.
4. Keep the InstantHMR path separate for later comparison, only after the complete SAM License and intended game use are reviewed.
5. Do not claim 70-joint MHR output or detailed finger articulation from this 33-landmark baseline.

## Integration notes

- Official Android setup uses `com.google.mediapipe:tasks-vision` and a `.task` model asset.
- Use a pinned library version and a pinned model URL + SHA-256; do not use `latest.release` in a reproducible build.
- Run inference on a dedicated executor or MediaPipe live-stream mode; never block the UI thread.
- Preserve one coordinate convention for unmirrored analysis frames and preview display transforms.
- Measure model initialization time, inference latency, sustained FPS, and dropped frames on the target phone before selecting Lite, Full, or Heavy.

## Sources checked

- Google AI Edge Pose Landmarker documentation: https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker
- Official MediaPipe Android sample and model-download script: https://github.com/google-ai-edge/mediapipe-samples/tree/main/examples/pose_landmarker/android
- Model card and artifact hash: https://huggingface.co/litert-community/MediaPipe-PoseLandmarker-Lite

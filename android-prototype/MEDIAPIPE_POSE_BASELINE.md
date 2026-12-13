# MediaPipe Pose Landmarker baseline

Status: Android dependency, verified model download, and Java inference wrapper are now added on the experimental branch. The wrapper is not yet connected to CameraX and has not been run on the target phone.

## Why this baseline

InstantHMR remains a possible higher-detail 3D reconstruction path, but its released weights use a separate SAM License that needs a careful product-use review. MediaPipe Pose Landmarker Lite provides an on-device 33-point pose baseline while that review remains open.

## Verified model contract

- Official MediaPipe Android sample uses the Lite task bundle and verifies its SHA-256 before use.
- Artifact: `pose_landmarker_lite.task`, 5,777,746 bytes (about 5.8 MB), FP16.
- SHA-256: `59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a`.
- Model card reports Apache-2.0.
- Bundle contains a person pose detector and a pose-landmark model.
- Outputs include 33 screen-space landmarks and 33 3D world landmarks.
- World landmarks are relative to a hip-centered origin; they are not absolute camera-space body measurements.
- This is not InstantHMR and does not produce the MHR-70 skeleton or a dense body mesh.

## Added to the Android branch

- Pinned dependency: `com.google.mediapipe:tasks-vision:1.2.3`.
- Gradle task downloads the official Lite model into generated build assets and verifies the SHA-256. The binary is not committed to Git.
- `PoseLandmarkerEngine` initializes the model in VIDEO mode, accepts upright/unmirrored bitmaps, enforces increasing timestamps, and copies the first detected pose into plain Java arrays before releasing the MPImage.
- Output contains 33 normalized x/y/z triples, 33 relative-world x/y/z triples, per-landmark visibility, and normalized bounds derived from visible landmarks.
- The engine must be called from a background executor. It is currently not connected to the camera analyzer; no live inference or phone performance is claimed.

## Next integration steps

1. Verify the dependency, model download/hash task, Java API, and APK build in CI.
2. Connect inference through a bounded background pipeline without blocking CameraX or the UI.
3. Feed landmark-derived person bounds into `PersonBoxTracker`.
4. Add confidence-aware temporal filtering and map the 33-point skeleton to a basic mannequin rig.
5. Measure model initialization, inference latency, sustained FPS, and dropped frames on the actual phone.

## Limitations

- MediaPipe Pose Landmarker is designed for a single-person pose baseline; occluded joints are estimates.
- World landmarks are relative to the hip-centered origin and cannot be treated as calibrated absolute depth.
- The 33-point skeleton does not include detailed finger articulation.
- Preserve unmirrored model input; apply mirroring only in the preview/rendering transform.

## Sources checked

- Google AI Edge Pose Landmarker documentation: https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker
- Java API reference: https://developers.google.com/edge/api/mediapipe/java/com/google/mediapipe/tasks/vision/poselandmarker/PoseLandmarker
- Official MediaPipe Android sample: https://github.com/google-ai-edge/mediapipe-samples/tree/main/examples/pose_landmarker/android
- Model card: https://huggingface.co/litert-community/MediaPipe-PoseLandmarker-Lite

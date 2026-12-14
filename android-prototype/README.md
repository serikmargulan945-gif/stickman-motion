# Stickman Motion — Android camera and pose prototype

This is an isolated native Android prototype. It does not replace or modify the published web game.

## Current implementation

- Opens the front camera with CameraX and keeps the real camera image visible.
- Supports portrait and landscape through the Android display configuration.
- Converts camera YUV frames into upright, downsampled RGB24.
- Runs MediaPipe Pose Landmarker Lite on a dedicated single-thread executor, separate from CameraX frame analysis.
- Limits inference to one pending frame so slow inference does not build an unbounded queue.
- Extracts 33 screen-space and 33 relative world-space landmarks for one person.
- Draws the filtered Pose-33 skeleton over the camera preview.
- Renders a live OpenGL ES 2.0 3D mannequin in a small picture-in-picture panel, driven by hip-relative world landmarks (ear-based head center, neck, torso, limbs, palms, feet and joint volumes).
- Applies a visibility-aware, time-aware EMA filter to reduce landmark jitter and resets after a long tracking gap.
- Displays camera, conversion, FPS, pose and ONNX Runtime diagnostics; the report can be copied from the app.
- Runs an ONNX Runtime identity smoke test only. This is not the InstantHMR network.
- Does not upload camera frames. No internet permission is requested by the app manifest.

## Important limitations

- The Android app now contains a basic procedural 3D mannequin preview driven by Pose-33 world landmarks. It is not yet a production humanoid rig, a skinned character, or full-body surface reconstruction.
- Pose Landmarker Lite is a 33-point single-person tracker, not InstantHMR/MHR. Its world landmarks are hip-relative estimates, not absolute camera-space measurements.
- A single front camera cannot directly observe body parts hidden behind the torso; occluded joints are estimated and may be inaccurate.
- Preview/overlay alignment is based on an upright image and FIT_CENTER geometry. It still needs verification on the target phone in both orientations.
- End-to-end inference FPS, latency, heat and long-session stability have not yet been measured on the target phone.

## Build

GitHub Actions builds a debug APK on branch `experiment/instanthmr-android`:

1. Open the repository's Actions tab.
2. Select **Build Stickman Motion Android prototype**.
3. Open the latest successful run on branch `experiment/instanthmr-android`.
4. Download artifact `instanthmr-camera-test-debug`.

The workflow runs JVM unit tests, builds the debug APK and uploads the artifact.

## Next engineering stage

1. Verify camera-to-overlay alignment on the target phone in portrait and landscape.
2. Validate 3D mannequin proportions, depth direction and joint alignment on the target phone.
3. Replace procedural segments with a properly weighted humanoid rig and add stable limb orientation/retargeting.
4. Only then evaluate InstantHMR/MHR as an optional higher-detail path.

InstantHMR is not a single model file. Its upstream pipeline requires person detection, crop generation, camera conditioning, the model graph and a separate MHR decoder. The model weights and MHR decoder are under the SAM License; review the exact licence and intended-use conditions before bundling any weights. No InstantHMR weights are included in this prototype.

## Phone verification checklist

- [ ] Install the latest successful debug APK and grant camera permission.
- [ ] Confirm the front-camera preview is visible and not frozen.
- [ ] Stand far enough back for the whole body to fit in frame.
- [ ] Confirm the skeleton appears and follows the body.
- [ ] Move arms and legs; check that low-confidence joints disappear instead of jumping.
- [ ] Rotate between portrait and landscape and check overlay alignment.
- [ ] Observe FPS, inference stability, heat and memory during a longer session.

# Stickman Motion — Android platform preview

The launcher now opens the Stickman Motion web platform inside an Android WebView using `WebViewAssetLoader` and packaged app assets. The earlier native CameraX/3D mannequin diagnostic screen remains in the project as a separate, non-launcher activity.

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

GitHub Actions packages the web platform (`index.html`, creator pages and `platform/` modules) into Android assets and builds a debug APK on branch `experiment/instanthmr-android`:

1. Open the repository's Actions tab.
2. Select **Build Stickman Motion Android prototype**.
3. Open the latest successful run on branch `experiment/instanthmr-android`.
4. Download artifact `stickman-motion-platform-debug`.

The workflow runs browser-module syntax checks, platform unit tests, native JVM tests, builds the debug APK and uploads the artifact.

## Current limitations

- The packaged WebView version needs a first-launch internet connection for Three.js and MediaPipe CDN assets; a fully offline asset bundle is not complete.
- The WebView camera permission flow and app-to-browser camera behavior still need verification on the target phone.
- The native CameraX diagnostic activity is preserved but is not the launcher screen.
- The web platform's seated motion controller is driven by shoulder movement; camera positioning, tracking quality and response latency require real-device tuning.
- Online multiplayer, accounts, cloud publishing and full user-generated game sharing are not complete.

InstantHMR is not a single model file. Its upstream pipeline requires person detection, crop generation, camera conditioning, the model graph and a separate MHR decoder. The model weights and MHR decoder are under the SAM License; review the exact licence and intended-use conditions before bundling any weights. No InstantHMR weights are included in this prototype.

## Phone verification checklist

- [ ] Install the latest successful debug APK and grant camera permission.
- [ ] Confirm the front-camera preview is visible and not frozen.
- [ ] Stand far enough back for the whole body to fit in frame.
- [ ] Confirm the skeleton appears and follows the body.
- [ ] Move arms and legs; check that low-confidence joints disappear instead of jumping.
- [ ] Rotate between portrait and landscape and check overlay alignment.
- [ ] Observe FPS, inference stability, heat and memory during a longer session.

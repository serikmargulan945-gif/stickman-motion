package dev.stickman.instanthmr;

import android.content.Context;
import android.graphics.Bitmap;

import com.google.mediapipe.framework.image.BitmapImageBuilder;
import com.google.mediapipe.framework.image.MPImage;
import com.google.mediapipe.tasks.core.BaseOptions;
import com.google.mediapipe.tasks.components.containers.Landmark;
import com.google.mediapipe.tasks.components.containers.NormalizedLandmark;
import com.google.mediapipe.tasks.vision.core.RunningMode;
import com.google.mediapipe.tasks.vision.poselandmarker.PoseLandmarker;
import com.google.mediapipe.tasks.vision.poselandmarker.PoseLandmarkerResult;

import java.util.List;

/**
 * On-device single-person pose baseline backed by Google's Pose Landmarker Lite.
 *
 * This is 33 landmarks, not InstantHMR/MHR-70. World landmarks are relative
 * pose coordinates, not absolute camera-space body measurements.
 *
 * Call detectVideoFrame() only from a dedicated background thread. Input
 * bitmaps must be upright and unmirrored; mirror only the preview/renderer.
 */
public final class PoseLandmarkerEngine implements AutoCloseable {
    public static final int LANDMARK_COUNT = 33;
    private final PoseLandmarker landmarker;
    private long lastTimestampMs = -1L;

    public PoseLandmarkerEngine(Context context) {
        BaseOptions baseOptions = BaseOptions.builder()
                .setModelAssetPath("pose_landmarker_lite.task")
                .build();

        PoseLandmarker.PoseLandmarkerOptions options =
                PoseLandmarker.PoseLandmarkerOptions.builder()
                        .setBaseOptions(baseOptions)
                        .setRunningMode(RunningMode.VIDEO)
                        .setNumPoses(1)
                        .setMinPoseDetectionConfidence(0.5f)
                        .setMinPosePresenceConfidence(0.5f)
                        .setMinTrackingConfidence(0.5f)
                        .setOutputSegmentationMasks(false)
                        .build();

        landmarker = PoseLandmarker.createFromOptions(context, options);
    }

    public synchronized PoseFrame detectVideoFrame(Bitmap bitmap, long timestampMs) {
        if (bitmap == null || bitmap.isRecycled()) {
            throw new IllegalArgumentException("Input bitmap is null or recycled");
        }
        if (timestampMs < 0L) {
            throw new IllegalArgumentException("Timestamp must be non-negative");
        }
        long safeTimestamp = Math.max(timestampMs, lastTimestampMs + 1L);
        MPImage image = new BitmapImageBuilder(bitmap).build();
        try {
            PoseLandmarkerResult result = landmarker.detectForVideo(image, safeTimestamp);
            lastTimestampMs = safeTimestamp;
            return copyFirstPose(result);
        } finally {
            image.close();
        }
    }

    private static PoseFrame copyFirstPose(PoseLandmarkerResult result) {
        List<List<NormalizedLandmark>> screenPoses = result.landmarks();
        List<List<Landmark>> worldPoses = result.worldLandmarks();
        if (screenPoses.isEmpty() || worldPoses.isEmpty()) return null;

        List<NormalizedLandmark> screen = screenPoses.get(0);
        List<Landmark> world = worldPoses.get(0);
        if (screen.size() != LANDMARK_COUNT || world.size() != LANDMARK_COUNT) {
            return null;
        }

        float[] normalizedXyz = new float[LANDMARK_COUNT * 3];
        float[] worldXyz = new float[LANDMARK_COUNT * 3];
        float[] visibility = new float[LANDMARK_COUNT];
        float left = Float.POSITIVE_INFINITY;
        float top = Float.POSITIVE_INFINITY;
        float right = Float.NEGATIVE_INFINITY;
        float bottom = Float.NEGATIVE_INFINITY;
        int visibleCount = 0;

        for (int i = 0; i < LANDMARK_COUNT; i++) {
            NormalizedLandmark s = screen.get(i);
            Landmark w = world.get(i);
            int offset = i * 3;
            normalizedXyz[offset] = s.x();
            normalizedXyz[offset + 1] = s.y();
            normalizedXyz[offset + 2] = s.z();
            worldXyz[offset] = w.x();
            worldXyz[offset + 1] = w.y();
            worldXyz[offset + 2] = w.z();

            float confidence = s.visibility().orElse(1.0f);
            visibility[i] = confidence;
            if (confidence >= 0.25f
                    && Float.isFinite(s.x()) && Float.isFinite(s.y())) {
                left = Math.min(left, s.x());
                top = Math.min(top, s.y());
                right = Math.max(right, s.x());
                bottom = Math.max(bottom, s.y());
                visibleCount++;
            }
        }

        if (visibleCount == 0) return null;
        return new PoseFrame(normalizedXyz, worldXyz, visibility,
                left, top, right, bottom, result.timestampMs());
    }

    @Override
    public void close() {
        landmarker.close();
    }

    public static final class PoseFrame {
        /** 33 x/y/z triples in normalized image coordinates. */
        public final float[] normalizedXyz;
        /** 33 x/y/z triples in MediaPipe relative world coordinates (metres). */
        public final float[] worldXyz;
        public final float[] visibility;
        /** Normalized image-space bounds based on visible landmarks. */
        public final float left, top, right, bottom;
        public final long timestampMs;

        private PoseFrame(float[] normalizedXyz, float[] worldXyz,
                          float[] visibility, float left, float top,
                          float right, float bottom, long timestampMs) {
            this.normalizedXyz = normalizedXyz;
            this.worldXyz = worldXyz;
            this.visibility = visibility;
            this.left = left;
            this.top = top;
            this.right = right;
            this.bottom = bottom;
            this.timestampMs = timestampMs;
        }
    }
}

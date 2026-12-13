package dev.stickman.instanthmr;

import java.util.List;

/**
 * Stabilizes single-person detector boxes across camera frames.
 *
 * This class does not detect people. It accepts detector results in upright,
 * unmirrored frame-pixel coordinates and selects/smooths one consistent track.
 */
public final class PersonBoxTracker {
    public static final float DEFAULT_MIN_CONFIDENCE = 0.35f;
    public static final long DEFAULT_MAX_MISSED_MS = 450L;
    private static final float SMOOTHING_ALPHA = 0.58f;

    private final float minConfidence;
    private final long maxMissedMs;
    private Box current;
    private float currentConfidence;
    private long lastDetectionMs = -1L;

    public PersonBoxTracker() {
        this(DEFAULT_MIN_CONFIDENCE, DEFAULT_MAX_MISSED_MS);
    }

    public PersonBoxTracker(float minConfidence, long maxMissedMs) {
        if (!Float.isFinite(minConfidence) || minConfidence < 0f || minConfidence > 1f) {
            throw new IllegalArgumentException("Minimum confidence must be in [0,1]");
        }
        if (maxMissedMs < 0L) {
            throw new IllegalArgumentException("Maximum missed time cannot be negative");
        }
        this.minConfidence = minConfidence;
        this.maxMissedMs = maxMissedMs;
    }

    /**
     * @param detections detector boxes in upright, unmirrored frame coordinates
     * @param frameWidth frame width in pixels
     * @param frameHeight frame height in pixels
     * @param timestampMs monotonic timestamp in milliseconds
     * @return current track, including a short stale hold; null after timeout
     */
    public synchronized TrackResult update(
            List<Detection> detections,
            int frameWidth,
            int frameHeight,
            long timestampMs
    ) {
        if (frameWidth <= 0 || frameHeight <= 0) {
            throw new IllegalArgumentException("Frame dimensions must be positive");
        }
        if (timestampMs < 0L) {
            throw new IllegalArgumentException("Timestamp cannot be negative");
        }

        Box selected = null;
        float selectedConfidence = 0f;
        float selectedScore = -Float.MAX_VALUE;

        if (detections != null) {
            for (Detection detection : detections) {
                if (detection == null || !Float.isFinite(detection.confidence)
                        || detection.confidence < minConfidence) {
                    continue;
                }
                Box candidate = clip(detection, frameWidth, frameHeight);
                if (candidate == null) continue;

                float association = current == null ? 0f : intersectionOverUnion(current, candidate);
                float score = current == null
                        ? detection.confidence
                        : 0.68f * detection.confidence + 0.32f * association;
                if (score > selectedScore) {
                    selectedScore = score;
                    selected = candidate;
                    selectedConfidence = clamp01(detection.confidence);
                }
            }
        }

        if (selected != null) {
            if (current == null || lastDetectionMs < 0L
                    || timestampMs - lastDetectionMs > maxMissedMs) {
                current = selected;
            } else {
                current = blend(current, selected, SMOOTHING_ALPHA);
            }
            currentConfidence = selectedConfidence;
            lastDetectionMs = timestampMs;
            return result(true, timestampMs);
        }

        if (current == null || lastDetectionMs < 0L
                || timestampMs - lastDetectionMs > maxMissedMs) {
            reset();
            return null;
        }
        return result(false, timestampMs);
    }

    public synchronized void reset() {
        current = null;
        currentConfidence = 0f;
        lastDetectionMs = -1L;
    }

    private TrackResult result(boolean fresh, long nowMs) {
        return new TrackResult(current.left, current.top, current.right, current.bottom,
                currentConfidence, fresh, Math.max(0L, nowMs - lastDetectionMs));
    }

    private static Box clip(Detection d, int width, int height) {
        if (!Float.isFinite(d.left) || !Float.isFinite(d.top)
                || !Float.isFinite(d.right) || !Float.isFinite(d.bottom)
                || d.right <= d.left || d.bottom <= d.top) {
            return null;
        }
        float left = Math.max(0f, Math.min(width, d.left));
        float top = Math.max(0f, Math.min(height, d.top));
        float right = Math.max(0f, Math.min(width, d.right));
        float bottom = Math.max(0f, Math.min(height, d.bottom));
        return right > left && bottom > top ? new Box(left, top, right, bottom) : null;
    }

    private static Box blend(Box oldBox, Box newBox, float alpha) {
        return new Box(
                mix(oldBox.left, newBox.left, alpha),
                mix(oldBox.top, newBox.top, alpha),
                mix(oldBox.right, newBox.right, alpha),
                mix(oldBox.bottom, newBox.bottom, alpha));
    }

    private static float intersectionOverUnion(Box a, Box b) {
        float left = Math.max(a.left, b.left);
        float top = Math.max(a.top, b.top);
        float right = Math.min(a.right, b.right);
        float bottom = Math.min(a.bottom, b.bottom);
        float intersection = Math.max(0f, right - left) * Math.max(0f, bottom - top);
        float areaA = (a.right - a.left) * (a.bottom - a.top);
        float areaB = (b.right - b.left) * (b.bottom - b.top);
        float union = areaA + areaB - intersection;
        return union > 0f ? intersection / union : 0f;
    }

    private static float mix(float a, float b, float alpha) {
        return a + (b - a) * alpha;
    }

    private static float clamp01(float value) {
        return Math.max(0f, Math.min(1f, value));
    }

    private static final class Box {
        final float left, top, right, bottom;
        Box(float left, float top, float right, float bottom) {
            this.left = left;
            this.top = top;
            this.right = right;
            this.bottom = bottom;
        }
    }

    public static final class Detection {
        public final float left, top, right, bottom, confidence;
        public Detection(float left, float top, float right, float bottom, float confidence) {
            this.left = left;
            this.top = top;
            this.right = right;
            this.bottom = bottom;
            this.confidence = confidence;
        }
    }

    public static final class TrackResult {
        public final float left, top, right, bottom, confidence;
        public final boolean fresh;
        public final long ageMs;

        private TrackResult(float left, float top, float right, float bottom,
                            float confidence, boolean fresh, long ageMs) {
            this.left = left;
            this.top = top;
            this.right = right;
            this.bottom = bottom;
            this.confidence = confidence;
            this.fresh = fresh;
            this.ageMs = ageMs;
        }

        public float width() { return right - left; }
        public float height() { return bottom - top; }
        public float centerX() { return (left + right) * 0.5f; }
        public float centerY() { return (top + bottom) * 0.5f; }
    }
}

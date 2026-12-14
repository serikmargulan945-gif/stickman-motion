package dev.stickman.instanthmr;

/**
 * Lightweight temporal filter for MediaPipe's 33 screen/world landmarks.
 * Visibility-gated EMA with a time-aware coefficient and stale-track reset.
 * Instances are owned by the pose-inference thread.
 */
public final class PoseLandmarkSmoother {
    private static final int LANDMARKS = 33;
    private static final float MIN_VISIBILITY = 0.25f;
    private static final long RESET_GAP_MS = 500L;
    private static final float TIME_CONSTANT_MS = 85f;

    private final float[] screen = new float[LANDMARKS * 3];
    private final float[] world = new float[LANDMARKS * 3];
    private final float[] visibility = new float[LANDMARKS];
    private final boolean[] initialized = new boolean[LANDMARKS];
    private long lastTimestampMs = -1L;

    public void update(float[] screenInput, float[] worldInput,
                       float[] visibilityInput, long timestampMs) {
        if (screenInput == null || screenInput.length != LANDMARKS * 3
                || worldInput == null || worldInput.length != LANDMARKS * 3
                || visibilityInput == null || visibilityInput.length != LANDMARKS) {
            throw new IllegalArgumentException("Expected 33 screen/world landmarks and visibility values");
        }
        if (timestampMs < 0L) throw new IllegalArgumentException("Timestamp must be non-negative");

        if (lastTimestampMs >= 0L && timestampMs - lastTimestampMs > RESET_GAP_MS) {
            reset();
        }
        long elapsed = lastTimestampMs < 0L ? 33L : Math.max(1L, timestampMs - lastTimestampMs);
        float alpha = (float) (1.0 - Math.exp(-elapsed / TIME_CONSTANT_MS));

        for (int i = 0; i < LANDMARKS; i++) {
            int offset = i * 3;
            float v = finiteClamp(visibilityInput[i]);
            visibility[i] = v >= MIN_VISIBILITY ? v : 0f;
            boolean valid = v >= MIN_VISIBILITY
                    && finite(screenInput[offset]) && finite(screenInput[offset + 1])
                    && finite(screenInput[offset + 2])
                    && finite(worldInput[offset]) && finite(worldInput[offset + 1])
                    && finite(worldInput[offset + 2]);
            if (!valid) {
                initialized[i] = false;
                continue;
            }
            if (!initialized[i]) {
                for (int axis = 0; axis < 3; axis++) {
                    screen[offset + axis] = screenInput[offset + axis];
                    world[offset + axis] = worldInput[offset + axis];
                }
                initialized[i] = true;
            } else {
                // Keep slow motion stable, but let fast genuine movement catch up sooner.
                float movement = 0f;
                for (int axis = 0; axis < 3; axis++) {
                    movement = Math.max(movement,
                            Math.abs(worldInput[offset + axis] - world[offset + axis]));
                    movement = Math.max(movement,
                            Math.abs(screenInput[offset + axis] - screen[offset + axis]));
                }
                float adaptiveAlpha = Math.min(0.92f, alpha + Math.min(0.32f, movement * 0.28f));
                for (int axis = 0; axis < 3; axis++) {
                    screen[offset + axis] += adaptiveAlpha * (screenInput[offset + axis] - screen[offset + axis]);
                    world[offset + axis] += adaptiveAlpha * (worldInput[offset + axis] - world[offset + axis]);
                }
            }
        }
        lastTimestampMs = timestampMs;
    }

    public float[] screen() { return screen.clone(); }
    public float[] world() { return world.clone(); }
    public float[] visibility() { return visibility.clone(); }

    public void reset() {
        java.util.Arrays.fill(initialized, false);
        java.util.Arrays.fill(visibility, 0f);
        lastTimestampMs = -1L;
    }

    private static float finiteClamp(float value) {
        if (!finite(value)) return 0f;
        return Math.max(0f, Math.min(1f, value));
    }

    private static boolean finite(float value) {
        return !Float.isNaN(value) && !Float.isInfinite(value);
    }
}

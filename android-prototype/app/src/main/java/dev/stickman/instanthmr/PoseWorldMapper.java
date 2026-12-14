package dev.stickman.instanthmr;

/** Converts hip-relative MediaPipe world landmarks into a centered mannequin coordinate frame. */
public final class PoseWorldMapper {
    private static final int LANDMARK_COUNT = 33;
    private static final int LEFT_HIP = 23;
    private static final int RIGHT_HIP = 24;

    private PoseWorldMapper() { }

    public static void centerAndScale(float[] worldXyz, float[] output,
                                      float scale) {
        if (worldXyz == null || worldXyz.length != LANDMARK_COUNT * 3
                || output == null || output.length != LANDMARK_COUNT * 3) {
            throw new IllegalArgumentException("Expected exactly 33 xyz landmarks");
        }
        if (!Float.isFinite(scale) || scale <= 0f) {
            throw new IllegalArgumentException("Scale must be finite and positive");
        }

        int left = LEFT_HIP * 3;
        int right = RIGHT_HIP * 3;
        for (int axis = 0; axis < 3; axis++) {
            if (!Float.isFinite(worldXyz[left + axis])
                    || !Float.isFinite(worldXyz[right + axis])) {
                java.util.Arrays.fill(output, Float.NaN);
                return;
            }
        }
        float hipX = (worldXyz[left] + worldXyz[right]) * 0.5f;
        float hipY = (worldXyz[left + 1] + worldXyz[right + 1]) * 0.5f;
        float hipZ = (worldXyz[left + 2] + worldXyz[right + 2]) * 0.5f;

        for (int i = 0; i < LANDMARK_COUNT; i++) {
            int offset = i * 3;
            float x = worldXyz[offset], y = worldXyz[offset + 1], z = worldXyz[offset + 2];
            if (Float.isFinite(x) && Float.isFinite(y) && Float.isFinite(z)) {
                output[offset] = (x - hipX) * scale;
                // MediaPipe world Y is opposite to the mannequin's OpenGL up axis.
                // Flip it so the head is above the hips and the feet point down.
                output[offset + 1] = (hipY - y) * scale;
                output[offset + 2] = (z - hipZ) * scale;
            } else {
                output[offset] = Float.NaN;
                output[offset + 1] = Float.NaN;
                output[offset + 2] = Float.NaN;
            }
        }
    }
}

package dev.stickman.instanthmr;

/** Anatomical display proportions for the procedural pose-driven mannequin. */
public final class MannequinProportions {
    private MannequinProportions() { }

    /** Radius of a limb segment, in the mannequin's normalized world units. */
    public static float boneRadius(int a, int b) {
        if (pair(a, b, 11, 13) || pair(a, b, 12, 14)) return 0.060f;
        if (pair(a, b, 13, 15) || pair(a, b, 14, 16)) return 0.048f;
        if (pair(a, b, 23, 25) || pair(a, b, 24, 26)) return 0.092f;
        if (pair(a, b, 25, 27) || pair(a, b, 26, 28)) return 0.068f;
        if (pair(a, b, 11, 23) || pair(a, b, 12, 24)) return 0.066f;
        if (pair(a, b, 23, 24)) return 0.075f;
        return 0.052f;
    }

    /** Half-width of the torso derived from the visible shoulder span. */
    public static float torsoHalfWidth(float shoulderSpan) {
        return clamp(shoulderSpan * 0.48f, 0.19f, 0.29f);
    }

    /** Half-width of the pelvis derived from the visible hip span. */
    public static float pelvisHalfWidth(float hipSpan) {
        return clamp(hipSpan * 0.58f, 0.13f, 0.22f);
    }

    /**
     * Ratio used to reshape only the lower torso rings around the measured pelvis.
     * The bounds prevent noisy hip landmarks from producing a pinched or oversized body.
     */
    public static float pelvisScaleForTorso(float torsoHalfWidth, float pelvisHalfWidth) {
        if (!Float.isFinite(torsoHalfWidth) || torsoHalfWidth <= 0f
                || !Float.isFinite(pelvisHalfWidth) || pelvisHalfWidth <= 0f) {
            return 1f;
        }
        return clamp(pelvisHalfWidth / (torsoHalfWidth * 0.84f), 0.65f, 1.35f);
    }

    private static float clamp(float value, float min, float max) {
        if (!Float.isFinite(value)) return min;
        return Math.max(min, Math.min(max, value));
    }

    /** Radius of a joint cap; larger values reinforce shoulders, hips and knees. */
    public static float jointRadius(int landmark) {
        switch (landmark) {
            case 11: case 12: return 0.086f;
            case 13: case 14: return 0.066f;
            case 15: case 16: return 0.052f;
            case 23: case 24: return 0.098f;
            case 25: case 26: return 0.078f;
            case 27: case 28: return 0.061f;
            case 29: case 30: return 0.052f;
            case 31: case 32: return 0.046f;
            default: return 0.055f;
        }
    }

    private static boolean pair(int a, int b, int first, int second) {
        return (a == first && b == second) || (a == second && b == first);
    }
}

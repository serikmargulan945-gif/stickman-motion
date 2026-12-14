package dev.stickman.instanthmr;

import org.junit.Test;
import static org.junit.Assert.*;

public class PoseLandmarkSmootherTest {
    private static float[] filled(int length, float value) {
        float[] result = new float[length];
        java.util.Arrays.fill(result, value);
        return result;
    }

    @Test public void firstFramePassesThroughExactly() {
        PoseLandmarkSmoother smoother = new PoseLandmarkSmoother();
        float[] screen = filled(99, 0.4f);
        float[] world = filled(99, -0.2f);
        smoother.update(screen, world, filled(33, 0.9f), 1000L);
        assertEquals(0.4f, smoother.screen()[0], 0.00001f);
        assertEquals(-0.2f, smoother.world()[98], 0.00001f);
    }

    @Test public void subsequentFrameIsSmoothedInsteadOfJumping() {
        PoseLandmarkSmoother smoother = new PoseLandmarkSmoother();
        smoother.update(filled(99, 0f), filled(99, 0f), filled(33, 1f), 1000L);
        smoother.update(filled(99, 1f), filled(99, 1f), filled(33, 1f), 1033L);
        float value = smoother.screen()[0];
        assertTrue("EMA should reduce a sudden one-frame jump", value > 0f && value < 1f);
    }

    @Test public void fastLandmarkMotionUsesMoreResponsiveSmoothing() {
        PoseLandmarkSmoother smoother = new PoseLandmarkSmoother();
        smoother.update(filled(99, 0f), filled(99, 0f), filled(33, 1f), 1000L);
        smoother.update(filled(99, 0.8f), filled(99, 0.8f), filled(33, 1f), 1033L);
        float value = smoother.world()[0];
        assertTrue("Fast movement should be followed without waiting for the full EMA", value > 0.25f);
        assertTrue(value < 0.8f);
    }

    @Test public void lowVisibilityLandmarkIsNotPublishedAsValid() {
        PoseLandmarkSmoother smoother = new PoseLandmarkSmoother();
        smoother.update(filled(99, 0.2f), filled(99, 0.3f), filled(33, 0.1f), 1000L);
        assertEquals(0f, smoother.visibility()[0], 0.00001f);
    }

    @Test public void longGapResetsFilterBeforeNewPose() {
        PoseLandmarkSmoother smoother = new PoseLandmarkSmoother();
        smoother.update(filled(99, 0f), filled(99, 0f), filled(33, 1f), 1000L);
        smoother.update(filled(99, 1f), filled(99, 1f), filled(33, 1f), 1700L);
        assertEquals(1f, smoother.screen()[0], 0.00001f);
    }

    @Test(expected = IllegalArgumentException.class)
    public void rejectsIncorrectLandmarkShape() {
        new PoseLandmarkSmoother().update(new float[3], new float[99], new float[33], 1L);
    }
}

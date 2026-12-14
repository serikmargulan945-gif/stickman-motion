package dev.stickman.instanthmr;

import org.junit.Test;
import static org.junit.Assert.*;

public class PoseWorldMapperTest {
    @Test public void centersBothHipsAtOrigin() {
        float[] world = new float[99];
        world[23 * 3] = -0.1f;
        world[24 * 3] = 0.1f;
        world[23 * 3 + 1] = 0.02f;
        world[24 * 3 + 1] = -0.02f;
        world[23 * 3 + 2] = 0.03f;
        world[24 * 3 + 2] = -0.03f;
        float[] output = new float[99];
        PoseWorldMapper.centerAndScale(world, output, 2f);
        for (int axis = 0; axis < 3; axis++) {
            assertEquals(0f, output[23 * 3 + axis] + output[24 * 3 + axis], 0.00001f);
        }
    }

    @Test public void appliesScaleAroundHipCenter() {
        float[] world = new float[99];
        world[23 * 3] = -0.1f;
        world[24 * 3] = 0.1f;
        world[0] = 0.2f;
        world[1] = 1.0f;
        float[] output = new float[99];
        PoseWorldMapper.centerAndScale(world, output, 2f);
        assertEquals(0.4f, output[0], 0.00001f);
        assertEquals(-2.0f, output[1], 0.00001f);
    }

    @Test public void nonFiniteLandmarkDoesNotPoisonOtherPoints() {
        float[] world = new float[99];
        world[23 * 3] = -0.1f;
        world[24 * 3] = 0.1f;
        world[12] = Float.NaN;
        float[] output = new float[99];
        PoseWorldMapper.centerAndScale(world, output, 1f);
        assertTrue(Float.isNaN(output[12]));
        assertTrue(Float.isFinite(output[0]));
    }

    @Test(expected = IllegalArgumentException.class)
    public void rejectsWrongArrayLength() {
        PoseWorldMapper.centerAndScale(new float[3], new float[99], 1f);
    }

    @Test(expected = IllegalArgumentException.class)
    public void rejectsInvalidScale() {
        PoseWorldMapper.centerAndScale(new float[99], new float[99], 0f);
    }
}

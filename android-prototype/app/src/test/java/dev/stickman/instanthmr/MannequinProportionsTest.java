package dev.stickman.instanthmr;

import org.junit.Test;
import static org.junit.Assert.*;

public class MannequinProportionsTest {
    @Test public void upperArmsAreThickerThanForearms() {
        assertTrue(MannequinProportions.boneRadius(11, 13)
                > MannequinProportions.boneRadius(13, 15));
    }

    @Test public void thighsAreThickerThanLowerLegs() {
        assertTrue(MannequinProportions.boneRadius(23, 25)
                > MannequinProportions.boneRadius(25, 27));
    }

    @Test public void shouldersAndHipsHaveLargerJointCapsThanWrists() {
        assertTrue(MannequinProportions.jointRadius(11)
                > MannequinProportions.jointRadius(15));
        assertTrue(MannequinProportions.jointRadius(23)
                > MannequinProportions.jointRadius(15));
    }

    @Test public void mirroredSidesUseMatchingProportions() {
        assertEquals(MannequinProportions.boneRadius(11, 13),
                MannequinProportions.boneRadius(12, 14), 0f);
        assertEquals(MannequinProportions.jointRadius(25),
                MannequinProportions.jointRadius(26), 0f);
    }
    @Test public void torsoWidthScalesWithShoulderSpanAndStaysBounded() {
        assertTrue(MannequinProportions.torsoHalfWidth(0.60f)
                > MannequinProportions.torsoHalfWidth(0.40f));
        assertEquals(0.19f, MannequinProportions.torsoHalfWidth(0.05f), 0.0001f);
        assertEquals(0.29f, MannequinProportions.torsoHalfWidth(1.0f), 0.0001f);
    }

    @Test public void pelvisScaleChangesLowerTorsoWithoutExtremeDistortion() {
        float narrow = MannequinProportions.pelvisScaleForTorso(0.25f, 0.14f);
        float wide = MannequinProportions.pelvisScaleForTorso(0.25f, 0.21f);
        assertTrue(wide > narrow);
        assertEquals(0.65f,
                MannequinProportions.pelvisScaleForTorso(0.29f, 0.01f), 0.0001f);
        assertEquals(1.35f,
                MannequinProportions.pelvisScaleForTorso(0.19f, 0.50f), 0.0001f);
        assertEquals(1f,
                MannequinProportions.pelvisScaleForTorso(Float.NaN, 0.18f), 0f);
    }

    @Test public void pelvisWidthScalesWithHipSpanAndStaysBounded() {
        assertTrue(MannequinProportions.pelvisHalfWidth(0.40f)
                > MannequinProportions.pelvisHalfWidth(0.25f));
        assertEquals(0.13f, MannequinProportions.pelvisHalfWidth(0.05f), 0.0001f);
        assertEquals(0.22f, MannequinProportions.pelvisHalfWidth(1.0f), 0.0001f);
    }

}

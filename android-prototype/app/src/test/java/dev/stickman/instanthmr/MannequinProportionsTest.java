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
}

package dev.stickman.instanthmr;

import org.junit.Test;
import java.util.Arrays;
import static org.junit.Assert.*;

public class PersonBoxTrackerTest {
    @Test
    public void smoothsSmallFrameToFrameBoxJitter() {
        PersonBoxTracker tracker = new PersonBoxTracker();
        PersonBoxTracker.TrackResult first = tracker.update(
                Arrays.asList(new PersonBoxTracker.Detection(10, 10, 30, 50, 0.9f)),
                100, 100, 1000);
        PersonBoxTracker.TrackResult second = tracker.update(
                Arrays.asList(new PersonBoxTracker.Detection(20, 10, 40, 50, 0.9f)),
                100, 100, 1033);

        assertNotNull(first);
        assertNotNull(second);
        assertTrue(second.fresh);
        assertEquals(15.8f, second.left, 0.001f);
        assertEquals(35.8f, second.right, 0.001f);
    }

    @Test
    public void clipsDetectionToImageBounds() {
        PersonBoxTracker tracker = new PersonBoxTracker();
        PersonBoxTracker.TrackResult result = tracker.update(
                Arrays.asList(new PersonBoxTracker.Detection(-10, -5, 20, 25, 0.8f)),
                100, 80, 1000);

        assertNotNull(result);
        assertEquals(0f, result.left, 0f);
        assertEquals(0f, result.top, 0f);
        assertEquals(20f, result.right, 0f);
        assertEquals(25f, result.bottom, 0f);
    }

    @Test
    public void brieflyHoldsLastBoxWhenDetectorMisses() {
        PersonBoxTracker tracker = new PersonBoxTracker();
        tracker.update(Arrays.asList(
                new PersonBoxTracker.Detection(10, 10, 30, 50, 0.9f)), 100, 100, 1000);

        PersonBoxTracker.TrackResult held = tracker.update(null, 100, 100, 1200);
        assertNotNull(held);
        assertFalse(held.fresh);
        assertEquals(200L, held.ageMs);

        assertNull(tracker.update(null, 100, 100, 1451));
    }

    @Test
    public void rejectsLowConfidenceAndInvalidBoxes() {
        PersonBoxTracker tracker = new PersonBoxTracker();
        PersonBoxTracker.TrackResult result = tracker.update(Arrays.asList(
                new PersonBoxTracker.Detection(1, 1, 20, 20, 0.2f),
                new PersonBoxTracker.Detection(10, 10, 5, 30, 0.99f)),
                100, 100, 1000);
        assertNull(result);
    }
}

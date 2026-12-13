package dev.stickman.instanthmr;

import org.junit.Test;

import static org.junit.Assert.*;

public class PersonCropPreprocessorTest {
    @Test
    public void cropKeepsCenteredRgbPixelsAndSquareGeometry() {
        byte[] frame = new byte[4 * 4 * 3];
        for (int y = 0; y < 4; y++) {
            for (int x = 0; x < 4; x++) {
                int p = (y * 4 + x) * 3;
                frame[p] = (byte) (x * 10);
                frame[p + 1] = (byte) (y * 20);
                frame[p + 2] = 77;
            }
        }

        PersonCropPreprocessor.CropResult crop =
                PersonCropPreprocessor.crop(frame, 4, 4, 1, 1, 3, 3, 2, 1.0f);

        assertEquals(2, crop.width);
        assertEquals(2, crop.height);
        assertEquals(1.0f, crop.cropLeft, 0.0001f);
        assertEquals(1.0f, crop.cropTop, 0.0001f);
        assertEquals(2.0f, crop.cropSide, 0.0001f);
        assertArrayEquals(new byte[] {
                10, 20, 77, 20, 20, 77,
                10, 40, 77, 20, 40, 77
        }, crop.rgb);
    }

    @Test
    public void cropPadsAreasOutsideFrameWithBlack() {
        byte[] frame = new byte[] {
                10, 20, 30, 40, 50, 60,
                70, 80, 90, 100, 110, 120,
                (byte) 130, (byte) 140, (byte) 150, (byte) 160, (byte) 170, (byte) 180
        };

        PersonCropPreprocessor.CropResult crop =
                PersonCropPreprocessor.crop(frame, 2, 2, -1, -1, 1, 1, 2, 1.0f);

        assertArrayEquals(new byte[] {
                0, 0, 0, 0, 0, 0,
                0, 0, 0, 10, 20, 30
        }, crop.rgb);
    }

    @Test
    public void imageNetTensorUsesPlanarRgbOrderAndExpectedNormalization() {
        byte[] pixel = new byte[] {(byte) 255, 0, 0};
        PersonCropPreprocessor.CropResult crop =
                PersonCropPreprocessor.crop(pixel, 1, 1, 0, 0, 1, 1, 1, 1.0f);

        float[] tensor = PersonCropPreprocessor.toImageNetNchw(crop);

        assertEquals(3, tensor.length);
        assertEquals((1.0f - 0.485f) / 0.229f, tensor[0], 0.0001f);
        assertEquals((0.0f - 0.456f) / 0.224f, tensor[1], 0.0001f);
        assertEquals((0.0f - 0.406f) / 0.225f, tensor[2], 0.0001f);
    }

    @Test
    public void rejectsInvalidPersonBox() {
        byte[] frame = new byte[3 * 3 * 3];
        assertThrows(IllegalArgumentException.class, () ->
                PersonCropPreprocessor.crop(frame, 3, 3, 2, 1, 1, 2, 2, 1.0f));
    }

    @Test
    public void rejectsShortRgbBuffer() {
        assertThrows(IllegalArgumentException.class, () ->
                PersonCropPreprocessor.crop(new byte[8], 2, 2, 0, 0, 2, 2, 2, 1.0f));
    }
}

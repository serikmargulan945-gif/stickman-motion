package dev.stickman.instanthmr;

/**
 * Extracts a padded square RGB crop around a person box.
 *
 * This is a model-preparation building block, not the complete InstantHMR
 * preprocessing contract. The crop geometry is intentionally isolated so it
 * can be compared with the upstream affine crop before model inference ships.
 *
 * Input RGB must be tightly packed RGB24 and the box must use the same
 * (unmirrored) coordinate space as that RGB frame.
 */
public final class PersonCropPreprocessor {
    public static final int DEFAULT_CROP_SIZE = 288;
    public static final float DEFAULT_EXPANSION = 1.2f;

    private PersonCropPreprocessor() {}

    public static CropResult crop(
            byte[] rgb,
            int frameWidth,
            int frameHeight,
            float x1,
            float y1,
            float x2,
            float y2
    ) {
        return crop(rgb, frameWidth, frameHeight, x1, y1, x2, y2,
                DEFAULT_CROP_SIZE, DEFAULT_EXPANSION);
    }

    public static CropResult crop(
            byte[] rgb,
            int frameWidth,
            int frameHeight,
            float x1,
            float y1,
            float x2,
            float y2,
            int outputSize,
            float expansion
    ) {
        if (rgb == null) throw new IllegalArgumentException("RGB frame is null");
        if (frameWidth <= 0 || frameHeight <= 0 || outputSize <= 0) {
            throw new IllegalArgumentException("Frame and crop dimensions must be positive");
        }
        int expectedLength = Math.multiplyExact(Math.multiplyExact(frameWidth, frameHeight), 3);
        if (rgb.length < expectedLength) {
            throw new IllegalArgumentException("RGB buffer is shorter than frame dimensions");
        }
        if (!Float.isFinite(x1) || !Float.isFinite(y1)
                || !Float.isFinite(x2) || !Float.isFinite(y2)
                || x2 <= x1 || y2 <= y1) {
            throw new IllegalArgumentException("Person box must have finite positive area");
        }
        if (!Float.isFinite(expansion) || expansion < 1.0f || expansion > 3.0f) {
            throw new IllegalArgumentException("Crop expansion must be between 1.0 and 3.0");
        }

        float boxWidth = x2 - x1;
        float boxHeight = y2 - y1;
        float centerX = (x1 + x2) * 0.5f;
        float centerY = (y1 + y2) * 0.5f;
        float side = Math.max(boxWidth, boxHeight) * expansion;
        float left = centerX - side * 0.5f;
        float top = centerY - side * 0.5f;
        float scale = side / outputSize;

        byte[] output = new byte[outputSize * outputSize * 3];
        for (int outY = 0; outY < outputSize; outY++) {
            // Pixel-center mapping avoids a half-pixel shift at the crop edges.
            float sourceY = top + (outY + 0.5f) * scale - 0.5f;
            int y0 = (int) Math.floor(sourceY);
            float fy = sourceY - y0;
            for (int outX = 0; outX < outputSize; outX++) {
                float sourceX = left + (outX + 0.5f) * scale - 0.5f;
                int x0 = (int) Math.floor(sourceX);
                float fx = sourceX - x0;

                int dst = (outY * outputSize + outX) * 3;
                for (int channel = 0; channel < 3; channel++) {
                    float c00 = sample(rgb, frameWidth, frameHeight, x0, y0, channel);
                    float c10 = sample(rgb, frameWidth, frameHeight, x0 + 1, y0, channel);
                    float c01 = sample(rgb, frameWidth, frameHeight, x0, y0 + 1, channel);
                    float c11 = sample(rgb, frameWidth, frameHeight, x0 + 1, y0 + 1, channel);
                    float topValue = c00 + (c10 - c00) * fx;
                    float bottomValue = c01 + (c11 - c01) * fx;
                    int value = Math.round(topValue + (bottomValue - topValue) * fy);
                    output[dst + channel] = (byte) Math.max(0, Math.min(255, value));
                }
            }
        }

        return new CropResult(output, outputSize, outputSize,
                left, top, side, centerX, centerY, boxWidth, boxHeight);
    }

    /**
     * Converts an RGB crop to ImageNet-normalized float32 NCHW data:
     * [3, height, width]. Add the batch dimension when creating the ONNX tensor.
     */
    public static float[] toImageNetNchw(CropResult crop) {
        if (crop == null || crop.rgb == null) {
            throw new IllegalArgumentException("Crop result is null");
        }
        int pixels = Math.multiplyExact(crop.width, crop.height);
        if (crop.rgb.length < pixels * 3) {
            throw new IllegalArgumentException("Crop RGB buffer is incomplete");
        }
        float[] chw = new float[pixels * 3];
        final float[] mean = {0.485f, 0.456f, 0.406f};
        final float[] std = {0.229f, 0.224f, 0.225f};
        for (int i = 0; i < pixels; i++) {
            int src = i * 3;
            chw[i] = (((crop.rgb[src] & 0xff) / 255.0f) - mean[0]) / std[0];
            chw[pixels + i] = (((crop.rgb[src + 1] & 0xff) / 255.0f) - mean[1]) / std[1];
            chw[pixels * 2 + i] = (((crop.rgb[src + 2] & 0xff) / 255.0f) - mean[2]) / std[2];
        }
        return chw;
    }

    private static int sample(
            byte[] rgb, int width, int height, int x, int y, int channel
    ) {
        if (x < 0 || y < 0 || x >= width || y >= height) return 0;
        return rgb[(y * width + x) * 3 + channel] & 0xff;
    }

    public static final class CropResult {
        public final byte[] rgb;
        public final int width;
        public final int height;
        public final float cropLeft;
        public final float cropTop;
        public final float cropSide;
        public final float personCenterX;
        public final float personCenterY;
        public final float personWidth;
        public final float personHeight;

        private CropResult(
                byte[] rgb, int width, int height,
                float cropLeft, float cropTop, float cropSide,
                float personCenterX, float personCenterY,
                float personWidth, float personHeight
        ) {
            this.rgb = rgb;
            this.width = width;
            this.height = height;
            this.cropLeft = cropLeft;
            this.cropTop = cropTop;
            this.cropSide = cropSide;
            this.personCenterX = personCenterX;
            this.personCenterY = personCenterY;
            this.personWidth = personWidth;
            this.personHeight = personHeight;
        }
    }
}

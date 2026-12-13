package dev.stickman.instanthmr;

import androidx.camera.core.ImageProxy;

import java.nio.ByteBuffer;

/**
 * Converts CameraX YUV_420_888 frames into tightly packed, upright RGB24.
 * A sample step greater than one reduces the output dimensions and CPU work.
 * The returned byte array is reused; consume it before the next convert() call.
 */
public final class Yuv420RgbConverter {
    private byte[] rgb = new byte[0];
    private int outputWidth;
    private int outputHeight;
    private int sampleStep = 1;

    public byte[] convert(ImageProxy image) {
        return convert(image, 1);
    }

    /**
     * @param step sample every Nth source pixel in each dimension (1=full, 2=half width/height).
     *             This is a fast diagnostic/detector image, not a substitute for a full-resolution
     *             source crop when preparing the final 288x288 InstantHMR person input.
     */
    public byte[] convert(ImageProxy image, int step) {
        if (step < 1 || step > 8) {
            throw new IllegalArgumentException("Sample step must be between 1 and 8");
        }
        if (image.getFormat() != android.graphics.ImageFormat.YUV_420_888) {
            throw new IllegalArgumentException("Expected YUV_420_888, got format=" + image.getFormat());
        }

        ImageProxy.PlaneProxy[] planes = image.getPlanes();
        if (planes == null || planes.length < 3) {
            throw new IllegalArgumentException("YUV frame must contain 3 planes");
        }

        android.graphics.Rect crop = image.getCropRect();
        int cropLeft = crop.left;
        int cropTop = crop.top;
        int cropWidth = crop.width();
        int cropHeight = crop.height();
        if (cropWidth <= 0 || cropHeight <= 0) {
            throw new IllegalArgumentException("Empty camera crop rectangle");
        }

        int rotation = image.getImageInfo().getRotationDegrees();
        if (rotation != 0 && rotation != 90 && rotation != 180 && rotation != 270) {
            throw new IllegalArgumentException("Unsupported image rotation: " + rotation);
        }

        int sampledWidth = (cropWidth + step - 1) / step;
        int sampledHeight = (cropHeight + step - 1) / step;
        outputWidth = (rotation == 90 || rotation == 270) ? sampledHeight : sampledWidth;
        outputHeight = (rotation == 90 || rotation == 270) ? sampledWidth : sampledHeight;
        sampleStep = step;
        int required = Math.multiplyExact(Math.multiplyExact(outputWidth, outputHeight), 3);
        if (rgb.length != required) {
            rgb = new byte[required];
        }

        ByteBuffer yBuffer = planes[0].getBuffer();
        ByteBuffer uBuffer = planes[1].getBuffer();
        ByteBuffer vBuffer = planes[2].getBuffer();
        int yBase = yBuffer.position();
        int uBase = uBuffer.position();
        int vBase = vBuffer.position();
        int yRowStride = planes[0].getRowStride();
        int uRowStride = planes[1].getRowStride();
        int vRowStride = planes[2].getRowStride();
        int yPixelStride = planes[0].getPixelStride();
        int uPixelStride = planes[1].getPixelStride();
        int vPixelStride = planes[2].getPixelStride();

        for (int outY = 0; outY < sampledHeight; outY++) {
            int sourceY = cropTop + outY * step;
            int yRow = yBase + sourceY * yRowStride;
            int uvRowU = uBase + (sourceY >> 1) * uRowStride;
            int uvRowV = vBase + (sourceY >> 1) * vRowStride;

            for (int outX = 0; outX < sampledWidth; outX++) {
                int sourceX = cropLeft + outX * step;
                int yy = yBuffer.get(yRow + sourceX * yPixelStride) & 0xff;
                int uu = (uBuffer.get(uvRowU + (sourceX >> 1) * uPixelStride) & 0xff) - 128;
                int vv = (vBuffer.get(uvRowV + (sourceX >> 1) * vPixelStride) & 0xff) - 128;

                int c = Math.max(0, yy - 16);
                int red = clamp((298 * c + 409 * vv + 128) >> 8);
                int green = clamp((298 * c - 100 * uu - 208 * vv + 128) >> 8);
                int blue = clamp((298 * c + 516 * uu + 128) >> 8);

                int destinationX;
                int destinationY;
                switch (rotation) {
                    case 90:
                        destinationX = sampledHeight - 1 - outY;
                        destinationY = outX;
                        break;
                    case 180:
                        destinationX = sampledWidth - 1 - outX;
                        destinationY = sampledHeight - 1 - outY;
                        break;
                    case 270:
                        destinationX = outY;
                        destinationY = sampledWidth - 1 - outX;
                        break;
                    default:
                        destinationX = outX;
                        destinationY = outY;
                        break;
                }

                int destination = (destinationY * outputWidth + destinationX) * 3;
                rgb[destination] = (byte) red;
                rgb[destination + 1] = (byte) green;
                rgb[destination + 2] = (byte) blue;
            }
        }
        return rgb;
    }

    public int getOutputWidth() { return outputWidth; }
    public int getOutputHeight() { return outputHeight; }
    public int getSampleStep() { return sampleStep; }

    private static int clamp(int value) {
        return value < 0 ? 0 : Math.min(value, 255);
    }
}

package dev.stickman.instanthmr;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.view.View;

/** Draws filtered MediaPipe Pose-33 landmarks over the front-camera FIT_CENTER preview. */
public final class PoseOverlayView extends View {
    private static final int[][] CONNECTIONS = {
            {11,12},
            {11,13},{13,15},{15,17},{15,19},{15,21},{17,19},
            {12,14},{14,16},{16,18},{16,20},{16,22},{18,20},
            {11,23},{12,24},{23,24},
            {23,25},{25,27},{27,29},{27,31},{29,31},
            {24,26},{26,28},{28,30},{28,32},{30,32}
    };

    private final Paint linePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint pointPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint labelPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private float[] screen = new float[99];
    private float[] visibility = new float[33];
    private int imageWidth;
    private int imageHeight;
    private boolean hasPose;
    private boolean mirrorX = true;

    public PoseOverlayView(Context context) {
        super(context);
        setWillNotDraw(false);
        linePaint.setColor(0xff62e6b5);
        linePaint.setStrokeWidth(5f);
        linePaint.setStrokeCap(Paint.Cap.ROUND);
        linePaint.setStyle(Paint.Style.STROKE);
        pointPaint.setColor(0xffffd166);
        pointPaint.setStyle(Paint.Style.FILL);
        labelPaint.setColor(0xffffffff);
        labelPaint.setTextSize(30f);
        labelPaint.setShadowLayer(4f, 1f, 2f, 0xff000000);
    }

    public void setPose(float[] normalizedXyz, float[] pointVisibility,
                        int sourceWidth, int sourceHeight) {
        if (normalizedXyz == null || normalizedXyz.length != 99
                || pointVisibility == null || pointVisibility.length != 33
                || sourceWidth <= 0 || sourceHeight <= 0) {
            clearPose();
            return;
        }
        screen = normalizedXyz.clone();
        visibility = pointVisibility.clone();
        imageWidth = sourceWidth;
        imageHeight = sourceHeight;
        hasPose = true;
        postInvalidateOnAnimation();
    }

    public void clearPose() {
        hasPose = false;
        postInvalidateOnAnimation();
    }

    public void setMirrorX(boolean mirror) {
        mirrorX = mirror;
        postInvalidateOnAnimation();
    }

    @Override protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        if (!hasPose || imageWidth <= 0 || imageHeight <= 0) {
            canvas.drawText("Ожидание полного тела в кадре", 20f, 42f, labelPaint);
            return;
        }

        float scale = Math.min(getWidth() / (float) imageWidth,
                getHeight() / (float) imageHeight);
        float offsetX = (getWidth() - imageWidth * scale) * 0.5f;
        float offsetY = (getHeight() - imageHeight * scale) * 0.5f;

        for (int[] edge : CONNECTIONS) {
            int a = edge[0], b = edge[1];
            if (visibility[a] < 0.25f || visibility[b] < 0.25f) continue;
            float ax = mapX(screen[a * 3], scale, offsetX);
            float ay = mapY(screen[a * 3 + 1], scale, offsetY);
            float bx = mapX(screen[b * 3], scale, offsetX);
            float by = mapY(screen[b * 3 + 1], scale, offsetY);
            if (finite(ax) && finite(ay) && finite(bx) && finite(by)) {
                canvas.drawLine(ax, ay, bx, by, linePaint);
            }
        }

        for (int i = 0; i < 33; i++) {
            if (visibility[i] < 0.25f) continue;
            float x = mapX(screen[i * 3], scale, offsetX);
            float y = mapY(screen[i * 3 + 1], scale, offsetY);
            if (finite(x) && finite(y)) canvas.drawCircle(x, y, 7f, pointPaint);
        }
        canvas.drawText("POSE 33 • СГЛАЖИВАНИЕ ВКЛ.", 20f, 38f, labelPaint);
    }

    private float mapX(float x, float scale, float offset) {
        float imageX = (mirrorX ? 1f - x : x) * imageWidth;
        return offset + imageX * scale;
    }

    private float mapY(float y, float scale, float offset) {
        return offset + y * imageHeight * scale;
    }

    private static boolean finite(float value) {
        return !Float.isNaN(value) && !Float.isInfinite(value);
    }
}

package dev.stickman.instanthmr;

import android.Manifest;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Bitmap;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.view.Gravity;
import android.widget.FrameLayout;
import android.view.Surface;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import androidx.activity.ComponentActivity;
import androidx.camera.core.CameraSelector;
import androidx.camera.core.ImageAnalysis;
import androidx.camera.core.Preview;
import androidx.camera.lifecycle.ProcessCameraProvider;
import androidx.camera.view.PreviewView;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtSession;

import android.util.Base64;
import java.nio.FloatBuffer;
import java.util.HashMap;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicBoolean;

public final class MainActivity extends ComponentActivity {
    private static final int CAMERA_PERMISSION_REQUEST = 41;
    private final ExecutorService cameraExecutor = Executors.newSingleThreadExecutor();
    private final ExecutorService diagnosticsExecutor = Executors.newSingleThreadExecutor();
    private final ExecutorService poseExecutor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean poseBusy = new AtomicBoolean(false);
    private final PoseLandmarkSmoother poseSmoother = new PoseLandmarkSmoother();
    private volatile boolean destroyed = false;
    // Pose input is copied into this reusable buffer while poseBusy is held.
    // The analyzer cannot overwrite it until the inference task releases the flag.
    private byte[] poseRgbFrame;
    // These buffers are touched only by poseExecutor.
    private int[] posePixels;
    private Bitmap poseBitmap;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final AtomicLong frameCount = new AtomicLong(0);
    private final AtomicLong convertedFrameCount = new AtomicLong(0);
    private final AtomicLong conversionErrorCount = new AtomicLong(0);
    private final Yuv420RgbConverter rgbConverter = new Yuv420RgbConverter();
    private final PersonBoxTracker personBoxTracker = new PersonBoxTracker();
    private PoseLandmarkerEngine poseEngine;
    private volatile long analyzedPoseFrames = 0;
    private volatile long droppedPoseFrames = 0;
    private volatile double lastPoseInferenceMs = -1;
    private volatile double maxPoseInferenceMs = 0;
    private volatile double totalPoseInferenceMs = 0;
    private volatile double poseFps = 0;
    private long lastPoseStatsTime = 0;
    private long lastPoseStatsCount = 0;
    private volatile String poseStatus = "NOT INITIALIZED";
    private volatile int poseLandmarkCount = 0;
    private volatile String trackedPerson = "none";

    private PreviewView previewView;
    private PoseOverlayView poseOverlayView;
    private PoseMannequinGLView mannequinView;
    private FrameLayout.LayoutParams cameraPreviewParams;
    private FrameLayout.LayoutParams cameraOverlayParams;
    private TextView statusView;
    private long lastFpsTime = 0;
    private long lastFrameCount = 0;
    private long testStartedAt = 0;
    private volatile int analysisWidth = 0;
    private volatile int analysisHeight = 0;
    private volatile int analysisRotation = 0;
    private volatile double currentFps = 0;
    private volatile double minFps = Double.POSITIVE_INFINITY;
    private volatile double maxFps = 0;
    private volatile String cameraStatus = "waiting for permission";
    private volatile String cameraError = "none";
    private volatile String onnxStatus = "checking…";
    private volatile String inferenceStatus = "waiting";
    private volatile long inferenceMs = -1;
    private volatile int rgbWidth = 0;
    private volatile int rgbHeight = 0;
    private volatile int centerRed = 0;
    private volatile int centerGreen = 0;
    private volatile int centerBlue = 0;
    private volatile double conversionMs = 0;
    private volatile double maxConversionMs = 0;
    private volatile double totalConversionMs = 0;
    private volatile String conversionStatus = "waiting for camera frame";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.rgb(18, 22, 29));

        FrameLayout previewContainer = new FrameLayout(this);
        // The 3D mannequin is now the primary full-size view.
        mannequinView = new PoseMannequinGLView(this);
        previewContainer.addView(mannequinView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        // Keep the live front-camera preview and its 2D pose overlay in a small corner window.
        boolean landscape = getResources().getConfiguration().orientation
                == Configuration.ORIENTATION_LANDSCAPE;
        // Keep the PiP window aligned with the current screen orientation.
        int cameraWidth = (int) ((landscape ? 198 : 148)
                * getResources().getDisplayMetrics().density);
        int cameraHeight = (int) ((landscape ? 148 : 198)
                * getResources().getDisplayMetrics().density);
        int cameraMargin = (int) (10 * getResources().getDisplayMetrics().density);
        cameraPreviewParams = new FrameLayout.LayoutParams(
                cameraWidth, cameraHeight, Gravity.END | Gravity.TOP);
        cameraPreviewParams.setMargins(cameraMargin, cameraMargin, cameraMargin, cameraMargin);

        previewView = new PreviewView(this);
        previewView.setImplementationMode(PreviewView.ImplementationMode.COMPATIBLE);
        previewView.setScaleType(PreviewView.ScaleType.FIT_CENTER);
        previewView.setBackgroundColor(Color.BLACK);
        previewContainer.addView(previewView, cameraPreviewParams);

        poseOverlayView = new PoseOverlayView(this);
        poseOverlayView.setMirrorX(true);
        cameraOverlayParams = new FrameLayout.LayoutParams(
                cameraWidth, cameraHeight, Gravity.END | Gravity.TOP);
        cameraOverlayParams.setMargins(cameraMargin, cameraMargin, cameraMargin, cameraMargin);
        previewContainer.addView(poseOverlayView, cameraOverlayParams);
        root.addView(previewContainer, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f));

        ScrollView panel = new ScrollView(this);
        panel.setFillViewport(true);
        LinearLayout panelContent = new LinearLayout(this);
        panelContent.setOrientation(LinearLayout.VERTICAL);
        panelContent.setPadding(16, 12, 16, 12);
        panelContent.setBackgroundColor(Color.rgb(28, 34, 44));

        statusView = new TextView(this);
        statusView.setTextColor(Color.WHITE);
        statusView.setTextSize(14);
        statusView.setGravity(Gravity.START);
        statusView.setTextIsSelectable(true);
        panelContent.addView(statusView, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));

        Button copyButton = new Button(this);
        copyButton.setText("Скопировать отчёт");
        copyButton.setOnClickListener(v -> copyReport());
        panelContent.addView(copyButton, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));

        TextView instructions = new TextView(this);
        instructions.setTextColor(Color.LTGRAY);
        instructions.setTextSize(12);
        instructions.setPadding(0, 8, 0, 4);
        instructions.setText(
                "ПРОВЕРЬ ВРУЧНУЮ\n" +
                "1. Видно ли изображение с фронтальной камеры?\n" +
                "2. Полностью ли помещается человек в кадр?\n" +
                "3. Поверни телефон вертикально и горизонтально.\n" +
                "4. Подвигайся перед камерой: изображение не должно зависать.\n" +
                "5. Проверь, меняются ли Frames и FPS.\n" +
                "6. Убедись, что RGB frame не равен 0x0 и Conversion показывает PASS.\n\n" +
                "Большая область показывает 3D-манекен, а камера и скелет Pose 33 находятся в маленьком окне справа сверху. " +
                "Манекен повторяет мировые координаты суставов; это процедурная модель, не реконструкция поверхности тела."
        );
        panelContent.addView(instructions);
        panel.addView(panelContent);
        root.addView(panel, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 0.42f));

        setContentView(root);
        renderStatus();
        checkOnnxRuntime();

        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA)
                == PackageManager.PERMISSION_GRANTED) {
            startCamera();
        } else {
            ActivityCompat.requestPermissions(this,
                    new String[]{Manifest.permission.CAMERA},
                    CAMERA_PERMISSION_REQUEST);
        }
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        if (previewView == null || poseOverlayView == null
                || cameraPreviewParams == null || cameraOverlayParams == null) {
            return;
        }

        // MainActivity handles orientation changes without recreation (see manifest),
        // so explicitly resize both layers of the camera PiP to keep them aligned.
        boolean landscape = newConfig.orientation == Configuration.ORIENTATION_LANDSCAPE;
        float density = getResources().getDisplayMetrics().density;
        int width = Math.round((landscape ? 198f : 148f) * density);
        int height = Math.round((landscape ? 148f : 198f) * density);
        int margin = Math.round(10f * density);

        cameraPreviewParams.width = width;
        cameraPreviewParams.height = height;
        cameraPreviewParams.setMargins(margin, margin, margin, margin);
        cameraOverlayParams.width = width;
        cameraOverlayParams.height = height;
        cameraOverlayParams.setMargins(margin, margin, margin, margin);
        previewView.setLayoutParams(cameraPreviewParams);
        poseOverlayView.setLayoutParams(cameraOverlayParams);
        renderStatus();
    }

    private void checkOnnxRuntime() {
        diagnosticsExecutor.execute(() -> {
            try {
                OrtEnvironment environment = OrtEnvironment.getEnvironment();
                String version = environment.getVersion();
                String providers = OrtEnvironment.getAvailableProviders().toString();
                onnxStatus = "READY • " + version + " • providers=" + providers;
                runIdentitySmokeTest(environment);
            } catch (Throwable error) {
                onnxStatus = "ERROR • " + error.getClass().getSimpleName()
                        + ": " + String.valueOf(error.getMessage());
                inferenceStatus = "NOT RUN";
            }
            mainHandler.post(this::renderStatus);
        });
    }

    // Runtime smoke test only. This is not the InstantHMR model.
    private void runIdentitySmokeTest(OrtEnvironment environment) throws Exception {
        final String modelBase64 =
                "CAgSDlN0aWNrbWFuTW90aW9uOlwKHwoBeBIBeRoNaWRlbnRpdHlfdGVzdCIISWRlbnRpdHkS" +
                "F3N0aWNrbWFuX2lkZW50aXR5X2dyYXBoWg8KAXgSCgoICAESBAoCCAFiDwoBeRIKCggIARIE" +
                "CgIIAUIECgAQDQ==";
        byte[] modelBytes = Base64.decode(modelBase64, Base64.DEFAULT);
        long started = System.nanoTime();
        try (OrtSession.SessionOptions options = new OrtSession.SessionOptions();
             OrtSession session = environment.createSession(modelBytes, options);
             OnnxTensor input = OnnxTensor.createTensor(environment,
                     FloatBuffer.wrap(new float[]{0.25f}), new long[]{1})) {
            Map<String, OnnxTensor> inputs = new HashMap<>();
            inputs.put("x", input);
            try (OrtSession.Result result = session.run(inputs)) {
                if (result.size() != 1) {
                    throw new IllegalStateException("Expected one output, got " + result.size());
                }
                Object value = result.get(0).getValue();
                if (!(value instanceof float[]) || ((float[]) value).length != 1) {
                    throw new IllegalStateException("Unexpected output type or shape: "
                            + value.getClass().getSimpleName());
                }
                float actual = ((float[]) value)[0];
                if (Math.abs(actual - 0.25f) > 0.0001f) {
                    throw new IllegalStateException("Wrong output value: " + actual);
                }
                inferenceMs = (System.nanoTime() - started) / 1_000_000;
                inferenceStatus = String.format(Locale.US,
                        "PASS • output=%.2f • %.2f ms", actual, (double) inferenceMs);
            }
        }
    }

    private void startCamera() {
        cameraStatus = "starting";
        renderStatus();
        final com.google.common.util.concurrent.ListenableFuture<ProcessCameraProvider> future =
                ProcessCameraProvider.getInstance(this);

        future.addListener(() -> {
            try {
                ProcessCameraProvider provider = future.get();
                Preview preview = new Preview.Builder().build();
                preview.setSurfaceProvider(previewView.getSurfaceProvider());

                ImageAnalysis analysis = new ImageAnalysis.Builder()
                        .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                        .build();
                analysis.setAnalyzer(cameraExecutor, image -> {
                    long conversionStarted = System.nanoTime();
                    try {
                        analysisWidth = image.getWidth();
                        analysisHeight = image.getHeight();
                        analysisRotation = image.getImageInfo().getRotationDegrees();
                        long frameNumber = frameCount.incrementAndGet();

                        // Pose inference already runs at 1/3 camera rate. Convert only those
                        // selected frames instead of spending CPU on two frames that are dropped.
                        if (frameNumber % 3L == 0L) {
                            byte[] rgb = rgbConverter.convert(image, 2);
                            rgbWidth = rgbConverter.getOutputWidth();
                            rgbHeight = rgbConverter.getOutputHeight();
                            int center = ((rgbHeight / 2) * rgbWidth + (rgbWidth / 2)) * 3;
                            centerRed = rgb[center] & 0xff;
                            centerGreen = rgb[center + 1] & 0xff;
                            centerBlue = rgb[center + 2] & 0xff;

                            conversionMs = (System.nanoTime() - conversionStarted) / 1_000_000.0;
                            maxConversionMs = Math.max(maxConversionMs, conversionMs);
                            totalConversionMs += conversionMs;
                            convertedFrameCount.incrementAndGet();
                            conversionStatus = "PASS • sampled YUV_420_888 → upright RGB24";
                            submitPose(rgb, rgbWidth, rgbHeight);
                        }
                    } catch (Throwable error) {
                        conversionErrorCount.incrementAndGet();
                        conversionStatus = "ERROR • " + error.getClass().getSimpleName()
                                + ": " + String.valueOf(error.getMessage());
                    } finally {
                        image.close();
                    }
                });

                provider.unbindAll();
                provider.bindToLifecycle(this, CameraSelector.DEFAULT_FRONT_CAMERA,
                        preview, analysis);
                cameraStatus = "RUNNING • front camera";
                cameraError = "none";
                testStartedAt = System.currentTimeMillis();
                renderStatus();
                startStats();
            } catch (Exception error) {
                cameraStatus = "ERROR";
                cameraError = error.getClass().getSimpleName() + ": "
                        + String.valueOf(error.getMessage());
                renderStatus();
            }
        }, ContextCompat.getMainExecutor(this));
    }

    /**
     * Copies the converter's reusable RGB buffer and submits at most one inference at a time.
     * CameraX's analyzer thread is never blocked by MediaPipe inference.
     */
    private void submitPose(byte[] rgb, int width, int height) {
        if (destroyed) return;
        if (!poseBusy.compareAndSet(false, true)) {
            droppedPoseFrames++;
            return;
        }
        // Reuse one owned input buffer instead of allocating a new byte[] for every
        // inference. poseBusy guarantees the previous inference has finished before
        // the analyzer copies the next frame into this buffer.
        if (poseRgbFrame == null || poseRgbFrame.length != rgb.length) {
            poseRgbFrame = new byte[rgb.length];
        }
        System.arraycopy(rgb, 0, poseRgbFrame, 0, rgb.length);
        final byte[] frame = poseRgbFrame;
        try {
            poseExecutor.execute(() -> {
                try {
                    if (!destroyed) analyzePose(frame, width, height);
                } finally {
                    poseBusy.set(false);
                }
            });
        } catch (java.util.concurrent.RejectedExecutionException ignored) {
            poseBusy.set(false);
        }
    }

    /** All MediaPipe calls, smoothing and reusable bitmap operations run on poseExecutor. */
    private void analyzePose(byte[] rgb, int width, int height) {
        long timestampMs = SystemClock.elapsedRealtime();
        try {
            if (poseEngine == null) {
                poseStatus = "INITIALIZING";
                poseEngine = new PoseLandmarkerEngine(getApplicationContext());
            }
            int pixelCount = Math.multiplyExact(width, height);
            if (posePixels == null || posePixels.length != pixelCount) {
                posePixels = new int[pixelCount];
            }
            for (int i = 0, p = 0; i < pixelCount; i++, p += 3) {
                int red = rgb[p] & 0xff;
                int green = rgb[p + 1] & 0xff;
                int blue = rgb[p + 2] & 0xff;
                posePixels[i] = 0xff000000 | (red << 16) | (green << 8) | blue;
            }
            if (poseBitmap == null || poseBitmap.getWidth() != width
                    || poseBitmap.getHeight() != height || poseBitmap.isRecycled()) {
                if (poseBitmap != null && !poseBitmap.isRecycled()) poseBitmap.recycle();
                poseBitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
            }
            poseBitmap.setPixels(posePixels, 0, width, 0, 0, width, height);

            long inferenceStartedNs = System.nanoTime();
            PoseLandmarkerEngine.PoseFrame pose = poseEngine.detectVideoFrame(poseBitmap, timestampMs);
            lastPoseInferenceMs = (System.nanoTime() - inferenceStartedNs) / 1_000_000.0;
            maxPoseInferenceMs = Math.max(maxPoseInferenceMs, lastPoseInferenceMs);
            totalPoseInferenceMs += lastPoseInferenceMs;
            analyzedPoseFrames++;
            if (pose == null) {
                poseLandmarkCount = 0;
                poseSmoother.reset();
                personBoxTracker.update(Collections.emptyList(), width, height, timestampMs);
                trackedPerson = "not detected";
                poseStatus = "READY • waiting for body";
                mainHandler.post(() -> {
                    if (poseOverlayView != null) poseOverlayView.clearPose();
                    if (mannequinView != null) mannequinView.clearPose();
                    renderStatus();
                });
                return;
            }

            poseLandmarkCount = PoseLandmarkerEngine.LANDMARK_COUNT;
            poseSmoother.update(pose.normalizedXyz, pose.worldXyz, pose.visibility, timestampMs);
            float[] smoothScreen = poseSmoother.screen();
            float[] smoothWorld = poseSmoother.world();
            float[] smoothVisibility = poseSmoother.visibility();

            float sum = 0f;
            int count = 0;
            for (float visibility : smoothVisibility) {
                if (visibility >= 0.25f && Float.isFinite(visibility)) {
                    sum += visibility;
                    count++;
                }
            }
            float confidence = count == 0 ? 0f : sum / count;
            List<PersonBoxTracker.Detection> detections = new ArrayList<>();
            detections.add(new PersonBoxTracker.Detection(
                    pose.left * width, pose.top * height,
                    pose.right * width, pose.bottom * height, confidence));
            PersonBoxTracker.TrackResult track =
                    personBoxTracker.update(detections, width, height, timestampMs);
            trackedPerson = track == null ? "not tracked" : String.format(Locale.US,
                    "%.0f%% confidence • %.0fx%.0f px%s", track.confidence * 100f,
                    track.width(), track.height(), track.fresh ? "" : " • held");
            poseStatus = "PASS • 33 screen + 33 world landmarks • smoothed";

            mainHandler.post(() -> {
                if (destroyed || poseOverlayView == null) return;
                poseOverlayView.setPose(smoothScreen, smoothVisibility, width, height);
                if (mannequinView != null) mannequinView.setPose(smoothWorld, smoothVisibility);
                renderStatus();
            });
        } catch (Throwable error) {
            poseStatus = "ERROR • " + error.getClass().getSimpleName()
                    + ": " + String.valueOf(error.getMessage());
            poseSmoother.reset();
            if (poseEngine != null) {
                try { poseEngine.close(); } catch (Throwable ignored) { }
                poseEngine = null;
            }
            mainHandler.post(() -> {
                if (poseOverlayView != null) poseOverlayView.clearPose();
                if (mannequinView != null) mannequinView.clearPose();
                renderStatus();
            });
        }
    }

    private void startStats() {
        mainHandler.post(new Runnable() {
            @Override public void run() {
                long now = System.currentTimeMillis();
                long frames = frameCount.get();
                if (lastFpsTime != 0) {
                    double seconds = (now - lastFpsTime) / 1000.0;
                    currentFps = seconds > 0 ? (frames - lastFrameCount) / seconds : 0;
                    if (currentFps > 0) {
                        minFps = Math.min(minFps, currentFps);
                        maxFps = Math.max(maxFps, currentFps);
                    }
                }
                lastFpsTime = now;
                lastFrameCount = frames;
                long poseFrames = analyzedPoseFrames;
                if (lastPoseStatsTime != 0L) {
                    double poseSeconds = (now - lastPoseStatsTime) / 1000.0;
                    poseFps = poseSeconds > 0
                            ? (poseFrames - lastPoseStatsCount) / poseSeconds : 0;
                }
                lastPoseStatsTime = now;
                lastPoseStatsCount = poseFrames;
                renderStatus();
                mainHandler.postDelayed(this, 1000);
            }
        });
    }

    private String buildReport() {
        String orientation = getResources().getConfiguration().orientation
                == Configuration.ORIENTATION_LANDSCAPE ? "LANDSCAPE" : "PORTRAIT";
        String displayRotation;
        switch (getWindowManager().getDefaultDisplay().getRotation()) {
            case Surface.ROTATION_90: displayRotation = "90"; break;
            case Surface.ROTATION_180: displayRotation = "180"; break;
            case Surface.ROTATION_270: displayRotation = "270"; break;
            default: displayRotation = "0";
        }
        String min = Double.isInfinite(minFps) ? "--" : String.format(Locale.US, "%.1f", minFps);
        long elapsed = testStartedAt == 0 ? 0 : (System.currentTimeMillis() - testStartedAt) / 1000;
        return "STICKMAN MOTION • DIAGNOSTIC REPORT\n"
                + "Device: " + Build.MANUFACTURER + " " + Build.MODEL + "\n"
                + "Android: " + Build.VERSION.RELEASE + " (SDK " + Build.VERSION.SDK_INT + ")\n"
                + "Screen: " + orientation + " • display rotation " + displayRotation + "°\n"
                + "Camera: " + cameraStatus + "\n"
                + "Camera error: " + cameraError + "\n"
                + "Analysis frame: " + analysisWidth + "x" + analysisHeight
                + " • image rotation " + analysisRotation + "°\n"
                + "Frames received/converted: " + frameCount.get() + " / " + convertedFrameCount.get() + "\n"
                + "RGB frame (2x downsampled): " + rgbWidth + "x" + rgbHeight + " • center RGB=" + centerRed + "," + centerGreen + "," + centerBlue + "\n"
                + String.format(Locale.US, "YUV→RGB: %.2f ms current / %.2f ms max / %.2f ms avg • errors=%d\n",
                        conversionMs, maxConversionMs,
                        convertedFrameCount.get() == 0 ? 0 : totalConversionMs / convertedFrameCount.get(),
                        conversionErrorCount.get())
                + "Conversion: " + conversionStatus + "\n"
                + String.format(Locale.US, "FPS current/min/max: %.1f / %s / %.1f\n",
                        currentFps, min, maxFps)
                + "Camera test duration: " + elapsed + " sec\n"
                + "ONNX Runtime: " + onnxStatus + "\n"
                + "ONNX test: " + inferenceStatus + "\n"
                + "Pose Landmarker Lite: " + poseStatus + "\n"
                + "Pose inference: " + analyzedPoseFrames + " frames • " + String.format(Locale.US, "%.1f FPS • %.1f ms last / %.1f ms max", poseFps, lastPoseInferenceMs, maxPoseInferenceMs) + "\n"
                + "Pose sampling: every 3rd camera frame\n"
                + "Pose frames skipped while busy: " + droppedPoseFrames + "\n"
                + "Landmarks: " + poseLandmarkCount + "\n"
                + "Tracked person: " + trackedPerson + "\n"
                + "InstantHMR: NOT INSTALLED / NOT TESTED\n"
                + "Pose overlay: " + (poseOverlayView == null ? "NOT READY" : "READY") + "\n"
                + "3D mannequin: OpenGL ES 2.0 • world landmarks";
    }

    private void renderStatus() {
        if (statusView != null) {
            statusView.setText(buildReport());
        }
    }

    private void copyReport() {
        ClipboardManager clipboard = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
        clipboard.setPrimaryClip(ClipData.newPlainText("Stickman Motion diagnostic", buildReport()));
        Toast.makeText(this, "Отчёт скопирован", Toast.LENGTH_SHORT).show();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == CAMERA_PERMISSION_REQUEST && grantResults.length > 0
                && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
            startCamera();
        } else if (statusView != null) {
            cameraStatus = "PERMISSION DENIED";
            cameraError = "Camera permission was not granted";
            renderStatus();
        }
    }

    @Override
    protected void onPause() {
        if (mannequinView != null) mannequinView.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (mannequinView != null) mannequinView.onResume();
    }

    @Override
    protected void onDestroy() {
        destroyed = true;
        super.onDestroy();
        mainHandler.removeCallbacksAndMessages(null);
        cameraExecutor.shutdownNow();
        diagnosticsExecutor.shutdownNow();
        // Close MediaPipe on the same dedicated thread that owns its inference calls.
        try {
            poseExecutor.execute(() -> {
                if (poseEngine != null) {
                    try { poseEngine.close(); } catch (Throwable ignored) { }
                    poseEngine = null;
                }
                if (poseBitmap != null && !poseBitmap.isRecycled()) {
                    poseBitmap.recycle();
                    poseBitmap = null;
                }
                poseExecutor.shutdown();
            });
        } catch (java.util.concurrent.RejectedExecutionException ignored) {
            poseExecutor.shutdownNow();
        }
    }
}

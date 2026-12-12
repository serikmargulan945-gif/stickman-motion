package dev.stickman.instanthmr;

import android.Manifest;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.widget.LinearLayout;
import android.widget.TextView;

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
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicLong;

public final class MainActivity extends ComponentActivity {
    private static final int CAMERA_PERMISSION_REQUEST = 41;
    private final ExecutorService cameraExecutor = Executors.newSingleThreadExecutor();
    private final ExecutorService diagnosticsExecutor = Executors.newSingleThreadExecutor();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final AtomicLong frameCount = new AtomicLong(0);

    private PreviewView previewView;
    private TextView statusView;
    private long lastFpsTime = 0;
    private long lastFrameCount = 0;
    private volatile int analysisWidth = 0;
    private volatile int analysisHeight = 0;
    private volatile int analysisRotation = 0;
    private volatile String onnxStatus = "checking runtime…";
    private volatile String inferenceStatus = "waiting";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.rgb(18, 22, 29));

        previewView = new PreviewView(this);
        // Use COMPATIBLE as the baseline; PERFORMANCE was slower in the phone test.
        previewView.setImplementationMode(PreviewView.ImplementationMode.COMPATIBLE);
        previewView.setScaleType(PreviewView.ScaleType.FIT_CENTER);
        root.addView(previewView, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f));

        statusView = new TextView(this);
        statusView.setTextColor(Color.WHITE);
        statusView.setTextSize(15);
        statusView.setPadding(18, 16, 18, 18);
        statusView.setGravity(Gravity.START);
        statusView.setBackgroundColor(Color.rgb(28, 34, 44));
        statusView.setText(
                "INSTANTHMR • ANDROID TEST\n" +
                "Camera: waiting for permission\n" +
                "Frames: 0 | FPS: --\n" +
                "ONNX Runtime: " + onnxStatus + "\n" +
                "ONNX inference: " + inferenceStatus + "\n" +
                "InstantHMR model: not connected yet\n\n" +
                "This test keeps camera frames on this device."
        );
        root.addView(statusView, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT));
        setContentView(root);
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

    private void checkOnnxRuntime() {
        diagnosticsExecutor.execute(() -> {
            try {
                OrtEnvironment environment = OrtEnvironment.getEnvironment();
                String version = environment.getVersion();
                String providers = OrtEnvironment.getAvailableProviders().toString();
                onnxStatus = "ready • " + version + " • " + providers;
                runIdentitySmokeTest(environment);
            } catch (Throwable error) {
                onnxStatus = "ERROR • " + error.getClass().getSimpleName()
                        + ": " + String.valueOf(error.getMessage());
                inferenceStatus = "not run";
            }
        });
    }

    // Small embedded Identity graph: verifies session creation and real inference.
    // It is a runtime smoke test only, not the InstantHMR model.
    private void runIdentitySmokeTest(OrtEnvironment environment) throws Exception {
        final String modelBase64 =
                "CAgSDlN0aWNrbWFuTW90aW9uOlwKHwoBeBIBeRoNaWRlbnRpdHlfdGVzdCIISWRlbnRpdHkS" +
                "F3N0aWNrbWFuX2lkZW50aXR5X2dyYXBoWg8KAXgSCgoICAESBAoCCAFiDwoBeRIKCggIARIE" +
                "CgIIAUIECgAQDQ==";
        byte[] modelBytes = Base64.decode(modelBase64, Base64.DEFAULT);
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
                inferenceStatus = "PASS • Identity model executed";
            }
        }
    }

    private void startCamera() {
        statusView.setText("INSTANTHMR • ANDROID TEST\nStarting camera…");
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
                    analysisWidth = image.getWidth();
                    analysisHeight = image.getHeight();
                    analysisRotation = image.getImageInfo().getRotationDegrees();
                    frameCount.incrementAndGet();
                    image.close();
                });

                provider.unbindAll();
                provider.bindToLifecycle(this, CameraSelector.DEFAULT_FRONT_CAMERA,
                        preview, analysis);

                statusView.setText(
                        "INSTANTHMR • ANDROID TEST\n" +
                        "Camera: running (front)\n" +
                        "Frames: waiting…\n" +
                        "ONNX Runtime: " + onnxStatus + "\n" +
                        "ONNX inference: " + inferenceStatus + "\n" +
                        "InstantHMR model: not connected yet\n\n" +
                        "No camera frames are uploaded."
                );
                startStats();
            } catch (Exception error) {
                statusView.setText("Camera error: " + error.getClass().getSimpleName()
                        + "\n" + String.valueOf(error.getMessage()));
            }
        }, ContextCompat.getMainExecutor(this));
    }

    private void startStats() {
        mainHandler.post(new Runnable() {
            @Override public void run() {
                long now = System.currentTimeMillis();
                long frames = frameCount.get();
                if (lastFpsTime != 0) {
                    double seconds = (now - lastFpsTime) / 1000.0;
                    double fps = seconds > 0 ? (frames - lastFrameCount) / seconds : 0;
                    statusView.setText(String.format(java.util.Locale.US,
                            "INSTANTHMR • ANDROID TEST\n" +
                            "Camera: running (front)\n" +
                            "Analysis: %d×%d | rotation: %d°\n" +
                            "Frames: %d | FPS: %.1f\n" +
                            "ONNX Runtime: " + onnxStatus + "\n" +
                            "ONNX inference: " + inferenceStatus + "\n" +
                            "InstantHMR model: not connected yet\n\n" +
                            "No camera frames are uploaded.", analysisWidth, analysisHeight, analysisRotation, frames, fps));
                }
                lastFpsTime = now;
                lastFrameCount = frames;
                mainHandler.postDelayed(this, 1000);
            }
        });
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == CAMERA_PERMISSION_REQUEST && grantResults.length > 0
                && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
            startCamera();
        } else if (statusView != null) {
            statusView.setText("Camera permission is required for this local test.");
        }
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        mainHandler.removeCallbacksAndMessages(null);
        cameraExecutor.shutdown();
        diagnosticsExecutor.shutdown();
    }
}
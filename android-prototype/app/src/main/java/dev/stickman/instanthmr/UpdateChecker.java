package dev.stickman.instanthmr;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Checks the public GitHub Releases feed. Installation is deliberately user-confirmed:
 * Android owns package installation and verifies the APK signature before updating.
 */
public final class UpdateChecker {
    private static final String RELEASE_API =
            "https://api.github.com/repos/serikmargulan945-gif/stickman-motion/releases/latest";
    private static final String USER_AGENT = "StickmanMotion-Android";
    private static final ExecutorService EXECUTOR = Executors.newSingleThreadExecutor();
    private static final Handler MAIN = new Handler(Looper.getMainLooper());

    private UpdateChecker() {}

    public static void check(Activity activity) {
        if (activity == null || activity.isFinishing()) return;
        EXECUTOR.execute(() -> {
            HttpURLConnection connection = null;
            try {
                connection = (HttpURLConnection) new URL(RELEASE_API).openConnection();
                connection.setRequestMethod("GET");
                connection.setConnectTimeout(8000);
                connection.setReadTimeout(8000);
                connection.setRequestProperty("Accept", "application/vnd.github+json");
                connection.setRequestProperty("User-Agent", USER_AGENT);
                int status = connection.getResponseCode();
                if (status != HttpURLConnection.HTTP_OK) return;

                StringBuilder body = new StringBuilder();
                try (BufferedReader reader = new BufferedReader(
                        new InputStreamReader(connection.getInputStream()))) {
                    String line;
                    while ((line = reader.readLine()) != null) body.append(line);
                }

                JSONObject release = new JSONObject(body.toString());
                String tag = release.optString("tag_name", "");
                String releaseUrl = release.optString("html_url", "");
                String current = BuildConfig.VERSION_NAME;
                if (releaseUrl.isEmpty() || !isNewer(tag, current)) return;

                String notes = release.optString("body", "").trim();
                if (notes.length() > 700) notes = notes.substring(0, 700) + "…";
                final String details = notes.isEmpty()
                        ? "Доступна новая версия " + tag
                        : "Доступна новая версия " + tag + "\n\n" + notes;
                final String targetUrl = releaseUrl;
                MAIN.post(() -> {
                    if (activity.isFinishing() || activity.isDestroyed()) return;
                    new AlertDialog.Builder(activity)
                            .setTitle("Доступно обновление")
                            .setMessage(details + "\n\nОткроется страница выпуска. Установщик Android попросит подтвердить обновление.")
                            .setNegativeButton("Позже", null)
                            .setPositiveButton("Открыть обновление", (dialog, which) -> {
                                Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(targetUrl));
                                activity.startActivity(intent);
                            })
                            .show();
                });
            } catch (Exception ignored) {
                // Update checks are non-blocking; lack of internet or a missing release is normal.
            } finally {
                if (connection != null) connection.disconnect();
            }
        });
    }

    private static boolean isNewer(String candidate, String current) {
        int[] a = versionParts(candidate);
        int[] b = versionParts(current);
        if (a == null || b == null) return false;
        for (int i = 0; i < Math.max(a.length, b.length); i++) {
            int left = i < a.length ? a[i] : 0;
            int right = i < b.length ? b[i] : 0;
            if (left != right) return left > right;
        }
        return false;
    }

    private static int[] versionParts(String value) {
        if (value == null) return null;
        String normalized = value.trim().replaceFirst("^[vV]", "");
        String[] pieces = normalized.split("[^0-9]+");
        int count = 0;
        for (String piece : pieces) if (!piece.isEmpty()) count++;
        if (count == 0) return null;
        int[] result = new int[count];
        int index = 0;
        try {
            for (String piece : pieces) {
                if (!piece.isEmpty()) result[index++] = Integer.parseInt(piece);
            }
            return result;
        } catch (NumberFormatException ignored) {
            return null;
        }
    }
}

import java.net.URL
import java.net.URLConnection
import java.security.MessageDigest

plugins {
    id("com.android.application")
}

android {
    buildFeatures {
        buildConfig = true
    }

    signingConfigs {
        create("release") {
            val keystorePath = System.getenv("ANDROID_KEYSTORE_PATH")
            storeFile = if (keystorePath.isNullOrBlank()) {
                file("release-upload-key.jks")
            } else {
                file(keystorePath)
            }
            storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias = System.getenv("ANDROID_KEY_ALIAS")
            keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
        }
    }

    namespace = "dev.stickman.instanthmr"
    compileSdk = 35

    defaultConfig {
        applicationId = "dev.stickman.instanthmr"
        minSdk = 26
        targetSdk = 35
        versionCode = 2
        versionName = "0.3.0"
    }

    buildTypes {
        getByName("release") {
            signingConfig = signingConfigs.getByName("release")
            isMinifyEnabled = false
        }
    }

    sourceSets.getByName("main").assets.srcDir(
        layout.buildDirectory.dir("generated/pose-assets")
    )
}

val poseModelFile = layout.buildDirectory.file(
    "generated/pose-assets/pose_landmarker_lite.task"
)
val downloadPoseLandmarkerModel = tasks.register("downloadPoseLandmarkerModel") {
    outputs.file(poseModelFile)
    doLast {
        val target = poseModelFile.get().asFile
        val expectedSha256 = "59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a"
        fun sha256(file: java.io.File): String {
            val digest = MessageDigest.getInstance("SHA-256")
            file.inputStream().use { input ->
                val buffer = ByteArray(8192)
                while (true) {
                    val count = input.read(buffer)
                    if (count < 0) break
                    digest.update(buffer, 0, count)
                }
            }
            return digest.digest().joinToString("") { byte -> "%02x".format(byte.toInt() and 0xff) }
        }
        target.parentFile.mkdirs()
        if (target.isFile && sha256(target) == expectedSha256) {
            return@doLast
        }
        target.delete()
        val url = URL(
            "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task"
        )
        val connection: URLConnection = url.openConnection()
        connection.connectTimeout = 20000
        connection.readTimeout = 60000
        connection.getInputStream().use { input ->
            target.outputStream().use { output -> input.copyTo(output) }
        }
        val actualSha256 = sha256(target)
        if (actualSha256 != expectedSha256) {
            target.delete()
            throw GradleException(
                "Pose Landmarker model SHA-256 mismatch: $actualSha256"
            )
        }
    }
}

tasks.named("preBuild").configure {
    dependsOn(downloadPoseLandmarkerModel)
}

dependencies {
    val cameraX = "1.4.2"
    implementation("androidx.core:core:1.15.0")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.camera:camera-core:$cameraX")
    implementation("androidx.camera:camera-camera2:$cameraX")
    implementation("androidx.camera:camera-lifecycle:$cameraX")
    implementation("androidx.camera:camera-view:$cameraX")

    // MediaPipe provides a complete on-device 33-landmark pose baseline.
    implementation("com.google.mediapipe:tasks-vision:1.2.3")

    // InstantHMR / ONNX Runtime is intentionally deferred until its model pipeline is ready.

    testImplementation("junit:junit:4.13.2")
}

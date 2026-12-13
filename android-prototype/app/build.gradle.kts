plugins {
    id("com.android.application")
}

android {
    namespace = "dev.stickman.instanthmr"
    compileSdk = 35

    defaultConfig {
        applicationId = "dev.stickman.instanthmr"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "0.1-camera-test"
    }
}

dependencies {
    val cameraX = "1.4.2"
    implementation("androidx.core:core:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.camera:camera-core:$cameraX")
    implementation("androidx.camera:camera-camera2:$cameraX")
    implementation("androidx.camera:camera-lifecycle:$cameraX")
    implementation("androidx.camera:camera-view:$cameraX")

    // Runtime is included now; the InstantHMR model graphs will be added
    // only after their exact inputs/outputs and licence are verified.
    implementation("com.microsoft.onnxruntime:onnxruntime-android:1.32.0")

    testImplementation("junit:junit:4.13.2")
}

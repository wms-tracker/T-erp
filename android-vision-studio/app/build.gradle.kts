import java.util.Properties
import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
}

// Firebase is optional at build time: the google-services and Crashlytics plugins
// fail the build without app/google-services.json, so they are applied only when
// the file exists. Without it the app runs and telemetry stays off.
val hasGoogleServicesJson = file("google-services.json").exists()
if (hasGoogleServicesJson) {
    apply(plugin = "com.google.gms.google-services")
    apply(plugin = "com.google.firebase.crashlytics")
} else {
    logger.warn("app/google-services.json not found: Firebase telemetry is disabled for this build.")
}

// Secrets and per-developer values come from local.properties (git-ignored) or
// from Gradle properties / environment variables in CI. Nothing is hard-coded.
val localProps = Properties().apply {
    val f = rootProject.file("local.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}

fun secret(name: String): String =
    localProps.getProperty(name)
        ?: providers.gradleProperty(name).orNull
        ?: System.getenv(name)
        ?: ""

fun String.asBuildConfigString(): String = "\"" + replace("\\", "\\\\").replace("\"", "\\\"") + "\""

android {
    namespace = "com.visionstudio.app"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.visionstudio.app"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "0.1.0"

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"

        // OAuth 2.0 *Web* client ID from Google Cloud Console (used as serverClientId).
        buildConfigField("String", "WEB_CLIENT_ID", secret("WEB_CLIENT_ID").asBuildConfigString())
        // Your backend that issues passkey (WebAuthn) challenges, e.g. https://api.example.com/
        buildConfigField("String", "API_BASE_URL", secret("API_BASE_URL").asBuildConfigString())
        buildConfigField("boolean", "FIREBASE_CONFIGURED", hasGoogleServicesJson.toString())
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        viewBinding = true
        buildConfig = true
    }

    // .glsl files in assets must stay uncompressed-readable as text; nothing special
    // is required, but keep them out of resource shrinking by living in assets/.
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}

dependencies {
    // AndroidX core + UI
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.appcompat)
    implementation(libs.androidx.activity.ktx)
    implementation(libs.androidx.fragment.ktx)
    implementation(libs.androidx.constraintlayout)
    implementation(libs.androidx.viewpager2)
    implementation(libs.androidx.webkit)
    implementation(libs.material)

    // Architecture
    implementation(libs.androidx.lifecycle.viewmodel.ktx)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.kotlinx.coroutines.play.services)
    implementation(libs.androidx.profileinstaller)

    // Camera + OCR
    implementation(libs.androidx.camera.core)
    implementation(libs.androidx.camera.camera2)
    implementation(libs.androidx.camera.lifecycle)
    implementation(libs.androidx.camera.view)
    implementation(libs.mlkit.text.recognition)

    // Auth: Credential Manager (Google ID + passkeys) and biometrics
    implementation(libs.androidx.credentials)
    implementation(libs.androidx.credentials.play.services.auth)
    implementation(libs.googleid)
    implementation(libs.androidx.biometric)

    // Networking
    implementation(libs.okhttp)
    implementation(libs.okhttp.logging)

    // Firebase telemetry (runtime guarded by Telemetry.isEnabled)
    implementation(platform(libs.firebase.bom))
    implementation(libs.firebase.analytics)
    implementation(libs.firebase.crashlytics)

    testImplementation(libs.junit)
}

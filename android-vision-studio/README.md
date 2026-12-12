# Vision Studio (Android skeleton)

Kotlin + AndroidX app skeleton: OCR with ML Kit, an OpenGL ES 3.0 shader pipeline,
Credential Manager sign-in (Google, passkeys) with biometrics, OkHttp networking and
optional Firebase telemetry. MVVM with `ViewModel` + `StateFlow`, ViewBinding, Material 3,
ViewPager2 tabs and a WebKit help page.

## Structure

```
app/src/main/
├─ AndroidManifest.xml
├─ assets/
│  ├─ shaders/              GLSL ES 3.00 sources, loaded at runtime
│  │  ├─ quad.vert.glsl       shared quad (transform + Y flip)
│  │  ├─ effects.frag.glsl    HSL → 3D LUT → exposure → tone map → OETF (sRGB/PQ/HLG) → alpha
│  │  ├─ blur.frag.glsl       one separable Gaussian pass (run H then V)
│  │  └─ thumbnail.frag.glsl  rounded thumbnail cell with selection ring
│  └─ help/index.html       served by WebViewAssetLoader
├─ baseline-prof.txt        startup rules installed by ProfileInstaller
└─ java/com/visionstudio/app/
   ├─ VisionStudioApp.kt    app singletons (OkHttpClient), telemetry init
   ├─ core/
   │  ├─ network/           HttpClientFactory (logging + timeouts), TimeoutInterceptor, Call.await()
   │  └─ telemetry/         Telemetry: Firebase Analytics + Crashlytics, no-op without config
   ├─ data/
   │  ├─ auth/              AuthRepository (Credential Manager), PasskeyApi, BiometricAuthenticator
   │  └─ ocr/               TextRecognitionManager (Bitmap, Uri, CameraX analyzer)
   ├─ gl/                   ShaderProgram (compile/link/log), EffectRenderer (GLSurfaceView.Renderer),
   │                        Framebuffer, Lut3D (.cube parser + procedural LUT), ThumbnailStripRenderer
   └─ ui/                   one package per screen: Fragment + ViewModel
      ├─ main/  MainActivity, ViewPager2 adapter
      ├─ ocr/   camera + gallery OCR
      ├─ shader/ effect controls + GL surface
      ├─ auth/  sign-in screen
      └─ help/  WebView
```

Data flow: Fragment → ViewModel (exposes `StateFlow`) → repository/manager. Fragments collect
state with `repeatOnLifecycle(STARTED)` and never hold business logic.

### GL pipeline

```
bitmap ─effects.frag─▶ FBO A ─blur H─▶ FBO B ─blur V─▶ screen (letterboxed) + thumbnail strip
```

`ShaderProgram` reads each `.glsl` from `assets/shaders/`, compiles and links it, and on failure
logs the driver info log plus the numbered source to Logcat (tag `ShaderProgram`), then throws
`ShaderException`. `EffectRenderer` catches it and shows the message over the GL view.
The renderer rebuilds every GL object in `onSurfaceCreated`, so a lost EGL context is safe.

## Setup

1. **Tools**: Android Studio (current stable) with Android SDK Platform 36, and JDK 17 or newer.
2. **Gradle wrapper**: `gradlew`, `gradlew.bat` and the wrapper jar are included (Gradle 8.14.3).
   `gradle.properties` already holds two fixes this machine needs:
   - `-Duser.language=en -Duser.country=US` in `org.gradle.jvmargs`. On a Thai-locale Windows the
     JVM uses the Buddhist calendar (year 25xx), and AGP's zip writer then fails in
     `mergeDebugJavaResource` with `VerifyException` (`MsDosDateTimeUtils.packDate`).
   - `android.overridePathCheck=true`, because the repo folder name is Thai (non-ASCII).
   `gradlew.bat` itself cannot start from a Thai path (the batch file passes the jar path
   through the ANSI code page). Use Android Studio, a Gradle install located in an ASCII
   path (run it with this folder as the current directory), or map an ASCII drive:
   `subst V: "<repo folder>"` then `V:\android-vision-studio\gradlew.bat assembleDebug`.
3. **local.properties**: copy `local.properties.example` to `local.properties` and set
   - `WEB_CLIENT_ID`: the *Web application* OAuth client ID from Google Cloud Console.
     It is read into `BuildConfig.WEB_CLIENT_ID`; it is never in source. You also need an
     *Android* OAuth client for package `com.visionstudio.app` with your signing SHA-1.
   - `API_BASE_URL` (optional): your WebAuthn server for passkeys. `PasskeyApi` calls
     `webauthn/authenticate/options` and `webauthn/authenticate/verify`; rename them to match
     your backend. Passkeys also need a Digital Asset Links file on your domain.
   CI can pass the same names as Gradle properties (`-PWEB_CLIENT_ID=…`) or env variables.
4. **Firebase (optional)**: see `app/GOOGLE_SERVICES_PLACEHOLDER.md`. Without
   `app/google-services.json` the build still succeeds and telemetry is off.
5. Build: `assembleDebug` (see step 2). Output: `app/build/outputs/apk/debug/app-debug.apk`.

## Notes and limits

- **Sign-in API**: Google's current recommendation is AndroidX **Credential Manager** for both
  Sign in with Google (`GetSignInWithGoogleOption` / `GetGoogleIdOption`) and passkeys.
  The older `GoogleSignInClient` (play-services-auth) and FIDO2 client (play-services-fido) are
  deprecated for this; they still ship transitively through `credentials-play-services-auth`,
  which backs Credential Manager on Android 13 and lower. Send the Google ID token to your
  backend and verify it there.
- **OCR**: `play-services-mlkit-text-recognition` is the Latin-script model. It does not read
  Thai. Other scripts (Chinese, Japanese, Korean, Devanagari) have their own ML Kit artifacts.
- **HDR**: the PQ/HLG OETFs are computed correctly in the shader, but `GLSurfaceView` presents
  an 8-bit sRGB surface, so on screen HDR output looks flat and washed out. True HDR display
  needs an EGL surface with a BT.2020 PQ/HLG colour space (for example
  `EGL_EXT_gl_colorspace_bt2020_pq`) and a 10-bit config, or writing an Ultra HDR JPEG
  (`Bitmap` + `Gainmap`, API 34+). `MediaRepository` already detects Ultra HDR inputs.
- **Permissions**: the app uses the system Photo Picker, which needs no storage permission.
  The manifest still declares `READ_MEDIA_IMAGES/VIDEO` (API 33+),
  `READ_MEDIA_VISUAL_USER_SELECTED` (API 34+) and `READ_EXTERNAL_STORAGE` (≤ API 32) for
  MediaStore browsing. Remove any you do not use before publishing to Google Play.
- **Versions** are pinned in `gradle/libs.versions.toml` (AGP 8.11, Kotlin 2.2, Gradle 8.14).
  Use Android Studio's AGP Upgrade Assistant to move to newer releases.

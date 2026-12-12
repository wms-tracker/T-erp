# google-services.json goes here

This folder intentionally has **no** `google-services.json`.

1. Firebase console → your project → Add app → Android, package `com.visionstudio.app`.
2. Download `google-services.json` and save it as `app/google-services.json`.
3. Rebuild. The build applies the Google Services and Crashlytics plugins only when the
   file exists, and `BuildConfig.FIREBASE_CONFIGURED` becomes `true`.

The file is listed in `.gitignore`. Do not commit it, and never paste real keys into this repo.

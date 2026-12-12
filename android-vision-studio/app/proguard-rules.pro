# Project-specific R8 rules. Libraries used here (ML Kit, CameraX, Credential Manager,
# OkHttp, Firebase) ship their own consumer rules.

# Credential Manager loads the Play services provider reflectively.
-if class androidx.credentials.CredentialManager
-keep class androidx.credentials.playservices.** { *; }

# Keep readable stack traces in Crashlytics.
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

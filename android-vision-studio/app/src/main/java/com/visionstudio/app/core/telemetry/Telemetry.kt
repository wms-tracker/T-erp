package com.visionstudio.app.core.telemetry

import android.content.Context
import android.os.Bundle
import android.util.Log
import com.google.firebase.FirebaseApp
import com.google.firebase.analytics.FirebaseAnalytics
import com.google.firebase.crashlytics.FirebaseCrashlytics
import com.visionstudio.app.BuildConfig

/**
 * Thin wrapper over Firebase Analytics + Crashlytics. Every call is a no-op when the
 * build had no google-services.json (FirebaseApp never initialises), so the app runs
 * the same with or without Firebase configured.
 */
object Telemetry {
    private const val TAG = "Telemetry"
    private var analytics: FirebaseAnalytics? = null
    private var crashlytics: FirebaseCrashlytics? = null

    val isEnabled: Boolean get() = analytics != null

    fun init(context: Context) {
        if (!BuildConfig.FIREBASE_CONFIGURED || FirebaseApp.getApps(context).isEmpty()) {
            Log.i(TAG, "Firebase not configured; telemetry disabled")
            return
        }
        analytics = FirebaseAnalytics.getInstance(context)
        crashlytics = FirebaseCrashlytics.getInstance().apply {
            setCrashlyticsCollectionEnabled(!BuildConfig.DEBUG)
        }
    }

    fun event(name: String, vararg params: Pair<String, Any?>) {
        val a = analytics ?: return
        val bundle = Bundle()
        params.forEach { (k, v) ->
            when (v) {
                is String -> bundle.putString(k, v)
                is Int -> bundle.putLong(k, v.toLong())
                is Long -> bundle.putLong(k, v)
                is Float -> bundle.putDouble(k, v.toDouble())
                is Double -> bundle.putDouble(k, v)
                is Boolean -> bundle.putString(k, v.toString())
                null -> Unit
                else -> bundle.putString(k, v.toString())
            }
        }
        a.logEvent(name, bundle)
    }

    fun recordError(t: Throwable, message: String? = null) {
        Log.w(TAG, message ?: t.message.orEmpty(), t)
        crashlytics?.let { c ->
            message?.let(c::log)
            c.recordException(t)
        }
    }
}

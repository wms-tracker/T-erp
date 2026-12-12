package com.visionstudio.app

import android.app.Application
import com.visionstudio.app.core.network.HttpClientFactory
import com.visionstudio.app.core.telemetry.Telemetry
import okhttp3.OkHttpClient

/** Application-scoped singletons. A DI framework (Hilt/Koin) can replace this later. */
class VisionStudioApp : Application() {

    val httpClient: OkHttpClient by lazy { HttpClientFactory.create(debug = BuildConfig.DEBUG) }

    override fun onCreate() {
        super.onCreate()
        Telemetry.init(this)
    }
}

package com.visionstudio.app.core.network

import java.util.concurrent.TimeUnit
import okhttp3.Interceptor
import okhttp3.Request
import okhttp3.Response

/**
 * Per-request timeout override. Add the header [HEADER] (milliseconds) to a request and
 * this interceptor applies it to connect/read/write for that call only, then strips the
 * header so it never reaches the server. Requests without it keep the client defaults.
 */
class TimeoutInterceptor : Interceptor {
    override fun intercept(chain: Interceptor.Chain): Response {
        val request = chain.request()
        val override = request.header(HEADER)?.toIntOrNull()?.takeIf { it > 0 }
            ?: return chain.proceed(request)

        val clean = request.newBuilder().removeHeader(HEADER).build()
        return chain
            .withConnectTimeout(override, TimeUnit.MILLISECONDS)
            .withReadTimeout(override, TimeUnit.MILLISECONDS)
            .withWriteTimeout(override, TimeUnit.MILLISECONDS)
            .proceed(clean)
    }

    companion object {
        const val HEADER = "X-Timeout-Ms"
    }
}

fun Request.Builder.timeoutMillis(ms: Int): Request.Builder = header(TimeoutInterceptor.HEADER, ms.toString())

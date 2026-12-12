package com.visionstudio.app.data.auth

import com.visionstudio.app.core.network.await
import com.visionstudio.app.core.network.timeoutMillis
import java.io.IOException
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody

/**
 * Talks to *your* WebAuthn relying-party server. The two endpoints below are placeholders:
 * rename them to match your backend.
 *  - GET  {base}webauthn/authenticate/options -> PublicKeyCredentialRequestOptions JSON
 *  - POST {base}webauthn/authenticate/verify  <- the authenticator response JSON
 */
class PasskeyApi(private val client: OkHttpClient, baseUrl: String) {

    private val base = baseUrl.takeIf { it.isNotBlank() }?.let { if (it.endsWith("/")) it else "$it/" }?.toHttpUrlOrNull()

    val isConfigured: Boolean get() = base != null

    suspend fun fetchAuthenticationOptions(): String {
        val url = requireBase().resolve("webauthn/authenticate/options")!!
        val request = Request.Builder().url(url).get().timeoutMillis(10_000).build()
        return client.newCall(request).await().use { response ->
            if (!response.isSuccessful) throw IOException("Passkey options failed: HTTP ${response.code}")
            response.body?.string() ?: throw IOException("Empty passkey options response")
        }
    }

    /** Returns the server's user id when the assertion verifies. */
    suspend fun verifyAuthentication(responseJson: String): String {
        val url = requireBase().resolve("webauthn/authenticate/verify")!!
        val body = responseJson.toRequestBody("application/json".toMediaType())
        val request = Request.Builder().url(url).post(body).build()
        return client.newCall(request).await().use { response ->
            if (!response.isSuccessful) throw IOException("Passkey verify failed: HTTP ${response.code}")
            response.body?.string().orEmpty()
        }
    }

    private fun requireBase() = base ?: throw IllegalStateException(
        "API_BASE_URL is not set. Add API_BASE_URL=https://your-server/ to local.properties.",
    )
}

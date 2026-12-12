package com.visionstudio.app.data.auth

enum class AuthMethod { GOOGLE, PASSKEY, BIOMETRIC }

data class UserSession(
    val id: String,
    val displayName: String?,
    val method: AuthMethod,
    /** Google ID token. Send it to your backend to verify; never trust it on-device alone. */
    val idToken: String? = null,
)

sealed interface AuthResult {
    data class Success(val session: UserSession) : AuthResult
    data object Cancelled : AuthResult
    data class Failure(val message: String, val cause: Throwable? = null) : AuthResult
}

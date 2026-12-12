package com.visionstudio.app.data.auth

import android.content.Context
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.Fragment
import kotlin.coroutines.resume
import kotlinx.coroutines.suspendCancellableCoroutine

/** Local re-authentication (e.g. app unlock) with a Class 3 biometric. */
class BiometricAuthenticator {

    fun isAvailable(context: Context): Boolean =
        BiometricManager.from(context).canAuthenticate(BIOMETRIC_STRONG) == BiometricManager.BIOMETRIC_SUCCESS

    suspend fun authenticate(
        fragment: Fragment,
        title: String,
        subtitle: String,
        cancelText: String,
    ): AuthResult = suspendCancellableCoroutine { cont ->
        val executor = ContextCompat.getMainExecutor(fragment.requireContext())
        val prompt = BiometricPrompt(fragment, executor, object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                if (cont.isActive) {
                    cont.resume(AuthResult.Success(UserSession("local", null, AuthMethod.BIOMETRIC)))
                }
            }

            override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                if (!cont.isActive) return
                val cancelled = errorCode == BiometricPrompt.ERROR_USER_CANCELED ||
                    errorCode == BiometricPrompt.ERROR_NEGATIVE_BUTTON ||
                    errorCode == BiometricPrompt.ERROR_CANCELED
                cont.resume(if (cancelled) AuthResult.Cancelled else AuthResult.Failure(errString.toString()))
            }
            // onAuthenticationFailed = one bad attempt; the prompt stays open, so nothing to do.
        })
        val info = BiometricPrompt.PromptInfo.Builder()
            .setTitle(title)
            .setSubtitle(subtitle)
            .setNegativeButtonText(cancelText)
            .setAllowedAuthenticators(BIOMETRIC_STRONG)
            .build()
        prompt.authenticate(info)
        cont.invokeOnCancellation { prompt.cancelAuthentication() }
    }
}

package com.visionstudio.app.data.auth

import android.app.Activity
import android.content.Context
import android.util.Log
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetPublicKeyCredentialOption
import androidx.credentials.PublicKeyCredential
import androidx.credentials.exceptions.ClearCredentialException
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.android.libraries.identity.googleid.GoogleIdTokenParsingException
import java.io.IOException

/**
 * Sign-in through AndroidX Credential Manager, which is Google's current recommended API
 * for both "Sign in with Google" and passkeys. It replaces the deprecated GoogleSignInClient
 * (play-services-auth) and the legacy FIDO2 API client (play-services-fido); those Play
 * services libraries are still on the classpath, pulled in by
 * androidx.credentials:credentials-play-services-auth, which backs Credential Manager on
 * Android 13 and lower.
 */
class AuthRepository(
    context: Context,
    private val webClientId: String,
    private val passkeyApi: PasskeyApi,
) {
    private val credentialManager = CredentialManager.create(context.applicationContext)

    val isGoogleConfigured: Boolean get() = webClientId.isNotBlank()

    /** Shows the "Sign in with Google" sheet. [activity] is needed to host the UI. */
    suspend fun signInWithGoogle(activity: Activity): AuthResult {
        if (!isGoogleConfigured) {
            return AuthResult.Failure("WEB_CLIENT_ID is not set. Add it to local.properties and rebuild.")
        }
        val option = GetSignInWithGoogleOption.Builder(webClientId).build()
        val request = GetCredentialRequest.Builder().addCredentialOption(option).build()
        return try {
            val credential = credentialManager.getCredential(activity, request).credential
            if (credential is CustomCredential &&
                credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
            ) {
                val google = GoogleIdTokenCredential.createFrom(credential.data)
                AuthResult.Success(
                    UserSession(
                        id = google.id,
                        displayName = google.displayName,
                        method = AuthMethod.GOOGLE,
                        idToken = google.idToken,
                    ),
                )
            } else {
                AuthResult.Failure("Unexpected credential type: ${credential.type}")
            }
        } catch (e: GetCredentialCancellationException) {
            AuthResult.Cancelled
        } catch (e: GoogleIdTokenParsingException) {
            AuthResult.Failure("Invalid Google ID token", e)
        } catch (e: GetCredentialException) {
            Log.w(TAG, "Google sign-in failed", e)
            AuthResult.Failure(e.message ?: e.type, e)
        }
    }

    /** Fetches a WebAuthn challenge from the server and asks the user for a passkey. */
    suspend fun signInWithPasskey(activity: Activity): AuthResult {
        if (!passkeyApi.isConfigured) {
            return AuthResult.Failure("API_BASE_URL is not set. A WebAuthn server is required for passkeys.")
        }
        return try {
            val requestJson = passkeyApi.fetchAuthenticationOptions()
            val option = GetPublicKeyCredentialOption(requestJson = requestJson)
            val request = GetCredentialRequest.Builder().addCredentialOption(option).build()
            val credential = credentialManager.getCredential(activity, request).credential
            if (credential !is PublicKeyCredential) {
                return AuthResult.Failure("Unexpected credential type: ${credential.type}")
            }
            val userId = passkeyApi.verifyAuthentication(credential.authenticationResponseJson)
            AuthResult.Success(UserSession(id = userId, displayName = null, method = AuthMethod.PASSKEY))
        } catch (e: GetCredentialCancellationException) {
            AuthResult.Cancelled
        } catch (e: NoCredentialException) {
            AuthResult.Failure("No passkey for this app on the device. Create one first.", e)
        } catch (e: GetCredentialException) {
            AuthResult.Failure(e.message ?: e.type, e)
        } catch (e: IOException) {
            AuthResult.Failure("Network error: ${e.message}", e)
        }
    }

    /** Clears the provider's cached sign-in state (call on sign-out). */
    suspend fun signOut() {
        try {
            credentialManager.clearCredentialState(ClearCredentialStateRequest())
        } catch (e: ClearCredentialException) {
            Log.w(TAG, "clearCredentialState failed", e)
        }
    }

    companion object {
        private const val TAG = "AuthRepository"
    }
}

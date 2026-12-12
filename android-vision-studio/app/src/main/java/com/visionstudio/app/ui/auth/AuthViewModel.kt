package com.visionstudio.app.ui.auth

import android.app.Activity
import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.visionstudio.app.BuildConfig
import com.visionstudio.app.VisionStudioApp
import com.visionstudio.app.core.telemetry.Telemetry
import com.visionstudio.app.data.auth.AuthRepository
import com.visionstudio.app.data.auth.AuthResult
import com.visionstudio.app.data.auth.PasskeyApi
import com.visionstudio.app.data.auth.UserSession
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class AuthUiState(
    val session: UserSession? = null,
    val loading: Boolean = false,
    val message: String? = null,
    val googleConfigured: Boolean = false,
    val passkeyConfigured: Boolean = false,
)

class AuthViewModel(app: Application) : AndroidViewModel(app) {

    private val repository = AuthRepository(
        context = app,
        webClientId = BuildConfig.WEB_CLIENT_ID,
        passkeyApi = PasskeyApi((app as VisionStudioApp).httpClient, BuildConfig.API_BASE_URL),
    )
    private val passkeyConfigured = BuildConfig.API_BASE_URL.isNotBlank()

    private val _state = MutableStateFlow(
        AuthUiState(googleConfigured = repository.isGoogleConfigured, passkeyConfigured = passkeyConfigured),
    )
    val state: StateFlow<AuthUiState> = _state.asStateFlow()

    /** [activity] hosts the Credential Manager sheet; it is used for this call only, never stored. */
    fun signInWithGoogle(activity: Activity) = launchSignIn("google") { repository.signInWithGoogle(activity) }

    fun signInWithPasskey(activity: Activity) = launchSignIn("passkey") { repository.signInWithPasskey(activity) }

    fun onBiometricResult(result: AuthResult) = handle(result, "biometric")

    fun signOut() {
        viewModelScope.launch {
            repository.signOut()
            _state.update { it.copy(session = null, message = null) }
        }
    }

    private fun launchSignIn(method: String, block: suspend () -> AuthResult) {
        if (_state.value.loading) return
        viewModelScope.launch {
            _state.update { it.copy(loading = true, message = null) }
            handle(block(), method)
        }
    }

    private fun handle(result: AuthResult, method: String) {
        when (result) {
            is AuthResult.Success -> {
                Telemetry.event("login", "method" to method)
                _state.update { it.copy(session = result.session, loading = false, message = null) }
            }
            AuthResult.Cancelled -> _state.update { it.copy(loading = false) }
            is AuthResult.Failure -> {
                result.cause?.let { Telemetry.recordError(it, "Sign-in failed ($method)") }
                _state.update { it.copy(loading = false, message = result.message) }
            }
        }
    }
}

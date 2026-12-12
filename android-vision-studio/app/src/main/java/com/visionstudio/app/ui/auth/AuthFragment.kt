package com.visionstudio.app.ui.auth

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.core.view.isVisible
import androidx.fragment.app.Fragment
import androidx.fragment.app.viewModels
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import com.visionstudio.app.R
import com.visionstudio.app.data.auth.BiometricAuthenticator
import com.visionstudio.app.databinding.FragmentAuthBinding
import kotlinx.coroutines.launch

class AuthFragment : Fragment() {

    private var _binding: FragmentAuthBinding? = null
    private val binding get() = _binding!!
    private val viewModel: AuthViewModel by viewModels()
    private val biometrics = BiometricAuthenticator()

    override fun onCreateView(inflater: LayoutInflater, container: ViewGroup?, savedInstanceState: Bundle?): View {
        _binding = FragmentAuthBinding.inflate(inflater, container, false)
        return binding.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        binding.btnGoogle.setOnClickListener { viewModel.signInWithGoogle(requireActivity()) }
        binding.btnPasskey.setOnClickListener { viewModel.signInWithPasskey(requireActivity()) }
        binding.btnSignOut.setOnClickListener { viewModel.signOut() }
        binding.btnBiometric.isEnabled = biometrics.isAvailable(requireContext())
        binding.btnBiometric.setOnClickListener {
            viewLifecycleOwner.lifecycleScope.launch {
                val result = biometrics.authenticate(
                    fragment = this@AuthFragment,
                    title = getString(R.string.auth_biometric_title),
                    subtitle = getString(R.string.auth_biometric_subtitle),
                    cancelText = getString(R.string.auth_biometric_cancel),
                )
                viewModel.onBiometricResult(result)
            }
        }

        viewLifecycleOwner.lifecycleScope.launch {
            viewLifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {
                viewModel.state.collect(::render)
            }
        }
    }

    private fun render(state: AuthUiState) {
        binding.progress.isVisible = state.loading
        binding.btnGoogle.isEnabled = !state.loading
        binding.btnPasskey.isEnabled = !state.loading
        binding.btnSignOut.isVisible = state.session != null
        binding.txtStatus.text = when {
            state.message != null -> state.message
            state.session != null -> "Signed in (${state.session.method.name.lowercase()}): " +
                (state.session.displayName ?: state.session.id)
            !state.googleConfigured -> getString(R.string.auth_signed_out) + "\nSet WEB_CLIENT_ID in local.properties to enable Google sign-in."
            else -> getString(R.string.auth_signed_out)
        }
    }

    override fun onDestroyView() {
        _binding = null
        super.onDestroyView()
    }
}

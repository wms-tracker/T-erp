package com.visionstudio.app.ui.ocr

import android.Manifest
import android.content.pm.PackageManager
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.core.content.ContextCompat
import androidx.core.view.isVisible
import androidx.fragment.app.Fragment
import androidx.fragment.app.viewModels
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import com.visionstudio.app.R
import com.visionstudio.app.databinding.FragmentOcrBinding
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import kotlinx.coroutines.launch

class OcrFragment : Fragment() {

    private var _binding: FragmentOcrBinding? = null
    private val binding get() = _binding!!
    private val viewModel: OcrViewModel by viewModels()

    private lateinit var analysisExecutor: ExecutorService
    private var cameraProvider: ProcessCameraProvider? = null

    private val cameraPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) startCamera() else viewModel.reportError(getString(R.string.ocr_camera_denied))
    }

    // The system photo picker needs no storage permission on any Android version.
    private val pickImage = registerForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) viewModel.recognizeImage(uri)
    }

    override fun onCreateView(inflater: LayoutInflater, container: ViewGroup?, savedInstanceState: Bundle?): View {
        _binding = FragmentOcrBinding.inflate(inflater, container, false)
        return binding.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        analysisExecutor = Executors.newSingleThreadExecutor()

        binding.btnCamera.setOnClickListener {
            if (viewModel.state.value.cameraRunning) stopCamera() else ensurePermissionThenStart()
        }
        binding.btnPick.setOnClickListener {
            pickImage.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
        }

        viewLifecycleOwner.lifecycleScope.launch {
            viewLifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {
                viewModel.state.collect(::render)
            }
        }
    }

    private fun render(state: OcrUiState) {
        binding.progress.isVisible = state.busy
        binding.cameraOff.isVisible = !state.cameraRunning
        binding.btnCamera.setText(if (state.cameraRunning) R.string.ocr_stop_camera else R.string.ocr_start_camera)
        binding.txtResult.text = when {
            state.error != null -> state.error
            state.result != null -> state.result.text.ifBlank { getString(R.string.ocr_placeholder) }
            state.busy -> getString(R.string.ocr_busy)
            else -> getString(R.string.ocr_placeholder)
        }
    }

    private fun ensurePermissionThenStart() {
        val granted = ContextCompat.checkSelfPermission(requireContext(), Manifest.permission.CAMERA) ==
            PackageManager.PERMISSION_GRANTED
        if (granted) startCamera() else cameraPermission.launch(Manifest.permission.CAMERA)
    }

    private fun startCamera() {
        val future = ProcessCameraProvider.getInstance(requireContext())
        future.addListener({
            val binding = _binding ?: return@addListener
            val provider = future.get().also { cameraProvider = it }

            val preview = Preview.Builder().build().also {
                it.setSurfaceProvider(binding.preview.surfaceProvider)
            }
            val analysis = ImageAnalysis.Builder()
                .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                .build()
                .also { it.setAnalyzer(analysisExecutor, viewModel.analyzer) }

            try {
                provider.unbindAll()
                provider.bindToLifecycle(viewLifecycleOwner, CameraSelector.DEFAULT_BACK_CAMERA, preview, analysis)
                viewModel.setCameraRunning(true)
            } catch (e: Exception) {
                viewModel.reportError("Camera unavailable: ${e.message}")
            }
        }, ContextCompat.getMainExecutor(requireContext()))
    }

    private fun stopCamera() {
        cameraProvider?.unbindAll()
        viewModel.setCameraRunning(false)
    }

    override fun onDestroyView() {
        cameraProvider?.unbindAll()
        viewModel.setCameraRunning(false)
        analysisExecutor.shutdown()
        _binding = null
        super.onDestroyView()
    }
}

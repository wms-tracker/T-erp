package com.visionstudio.app.ui.ocr

import android.app.Application
import android.net.Uri
import androidx.camera.core.ImageAnalysis
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.visionstudio.app.core.telemetry.Telemetry
import com.visionstudio.app.data.ocr.OcrResult
import com.visionstudio.app.data.ocr.TextRecognitionManager
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class OcrUiState(
    val cameraRunning: Boolean = false,
    val busy: Boolean = false,
    val result: OcrResult? = null,
    val error: String? = null,
)

class OcrViewModel(app: Application) : AndroidViewModel(app) {

    private val ocr = TextRecognitionManager()
    private val _state = MutableStateFlow(OcrUiState())
    val state: StateFlow<OcrUiState> = _state.asStateFlow()

    /** Analyzer handed to CameraX; results flow back into [state]. */
    val analyzer: ImageAnalysis.Analyzer = ocr.cameraAnalyzer(
        onResult = { result -> if (!result.isEmpty) _state.update { it.copy(result = result, error = null) } },
        onError = { e -> _state.update { it.copy(error = e.message) } },
    )

    fun setCameraRunning(running: Boolean) = _state.update { it.copy(cameraRunning = running) }

    fun recognizeImage(uri: Uri) {
        viewModelScope.launch {
            _state.update { it.copy(busy = true, error = null) }
            try {
                val result = ocr.recognize(getApplication(), uri)
                _state.update { it.copy(busy = false, result = result) }
                Telemetry.event("ocr_gallery", "chars" to result.text.length, "blocks" to result.blocks.size)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Telemetry.recordError(e, "OCR from gallery failed")
                _state.update { it.copy(busy = false, error = e.message ?: "OCR failed") }
            }
        }
    }

    fun reportError(message: String) = _state.update { it.copy(error = message) }

    override fun onCleared() {
        ocr.close()
    }
}

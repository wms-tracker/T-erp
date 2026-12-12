package com.visionstudio.app.ui.shader

import android.app.Application
import android.net.Uri
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.visionstudio.app.core.telemetry.Telemetry
import com.visionstudio.app.gl.EffectParams
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class MediaState(
    val items: List<MediaItem> = emptyList(),
    val selected: Int = 0,
    val loading: Boolean = false,
    val error: String? = null,
) {
    val current: MediaItem? get() = items.getOrNull(selected)
}

class ShaderViewModel(app: Application) : AndroidViewModel(app) {

    private val media = MediaRepository(app)

    private val _params = MutableStateFlow(EffectParams())
    val params: StateFlow<EffectParams> = _params.asStateFlow()

    private val _media = MutableStateFlow(MediaState(items = listOf(media.sample())))
    val mediaState: StateFlow<MediaState> = _media.asStateFlow()

    fun updateParams(transform: (EffectParams) -> EffectParams) = _params.update(transform)

    fun select(index: Int) = _media.update {
        if (index in it.items.indices) it.copy(selected = index) else it
    }

    fun addImage(uri: Uri) {
        viewModelScope.launch {
            _media.update { it.copy(loading = true, error = null) }
            try {
                val item = media.load(uri)
                _media.update {
                    val items = (it.items + item).takeLast(MAX_ITEMS)
                    it.copy(items = items, selected = items.lastIndex, loading = false)
                }
                Telemetry.event("shader_image_loaded", "ultra_hdr" to item.hasGainmap)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Telemetry.recordError(e, "Image load failed")
                _media.update { it.copy(loading = false, error = e.message ?: "Cannot load image") }
            }
        }
    }

    companion object {
        private const val MAX_ITEMS = 8
    }
}

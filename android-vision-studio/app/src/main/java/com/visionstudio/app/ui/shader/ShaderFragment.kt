package com.visionstudio.app.ui.shader

import android.annotation.SuppressLint
import android.opengl.GLSurfaceView
import android.os.Bundle
import android.view.LayoutInflater
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.isVisible
import androidx.fragment.app.Fragment
import androidx.fragment.app.viewModels
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import com.google.android.material.chip.Chip
import com.google.android.material.chip.ChipGroup
import com.google.android.material.slider.Slider
import com.visionstudio.app.core.telemetry.Telemetry
import com.visionstudio.app.databinding.FragmentShaderBinding
import com.visionstudio.app.gl.EffectParams
import com.visionstudio.app.gl.EffectRenderer
import com.visionstudio.app.gl.OutputTransfer
import com.visionstudio.app.gl.ShaderException
import com.visionstudio.app.gl.ToneMapOperator
import kotlinx.coroutines.launch

class ShaderFragment : Fragment() {

    private var _binding: FragmentShaderBinding? = null
    private val binding get() = _binding!!
    private val viewModel: ShaderViewModel by viewModels()
    private lateinit var renderer: EffectRenderer

    private val pickImage = registerForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) viewModel.addImage(uri)
    }

    /** One slider per numeric uniform. Defaults in EffectParams must lie inside each range. */
    private class SliderSpec(
        val label: String,
        val from: Float,
        val to: Float,
        val step: Float,
        val get: (EffectParams) -> Float,
        val set: (EffectParams, Float) -> EffectParams,
    )

    private val sliderSpecs = listOf(
        SliderSpec("Hue shift (°)", -180f, 180f, 0f, { it.hueShift }, { p, v -> p.copy(hueShift = v) }),
        SliderSpec("Saturation", -1f, 1f, 0f, { it.saturation }, { p, v -> p.copy(saturation = v) }),
        SliderSpec("Lightness", -1f, 1f, 0f, { it.lightness }, { p, v -> p.copy(lightness = v) }),
        SliderSpec("Alpha", 0f, 1f, 0f, { it.alpha }, { p, v -> p.copy(alpha = v) }),
        SliderSpec("3D LUT strength", 0f, 1f, 0f, { it.lutStrength }, { p, v -> p.copy(lutStrength = v) }),
        SliderSpec("Exposure (EV)", -3f, 3f, 0f, { it.exposure }, { p, v -> p.copy(exposure = v) }),
        SliderSpec("Blur radius (px)", 0f, 32f, 1f, { it.blurRadius.toFloat() }, { p, v -> p.copy(blurRadius = v.toInt()) }),
    )

    override fun onCreateView(inflater: LayoutInflater, container: ViewGroup?, savedInstanceState: Bundle?): View {
        _binding = FragmentShaderBinding.inflate(inflater, container, false)
        return binding.root
    }

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        renderer = EffectRenderer(requireContext().assets) { message ->
            // Called on the GL thread.
            Telemetry.recordError(ShaderException(message), "GL pipeline error")
            _binding?.txtGlError?.post {
                _binding?.txtGlError?.apply { text = message; isVisible = true }
            }
        }
        setUpGlView()
        buildControls()

        binding.btnLoad.setOnClickListener {
            pickImage.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
        }

        viewLifecycleOwner.lifecycleScope.launch {
            viewLifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {
                launch {
                    viewModel.params.collect { params ->
                        renderer.params = params
                        binding.glView.requestRender()
                    }
                }
                launch {
                    viewModel.mediaState.collect { state ->
                        val current = state.current ?: return@collect
                        val thumbs = state.items.map { it.thumbnail }
                        binding.glView.queueEvent {
                            renderer.setSource(current.full)
                            renderer.setThumbnails(thumbs, state.selected)
                        }
                        binding.glView.requestRender()
                        binding.btnLoad.isEnabled = !state.loading
                        state.error?.let { binding.txtGlError.apply { text = it; isVisible = true } }
                    }
                }
            }
        }
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun setUpGlView() = with(binding.glView) {
        setEGLContextClientVersion(3)
        setEGLConfigChooser(8, 8, 8, 8, 0, 0)
        preserveEGLContextOnPause = true
        setRenderer(renderer)
        renderMode = GLSurfaceView.RENDERMODE_WHEN_DIRTY

        setOnTouchListener { v, e ->
            if (e.actionMasked == MotionEvent.ACTION_UP) {
                val index = renderer.thumbnails?.indexAt(e.x, e.y, v.width, v.height) ?: -1
                if (index >= 0) viewModel.select(index)
            }
            true
        }
    }

    private fun buildControls() {
        addChips(binding.groupToneMap, ToneMapOperator.entries.map { it.label }, viewModel.params.value.toneMap.ordinal) { i ->
            viewModel.updateParams { it.copy(toneMap = ToneMapOperator.entries[i]) }
        }
        addChips(binding.groupOetf, OutputTransfer.entries.map { it.label }, viewModel.params.value.outputTransfer.ordinal) { i ->
            viewModel.updateParams { it.copy(outputTransfer = OutputTransfer.entries[i]) }
        }

        val ctx = requireContext()
        val current = viewModel.params.value
        sliderSpecs.forEach { spec ->
            val label = TextView(ctx).apply {
                text = spec.label
                setPadding(0, (8 * resources.displayMetrics.density).toInt(), 0, 0)
            }
            val slider = Slider(ctx).apply {
                valueFrom = spec.from
                valueTo = spec.to
                stepSize = spec.step
                value = spec.get(current).coerceIn(spec.from, spec.to)
                addOnChangeListener { _, value, fromUser ->
                    if (fromUser) viewModel.updateParams { spec.set(it, value) }
                }
            }
            binding.sliders.addView(label)
            binding.sliders.addView(slider)
        }
    }

    private fun addChips(group: ChipGroup, labels: List<String>, checked: Int, onPick: (Int) -> Unit) {
        labels.forEachIndexed { i, text ->
            val chip = Chip(requireContext()).apply {
                id = View.generateViewId()
                this.text = text
                isCheckable = true
                isChecked = i == checked
                setOnClickListener { onPick(i) }
            }
            group.addView(chip)
        }
    }

    override fun onResume() {
        super.onResume()
        binding.glView.onResume()
    }

    override fun onPause() {
        binding.glView.onPause()
        super.onPause()
    }

    override fun onDestroyView() {
        // Destroying the EGL context with the view frees every GL object the renderer made.
        _binding = null
        super.onDestroyView()
    }
}

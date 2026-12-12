package com.visionstudio.app.gl

import android.content.res.AssetManager
import android.graphics.Bitmap
import android.opengl.GLES30
import android.opengl.GLSurfaceView
import android.util.Log
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10

/**
 * GLSurfaceView.Renderer for the effect pipeline (OpenGL ES 3.0):
 *
 *   source bitmap ──effects.frag──▶ FBO A ──blur.frag (H)──▶ FBO B ──blur.frag (V)──▶ screen
 *                                                                     + thumbnail strip
 *
 * Shaders are loaded from the .glsl files in assets/shaders/ and compiled/linked in onSurfaceCreated.
 * Failures are logged by [ShaderProgram] and reported through [onError].
 *
 * Threading: [params] may be written from any thread (it is an immutable snapshot behind
 * @Volatile). Bitmap changes go through [setSource]/[setThumbnails], which the caller must
 * run on the GL thread via GLSurfaceView.queueEvent.
 */
class EffectRenderer(
    private val assets: AssetManager,
    private val onError: (String) -> Unit,
) : GLSurfaceView.Renderer {

    @Volatile var params: EffectParams = EffectParams()

    private var effectProgram: ShaderProgram? = null
    private var blurProgram: ShaderProgram? = null
    private var thumbProgram: ShaderProgram? = null
    private var quad: FullscreenQuad? = null
    var thumbnails: ThumbnailStripRenderer? = null
        private set

    private var lut: Lut3D = Lut3D.tealOrange()
    private var lutTexture = 0

    private var sourceBitmap: Bitmap? = null
    private var sourceTexture = 0
    private var fboA: Framebuffer? = null
    private var fboB: Framebuffer? = null

    private var pendingThumbnails: List<Bitmap> = emptyList()
    private var pendingSelected = 0
    private var surfaceWidth = 0
    private var surfaceHeight = 0
    private var ready = false

    // ---- GL thread API (call through queueEvent) ----

    fun setSource(bitmap: Bitmap) {
        sourceBitmap = bitmap
        GlTextures.delete(sourceTexture)
        sourceTexture = 0
        releaseFramebuffers()
    }

    fun setThumbnails(bitmaps: List<Bitmap>, selected: Int) {
        pendingThumbnails = bitmaps
        pendingSelected = selected
        thumbnails?.let {
            it.setItems(bitmaps)
            it.selectedIndex = selected
            it.layout(surfaceWidth, surfaceHeight)
        }
    }

    fun setLut(newLut: Lut3D) {
        lut = newLut
        GlTextures.delete(lutTexture)
        lutTexture = 0
    }

    // ---- Renderer ----

    override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
        // A new EGL context: every old GL name is invalid, so forget without deleting.
        ready = false
        sourceTexture = 0
        lutTexture = 0
        fboA = null
        fboB = null
        Log.i(TAG, "GL_VERSION=${GLES30.glGetString(GLES30.GL_VERSION)} " +
            "GLSL=${GLES30.glGetString(GLES30.GL_SHADING_LANGUAGE_VERSION)}")

        try {
            effectProgram = ShaderProgram.fromAssets(assets, "quad.vert.glsl", "effects.frag.glsl")
            blurProgram = ShaderProgram.fromAssets(assets, "quad.vert.glsl", "blur.frag.glsl")
            thumbProgram = ShaderProgram.fromAssets(assets, "quad.vert.glsl", "thumbnail.frag.glsl")
        } catch (e: ShaderException) {
            onError(e.message ?: "Shader error")
            return
        }
        val q = FullscreenQuad().also { quad = it }
        thumbnails = ThumbnailStripRenderer(thumbProgram!!, q).apply {
            onContextRecreated()
            setItems(pendingThumbnails)
            selectedIndex = pendingSelected
        }
        GLES30.glDisable(GLES30.GL_DEPTH_TEST)
        ready = !checkGlError("onSurfaceCreated")
    }

    override fun onSurfaceChanged(gl: GL10?, width: Int, height: Int) {
        surfaceWidth = width
        surfaceHeight = height
        thumbnails?.layout(width, height)
    }

    override fun onDrawFrame(gl: GL10?) {
        GLES30.glBindFramebuffer(GLES30.GL_FRAMEBUFFER, 0)
        GLES30.glViewport(0, 0, surfaceWidth, surfaceHeight)
        GLES30.glClearColor(0.106f, 0.106f, 0.122f, 1f)
        GLES30.glClear(GLES30.GL_COLOR_BUFFER_BIT)
        if (!ready) return

        val bitmap = sourceBitmap ?: return
        if (sourceTexture == 0) sourceTexture = GlTextures.fromBitmap(bitmap)
        if (lutTexture == 0) lutTexture = lut.upload()
        if (!ensureFramebuffers(bitmap.width, bitmap.height)) return

        val p = params
        val a = fboA!!
        val b = fboB!!
        val quad = quad!!

        // Pass 1: colour effects -> FBO A
        GLES30.glDisable(GLES30.GL_BLEND)
        a.bind()
        effectProgram!!.run {
            use()
            set4f("uTransform", 1f, 1f, 0f, 0f)
            set1f("uFlipY", 1f) // bitmap rows are top-down
            set1i("uTexture", 0)
            set1i("uLut", 1)
            set1f("uLutSize", lut.size.toFloat())
            set1f("uLutStrength", p.lutStrength)
            set1f("uHueShift", p.hueShift)
            set1f("uSaturation", p.saturation)
            set1f("uLightness", p.lightness)
            set1f("uAlpha", p.alpha)
            set1f("uExposure", p.exposure)
            set1i("uToneMap", p.toneMap.glValue)
            set1i("uOetf", p.outputTransfer.glValue)
        }
        GLES30.glActiveTexture(GLES30.GL_TEXTURE0)
        GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, sourceTexture)
        GLES30.glActiveTexture(GLES30.GL_TEXTURE1)
        GLES30.glBindTexture(GLES30.GL_TEXTURE_3D, lutTexture)
        quad.draw()
        GLES30.glBindTexture(GLES30.GL_TEXTURE_3D, 0)
        GLES30.glActiveTexture(GLES30.GL_TEXTURE0)

        // Pass 2: horizontal blur A -> B
        val blur = blurProgram!!
        blur.use()
        blur.set4f("uTransform", 1f, 1f, 0f, 0f)
        blur.set1f("uFlipY", 0f)
        blur.set1i("uTexture", 0)
        blur.set1i("uRadius", p.blurRadius.coerceIn(0, 32))
        blur.set2f("uTexelSize", 1f / a.width, 1f / a.height)
        b.bind()
        blur.set2f("uDirection", 1f, 0f)
        GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, a.texture)
        quad.draw()

        // Pass 3: vertical blur B -> screen, letterboxed above the thumbnail strip
        GLES30.glBindFramebuffer(GLES30.GL_FRAMEBUFFER, 0)
        val strip = thumbnails?.stripHeightPx ?: 0
        val areaH = (surfaceHeight - strip).coerceAtLeast(1)
        val scale = minOf(surfaceWidth.toFloat() / b.width, areaH.toFloat() / b.height)
        val vw = (b.width * scale).toInt()
        val vh = (b.height * scale).toInt()
        GLES30.glViewport((surfaceWidth - vw) / 2, strip + (areaH - vh) / 2, vw, vh)
        GLES30.glEnable(GLES30.GL_BLEND)
        GLES30.glBlendFunc(GLES30.GL_ONE, GLES30.GL_ONE_MINUS_SRC_ALPHA) // premultiplied
        blur.set2f("uDirection", 0f, 1f)
        GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, b.texture)
        quad.draw()
        GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, 0)

        // Thumbnail strip
        thumbnails?.draw(surfaceWidth)
        GLES30.glDisable(GLES30.GL_BLEND)

        checkGlError("onDrawFrame")
    }

    /** Frees GL objects. Call on the GL thread (queueEvent) before the view is destroyed. */
    fun release() {
        releaseFramebuffers()
        GlTextures.delete(sourceTexture); sourceTexture = 0
        GlTextures.delete(lutTexture); lutTexture = 0
        thumbnails?.release()
        quad?.release(); quad = null
        effectProgram?.release(); effectProgram = null
        blurProgram?.release(); blurProgram = null
        thumbProgram?.release(); thumbProgram = null
        ready = false
    }

    private fun ensureFramebuffers(w: Int, h: Int): Boolean {
        if (fboA?.width == w && fboA?.height == h && fboB != null) return true
        releaseFramebuffers()
        return try {
            fboA = Framebuffer(w, h)
            fboB = Framebuffer(w, h)
            true
        } catch (e: IllegalStateException) {
            Log.e(TAG, "FBO allocation failed", e)
            onError(e.message ?: "FBO allocation failed")
            false
        }
    }

    private fun releaseFramebuffers() {
        fboA?.release(); fboA = null
        fboB?.release(); fboB = null
    }

    companion object {
        private const val TAG = "EffectRenderer"
    }
}

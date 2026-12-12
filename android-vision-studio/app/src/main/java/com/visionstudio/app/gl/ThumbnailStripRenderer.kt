package com.visionstudio.app.gl

import android.graphics.Bitmap
import android.opengl.GLES30

/**
 * Draws a horizontal strip of media thumbnails along the bottom of the surface.
 * Bitmaps are kept on the CPU side so textures can be rebuilt after the EGL
 * context is lost (GLSurfaceView.onPause).
 */
class ThumbnailStripRenderer(
    private val program: ShaderProgram,
    private val quad: FullscreenQuad,
) {
    private data class Entry(val bitmap: Bitmap, var texture: Int = 0)

    private val entries = ArrayList<Entry>()
    var selectedIndex = 0

    /** Strip geometry in surface pixels, recomputed every frame from the surface size. */
    var stripHeightPx = 0
        private set
    private var cellSizePx = 0
    private val paddingPx get() = (cellSizePx * 0.12f).toInt().coerceAtLeast(4)

    fun setItems(bitmaps: List<Bitmap>) {
        entries.forEach { GlTextures.delete(it.texture) }
        entries.clear()
        bitmaps.forEach { entries += Entry(it) }
        selectedIndex = selectedIndex.coerceIn(0, (entries.size - 1).coerceAtLeast(0))
    }

    /** Called from onSurfaceCreated: old texture ids belong to a dead context. */
    fun onContextRecreated() {
        entries.forEach { it.texture = 0 }
    }

    fun layout(surfaceWidth: Int, surfaceHeight: Int) {
        stripHeightPx = if (entries.isEmpty()) 0 else (surfaceHeight * 0.16f).toInt().coerceIn(72, 280)
        cellSizePx = stripHeightPx
        if (cellSizePx > 0 && entries.size * cellSizePx > surfaceWidth) {
            cellSizePx = surfaceWidth / entries.size
        }
    }

    fun draw(surfaceWidth: Int) {
        if (entries.isEmpty() || stripHeightPx == 0) return
        val pad = paddingPx
        val inner = cellSizePx - 2 * pad
        if (inner <= 0) return

        program.use()
        program.set1i("uTexture", 0)
        program.set1f("uFlipY", 1f)
        program.set1f("uCornerRadius", inner * 0.14f)
        program.set3f("uAccent", 0.24f, 0.35f, 1f)
        GLES30.glActiveTexture(GLES30.GL_TEXTURE0)

        val totalWidth = entries.size * cellSizePx
        val startX = ((surfaceWidth - totalWidth) / 2).coerceAtLeast(0)
        val y = (stripHeightPx - cellSizePx) / 2

        entries.forEachIndexed { i, entry ->
            if (entry.texture == 0) entry.texture = GlTextures.fromBitmap(entry.bitmap)
            // Fit the bitmap inside the square cell, preserving aspect.
            val aspect = entry.bitmap.width.toFloat() / entry.bitmap.height
            val w = if (aspect >= 1f) inner else (inner * aspect).toInt()
            val h = if (aspect >= 1f) (inner / aspect).toInt() else inner
            val x0 = startX + i * cellSizePx + pad + (inner - w) / 2
            val y0 = y + pad + (inner - h) / 2

            GLES30.glViewport(x0, y0, w, h)
            program.set4f("uTransform", 1f, 1f, 0f, 0f)
            program.set2f("uCellSize", w.toFloat(), h.toFloat())
            program.set1f("uSelected", if (i == selectedIndex) 1f else 0f)
            GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, entry.texture)
            quad.draw()
        }
        GLES30.glBindTexture(GLES30.GL_TEXTURE_2D, 0)
    }

    /**
     * Maps a touch in view coordinates (origin top-left) to a thumbnail index, or -1.
     * Uses the layout from the last frame; safe to call from the UI thread because it
     * only reads plain ints.
     */
    fun indexAt(x: Float, y: Float, viewWidth: Int, viewHeight: Int): Int {
        val count = entries.size
        if (count == 0 || stripHeightPx == 0 || y < viewHeight - stripHeightPx) return -1
        val totalWidth = count * cellSizePx
        val startX = ((viewWidth - totalWidth) / 2).coerceAtLeast(0)
        val index = ((x - startX) / cellSizePx).toInt()
        return if (x >= startX && index in 0 until count) index else -1
    }

    fun release() {
        entries.forEach { GlTextures.delete(it.texture); it.texture = 0 }
    }
}

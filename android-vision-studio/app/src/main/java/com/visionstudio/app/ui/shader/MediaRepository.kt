package com.visionstudio.app.ui.shader

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.RadialGradient
import android.graphics.Shader
import android.net.Uri
import android.os.Build
import java.io.IOException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

data class MediaItem(
    val id: String,
    val full: Bitmap,
    val thumbnail: Bitmap,
    /** True for Ultra HDR JPEGs (Android 14+ exposes the gain map on the Bitmap). */
    val hasGainmap: Boolean,
)

/** Decodes images for the shader preview: a capped full-size copy plus a small thumbnail. */
class MediaRepository(private val context: Context) {

    suspend fun load(uri: Uri): MediaItem = withContext(Dispatchers.IO) {
        val resolver = context.contentResolver
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        // With inJustDecodeBounds decodeStream returns null by design; only the stream may be missing.
        val stream = resolver.openInputStream(uri) ?: throw IOException("Cannot open $uri")
        stream.use { BitmapFactory.decodeStream(it, null, bounds) }
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw IOException("Not an image: $uri")

        val opts = BitmapFactory.Options().apply {
            inSampleSize = sampleSizeFor(bounds.outWidth, bounds.outHeight, MAX_FULL)
            inPreferredConfig = Bitmap.Config.ARGB_8888
        }
        val decoded = resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, opts) }
            ?: throw IOException("Decode failed for $uri")
        val full = decoded.scaledToFit(MAX_FULL)
        val hasGainmap = Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE && decoded.hasGainmap()
        MediaItem(uri.toString(), full, full.scaledToFit(MAX_THUMB), hasGainmap)
    }

    /** A built-in test card, so the pipeline has something to show before any pick. */
    fun sample(): MediaItem {
        val w = 1280
        val h = 800
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        paint.shader = LinearGradient(0f, 0f, w.toFloat(), h.toFloat(),
            intArrayOf(0xFF0D1B2A.toInt(), 0xFF3D5AFE.toInt(), 0xFFFFB74D.toInt()), null, Shader.TileMode.CLAMP)
        canvas.drawRect(0f, 0f, w.toFloat(), h.toFloat(), paint)
        paint.shader = RadialGradient(w * 0.7f, h * 0.4f, h * 0.35f,
            0xFFFFFFFF.toInt(), 0x00FFFFFF, Shader.TileMode.CLAMP)
        canvas.drawCircle(w * 0.7f, h * 0.4f, h * 0.35f, paint)
        paint.shader = null
        val swatches = intArrayOf(0xFFE53935.toInt(), 0xFF43A047.toInt(), 0xFF1E88E5.toInt(),
            0xFFFDD835.toInt(), 0xFF8E24AA.toInt(), 0xFF00ACC1.toInt())
        val sw = w / (swatches.size * 2f)
        swatches.forEachIndexed { i, c ->
            paint.color = c
            canvas.drawRect(sw * (1 + 2 * i) - sw / 2, h * 0.78f, sw * (1 + 2 * i) + sw / 2, h * 0.92f, paint)
        }
        return MediaItem("sample", bmp, bmp.scaledToFit(MAX_THUMB), hasGainmap = false)
    }

    private fun sampleSizeFor(w: Int, h: Int, max: Int): Int {
        var sample = 1
        while (w / (sample * 2) >= max || h / (sample * 2) >= max) sample *= 2
        return sample
    }

    private fun Bitmap.scaledToFit(max: Int): Bitmap {
        val scale = max.toFloat() / maxOf(width, height)
        if (scale >= 1f) return this
        return Bitmap.createScaledBitmap(this, (width * scale).toInt().coerceAtLeast(1),
            (height * scale).toInt().coerceAtLeast(1), true)
    }

    companion object {
        private const val MAX_FULL = 2048
        private const val MAX_THUMB = 256
    }
}

package com.visionstudio.app.gl

import android.opengl.GLES30
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.pow

/**
 * A 3D colour lookup table: [size]^3 RGB entries, red varying fastest
 * (the same order as the .cube format and as GL_TEXTURE_3D expects).
 */
class Lut3D(val size: Int, val data: FloatArray) {
    init {
        require(data.size == size * size * size * 3) { "LUT data must hold size^3 * 3 floats" }
    }

    /** Uploads to a GL_TEXTURE_3D (RGB16F, filterable in ES 3.0). Call on the GL thread. */
    fun upload(): Int {
        val ids = IntArray(1)
        GLES30.glGenTextures(1, ids, 0)
        GLES30.glBindTexture(GLES30.GL_TEXTURE_3D, ids[0])
        GlTextures.setLinearClamp(GLES30.GL_TEXTURE_3D)
        val buffer = ByteBuffer.allocateDirect(data.size * 4).order(ByteOrder.nativeOrder())
            .asFloatBuffer().put(data).also { it.position(0) }
        GLES30.glPixelStorei(GLES30.GL_UNPACK_ALIGNMENT, 1)
        GLES30.glTexImage3D(
            GLES30.GL_TEXTURE_3D, 0, GLES30.GL_RGB16F, size, size, size, 0,
            GLES30.GL_RGB, GLES30.GL_FLOAT, buffer,
        )
        GLES30.glPixelStorei(GLES30.GL_UNPACK_ALIGNMENT, 4)
        GLES30.glBindTexture(GLES30.GL_TEXTURE_3D, 0)
        checkGlError("glTexImage3D LUT $size")
        return ids[0]
    }

    companion object {
        /** A procedural "warm highlights, cool shadows" grade so the app works with no asset. */
        fun tealOrange(size: Int = 17): Lut3D {
            val out = FloatArray(size * size * size * 3)
            var i = 0
            for (b in 0 until size) for (g in 0 until size) for (r in 0 until size) {
                val rf = r / (size - 1f)
                val gf = g / (size - 1f)
                val bf = b / (size - 1f)
                val luma = 0.2126f * rf + 0.7152f * gf + 0.0722f * bf
                val shadow = (1f - luma).pow(2)
                val highlight = luma.pow(2)
                // gentle S-curve for contrast
                fun curve(x: Float) = x * x * (3f - 2f * x) * 0.35f + x * 0.65f
                out[i++] = (curve(rf) + 0.06f * highlight - 0.03f * shadow).coerceIn(0f, 1f)
                out[i++] = (curve(gf) + 0.02f * highlight + 0.01f * shadow).coerceIn(0f, 1f)
                out[i++] = (curve(bf) - 0.05f * highlight + 0.06f * shadow).coerceIn(0f, 1f)
            }
            return Lut3D(size, out)
        }

        /** Parses an Adobe/Resolve .cube file (LUT_3D_SIZE, optional DOMAIN_MIN/MAX of 0..1). */
        fun parseCube(text: String): Lut3D {
            var size = 0
            val values = ArrayList<Float>()
            text.lineSequence()
                .map { it.trim() }
                .filter { it.isNotEmpty() && !it.startsWith("#") }
                .forEach { line ->
                    when {
                        line.startsWith("LUT_3D_SIZE") -> size = line.substringAfter("LUT_3D_SIZE").trim().toInt()
                        line.first().isLetter() -> Unit // TITLE, DOMAIN_MIN, DOMAIN_MAX, LUT_1D_SIZE...
                        else -> line.split(Regex("\\s+")).take(3).forEach { values += it.toFloat() }
                    }
                }
            require(size in 2..65) { "Unsupported or missing LUT_3D_SIZE: $size" }
            return Lut3D(size, values.toFloatArray())
        }
    }
}

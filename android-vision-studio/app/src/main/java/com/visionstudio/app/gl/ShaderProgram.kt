package com.visionstudio.app.gl

import android.content.res.AssetManager
import android.opengl.GLES30
import android.util.Log

class ShaderException(message: String) : RuntimeException(message)

/**
 * A linked GLSL program built from two source files in assets/shaders/.
 * Compile and link failures are logged with the driver's info log and the
 * numbered source, then thrown as [ShaderException] so the caller can surface them.
 * Must be created and used on the GL thread.
 */
class ShaderProgram private constructor(val id: Int, private val name: String) {

    private val uniformCache = HashMap<String, Int>()

    fun use() = GLES30.glUseProgram(id)

    fun uniform(name: String): Int = uniformCache.getOrPut(name) {
        GLES30.glGetUniformLocation(id, name).also {
            if (it < 0) Log.w(TAG, "[${this.name}] uniform '$name' not found (unused or optimised out)")
        }
    }

    fun set1i(name: String, v: Int) = GLES30.glUniform1i(uniform(name), v)
    fun set1f(name: String, v: Float) = GLES30.glUniform1f(uniform(name), v)
    fun set2f(name: String, x: Float, y: Float) = GLES30.glUniform2f(uniform(name), x, y)
    fun set3f(name: String, x: Float, y: Float, z: Float) = GLES30.glUniform3f(uniform(name), x, y, z)
    fun set4f(name: String, x: Float, y: Float, z: Float, w: Float) = GLES30.glUniform4f(uniform(name), x, y, z, w)

    fun release() {
        GLES30.glDeleteProgram(id)
        uniformCache.clear()
    }

    companion object {
        private const val TAG = "ShaderProgram"
        private const val DIR = "shaders"

        fun fromAssets(assets: AssetManager, vertexFile: String, fragmentFile: String): ShaderProgram {
            val vs = readAsset(assets, vertexFile)
            val fs = readAsset(assets, fragmentFile)
            return build("$vertexFile + $fragmentFile", vs, vertexFile, fs, fragmentFile)
        }

        fun build(
            programName: String,
            vertexSrc: String,
            vertexName: String,
            fragmentSrc: String,
            fragmentName: String,
        ): ShaderProgram {
            val vertex = compile(GLES30.GL_VERTEX_SHADER, vertexSrc, vertexName)
            val fragment = try {
                compile(GLES30.GL_FRAGMENT_SHADER, fragmentSrc, fragmentName)
            } catch (e: ShaderException) {
                GLES30.glDeleteShader(vertex)
                throw e
            }

            val program = GLES30.glCreateProgram()
            if (program == 0) throw ShaderException("glCreateProgram failed for $programName (no GL context?)")
            GLES30.glAttachShader(program, vertex)
            GLES30.glAttachShader(program, fragment)
            GLES30.glLinkProgram(program)

            // Shaders can be flagged for deletion once linked; the program keeps them alive.
            GLES30.glDeleteShader(vertex)
            GLES30.glDeleteShader(fragment)

            val status = IntArray(1)
            GLES30.glGetProgramiv(program, GLES30.GL_LINK_STATUS, status, 0)
            if (status[0] != GLES30.GL_TRUE) {
                val log = GLES30.glGetProgramInfoLog(program)
                GLES30.glDeleteProgram(program)
                Log.e(TAG, "Link failed for $programName:\n$log")
                throw ShaderException("Link failed for $programName: ${log.trim()}")
            }
            Log.d(TAG, "Linked $programName (id=$program)")
            return ShaderProgram(program, programName)
        }

        private fun compile(type: Int, source: String, fileName: String): Int {
            val shader = GLES30.glCreateShader(type)
            if (shader == 0) throw ShaderException("glCreateShader failed for $fileName (no GL context?)")
            GLES30.glShaderSource(shader, source)
            GLES30.glCompileShader(shader)

            val status = IntArray(1)
            GLES30.glGetShaderiv(shader, GLES30.GL_COMPILE_STATUS, status, 0)
            if (status[0] != GLES30.GL_TRUE) {
                val log = GLES30.glGetShaderInfoLog(shader)
                GLES30.glDeleteShader(shader)
                Log.e(TAG, "Compile failed for $fileName:\n$log\n--- source ---\n${numbered(source)}")
                throw ShaderException("Compile failed for $fileName: ${log.trim()}")
            }
            return shader
        }

        private fun readAsset(assets: AssetManager, file: String): String =
            try {
                assets.open("$DIR/$file").bufferedReader().use { it.readText() }
            } catch (e: java.io.IOException) {
                Log.e(TAG, "Cannot read shader asset $DIR/$file", e)
                throw ShaderException("Missing shader asset $DIR/$file")
            }

        private fun numbered(src: String): String =
            src.lineSequence().mapIndexed { i, line -> "%4d  %s".format(i + 1, line) }.joinToString("\n")
    }
}

/** Logs any pending GL error with a label; returns true if one was found. */
fun checkGlError(label: String): Boolean {
    var found = false
    while (true) {
        val err = GLES30.glGetError()
        if (err == GLES30.GL_NO_ERROR) break
        Log.e("GL", "$label: glError 0x${Integer.toHexString(err)}")
        found = true
    }
    return found
}

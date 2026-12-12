package com.visionstudio.app.data.ocr

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Rect
import android.net.Uri
import android.os.SystemClock
import androidx.annotation.OptIn
import androidx.camera.core.ExperimentalGetImage
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.Text
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.TextRecognizer
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import java.io.Closeable
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withContext

data class OcrLine(val text: String, val boundingBox: Rect?, val confidence: Float?)
data class OcrBlock(val text: String, val boundingBox: Rect?, val lines: List<OcrLine>)
data class OcrResult(
    val text: String,
    val blocks: List<OcrBlock>,
    val imageWidth: Int,
    val imageHeight: Int,
    val source: Source,
) {
    enum class Source { CAMERA, GALLERY, BITMAP }
    val isEmpty: Boolean get() = text.isBlank()
}

/**
 * Wraps ML Kit Text Recognition v2 (Latin script, bundled via Google Play services:
 * com.google.android.gms:play-services-mlkit-text-recognition).
 *
 * - [recognize] for a Bitmap or a content Uri (gallery / photo picker).
 * - [cameraAnalyzer] for CameraX ImageAnalysis frames, throttled to [minFrameIntervalMs].
 *
 * Call [close] when the owner is destroyed to free the native recogniser.
 */
class TextRecognitionManager(
    private val recognizer: TextRecognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS),
    private val minFrameIntervalMs: Long = 500L,
) : Closeable {

    suspend fun recognize(bitmap: Bitmap, rotationDegrees: Int = 0): OcrResult {
        val image = InputImage.fromBitmap(bitmap, rotationDegrees)
        return process(image, OcrResult.Source.BITMAP)
    }

    /** Reads an image from a content/file Uri. Decoding happens off the main thread. */
    suspend fun recognize(context: Context, uri: Uri): OcrResult {
        val image = withContext(Dispatchers.IO) { InputImage.fromFilePath(context, uri) }
        return process(image, OcrResult.Source.GALLERY)
    }

    private suspend fun process(image: InputImage, source: OcrResult.Source): OcrResult {
        val text = recognizer.process(image).await()
        return text.toResult(image.width, image.height, source)
    }

    /**
     * An analyzer for CameraX. Use with STRATEGY_KEEP_ONLY_LATEST: each frame is closed
     * only after ML Kit finishes, so CameraX never queues stale frames behind a slow one.
     * Callbacks run on the ML Kit callback thread (main by default).
     */
    fun cameraAnalyzer(
        onResult: (OcrResult) -> Unit,
        onError: (Exception) -> Unit,
    ): ImageAnalysis.Analyzer = object : ImageAnalysis.Analyzer {
        private var lastRunAt = 0L

        @OptIn(ExperimentalGetImage::class)
        override fun analyze(imageProxy: ImageProxy) {
            val now = SystemClock.elapsedRealtime()
            val mediaImage = imageProxy.image
            if (mediaImage == null || now - lastRunAt < minFrameIntervalMs) {
                imageProxy.close()
                return
            }
            lastRunAt = now
            val rotation = imageProxy.imageInfo.rotationDegrees
            val image = InputImage.fromMediaImage(mediaImage, rotation)
            // Report dimensions in the upright orientation the user sees.
            val (w, h) = if (rotation % 180 == 0) imageProxy.width to imageProxy.height
            else imageProxy.height to imageProxy.width

            recognizer.process(image)
                .addOnSuccessListener { onResult(it.toResult(w, h, OcrResult.Source.CAMERA)) }
                .addOnFailureListener { onError(it) }
                .addOnCompleteListener { imageProxy.close() }
        }
    }

    override fun close() = recognizer.close()

    private fun Text.toResult(w: Int, h: Int, source: OcrResult.Source) = OcrResult(
        text = text,
        blocks = textBlocks.map { block ->
            OcrBlock(
                text = block.text,
                boundingBox = block.boundingBox,
                lines = block.lines.map { OcrLine(it.text, it.boundingBox, it.confidence) },
            )
        },
        imageWidth = w,
        imageHeight = h,
        source = source,
    )
}

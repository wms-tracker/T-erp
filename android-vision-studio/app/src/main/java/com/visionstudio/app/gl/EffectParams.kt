package com.visionstudio.app.gl

enum class ToneMapOperator(val glValue: Int, val label: String) {
    NONE(0, "None"), REINHARD(1, "Reinhard"), ACES(2, "ACES")
}

/** Output transfer function. PQ and HLG are the BT.2100 HDR curves used by Ultra HDR / HDR10. */
enum class OutputTransfer(val glValue: Int, val label: String) {
    SRGB(0, "SDR sRGB"), PQ(1, "HDR PQ"), HLG(2, "HDR HLG")
}

/** Immutable snapshot of every uniform the effect pipeline needs. */
data class EffectParams(
    val hueShift: Float = 0f,        // degrees
    val saturation: Float = 0f,      // -1..1
    val lightness: Float = 0f,       // -1..1
    val alpha: Float = 1f,           // 0..1
    val lutStrength: Float = 0.6f,   // 0..1
    val exposure: Float = 0f,        // EV
    val blurRadius: Int = 0,         // taps per side, 0..32
    val toneMap: ToneMapOperator = ToneMapOperator.ACES,
    val outputTransfer: OutputTransfer = OutputTransfer.SRGB,
)

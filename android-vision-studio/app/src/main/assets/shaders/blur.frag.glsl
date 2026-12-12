#version 300 es
// One pass of a separable Gaussian blur. Run twice: uDirection = (1,0) then (0,1).
// Input and output are premultiplied alpha, so edges do not pick up dark fringes.
precision mediump float;

in vec2 vTexCoord;
out vec4 fragColor;

uniform sampler2D uTexture;
uniform vec2 uTexelSize;   // 1.0 / texture size
uniform vec2 uDirection;   // (1,0) horizontal, (0,1) vertical
uniform int uRadius;       // 0..MAX_RADIUS taps each side

const int MAX_RADIUS = 32;

void main() {
    if (uRadius <= 0) {
        fragColor = texture(uTexture, vTexCoord);
        return;
    }
    float sigma = max(float(uRadius) / 2.0, 1.0);
    float twoSigma2 = 2.0 * sigma * sigma;
    vec2 stepUv = uDirection * uTexelSize;

    vec4 sum = vec4(0.0);
    float weightSum = 0.0;
    for (int i = -MAX_RADIUS; i <= MAX_RADIUS; ++i) {
        if (i < -uRadius || i > uRadius) continue;
        float fi = float(i);
        float w = exp(-(fi * fi) / twoSigma2);
        sum += texture(uTexture, vTexCoord + stepUv * fi) * w;
        weightSum += w;
    }
    fragColor = sum / weightSum;
}

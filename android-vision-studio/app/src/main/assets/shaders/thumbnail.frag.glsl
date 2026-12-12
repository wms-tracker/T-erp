#version 300 es
// Media thumbnail cell: rounded corners plus a highlight ring on the selected item.
precision mediump float;

in vec2 vTexCoord;
out vec4 fragColor;

uniform sampler2D uTexture;
uniform vec2 uCellSize;      // cell size in pixels, for pixel-accurate corners
uniform float uCornerRadius; // pixels
uniform float uSelected;     // 0.0 or 1.0
uniform vec3 uAccent;        // highlight colour

float roundedBoxSdf(vec2 p, vec2 halfSize, float r) {
    vec2 q = abs(p) - halfSize + r;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

void main() {
    vec2 px = (vTexCoord - 0.5) * uCellSize;
    float d = roundedBoxSdf(px, uCellSize * 0.5, uCornerRadius);
    float inside = 1.0 - smoothstep(-1.0, 0.0, d);

    vec4 c = texture(uTexture, vTexCoord);
    vec3 rgb = c.rgb;
    float ring = uSelected * (1.0 - smoothstep(0.0, 1.0, abs(d + 3.0) - 1.5));
    rgb = mix(rgb, uAccent, ring);

    float a = inside * max(c.a, ring);
    fragColor = vec4(rgb * a, a);
}

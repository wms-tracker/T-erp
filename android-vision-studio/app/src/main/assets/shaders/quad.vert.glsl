#version 300 es
// Shared full-screen / sub-rect quad.
// uTransform.xy = scale, uTransform.zw = offset (both in NDC). Identity: (1,1,0,0).
// uFlipY = 1.0 when sampling an Android Bitmap texture (row 0 is the top of the image).

layout(location = 0) in vec2 aPosition;   // -1..1
layout(location = 1) in vec2 aTexCoord;   //  0..1

uniform vec4 uTransform;
uniform float uFlipY;

out vec2 vTexCoord;

void main() {
    vTexCoord = vec2(aTexCoord.x, mix(aTexCoord.y, 1.0 - aTexCoord.y, uFlipY));
    gl_Position = vec4(aPosition * uTransform.xy + uTransform.zw, 0.0, 1.0);
}

#version 300 es
// Colour pipeline, in order:
//   sRGB decode -> HSL adjust -> 3D LUT grade -> exposure -> tone map -> OETF encode -> alpha scale
// Output is premultiplied alpha.
precision highp float;
precision highp sampler3D;

in vec2 vTexCoord;
out vec4 fragColor;

uniform sampler2D uTexture;
uniform sampler3D uLut;
uniform float uLutSize;       // e.g. 17.0, 33.0
uniform float uLutStrength;   // 0..1

uniform float uHueShift;      // degrees, -180..180
uniform float uSaturation;    // -1..1 (0 = unchanged)
uniform float uLightness;     // -1..1 (0 = unchanged)
uniform float uAlpha;         // 0..1
uniform float uExposure;      // EV stops

uniform int uToneMap;         // 0 = none (clip), 1 = Reinhard, 2 = ACES filmic (Narkowicz fit)
uniform int uOetf;            // 0 = sRGB (SDR), 1 = PQ / ST 2084 (HDR10), 2 = HLG (BT.2100)

// ---------- transfer functions ----------
vec3 srgbToLinear(vec3 c) {
    vec3 lo = c / 12.92;
    vec3 hi = pow((c + 0.055) / 1.055, vec3(2.4));
    return mix(lo, hi, step(vec3(0.04045), c));
}

vec3 linearToSrgb(vec3 c) {
    c = clamp(c, 0.0, 1.0);
    vec3 lo = c * 12.92;
    vec3 hi = 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055;
    return mix(lo, hi, step(vec3(0.0031308), c));
}

// SMPTE ST 2084 inverse EOTF. Input: absolute luminance / 10000 nits.
vec3 pqOetf(vec3 y) {
    const float m1 = 2610.0 / 16384.0;
    const float m2 = 2523.0 / 4096.0 * 128.0;
    const float c1 = 3424.0 / 4096.0;
    const float c2 = 2413.0 / 4096.0 * 32.0;
    const float c3 = 2392.0 / 4096.0 * 32.0;
    vec3 ym = pow(clamp(y, 0.0, 1.0), vec3(m1));
    return pow((c1 + c2 * ym) / (1.0 + c3 * ym), vec3(m2));
}

// ARIB STD-B67 / BT.2100 HLG OETF. Input: normalised scene light 0..1.
vec3 hlgOetf(vec3 e) {
    const float a = 0.17883277;
    const float b = 0.28466892;
    const float c = 0.55991073;
    e = clamp(e, 0.0, 1.0);
    vec3 lo = sqrt(3.0 * e);
    vec3 hi = a * log(max(12.0 * e - b, 1e-6)) + c;
    return mix(lo, hi, step(vec3(1.0 / 12.0), e));
}

// SDR reference white (linear 1.0) placement per BT.2408:
//   PQ  -> 203 cd/m2   HLG -> 75% signal (scene light ~0.2642)
const float kPqRefWhite = 203.0 / 10000.0;
const float kHlgRefWhite = 0.2642;

vec3 encodeOutput(vec3 linearRgb) {
    if (uOetf == 1) return pqOetf(linearRgb * kPqRefWhite);
    if (uOetf == 2) return hlgOetf(linearRgb * kHlgRefWhite);
    return linearToSrgb(linearRgb);
}

// ---------- tone mapping ----------
// Narkowicz's ACES fit, made for scene-linear HDR. Used as-is on an SDR photo it crushes
// shadows (sRGB 0.10 -> 0.05) and caps white at 0.91, so the picture looks too dark.
// Two corrections:
//  * divide by the curve's value at kAcesWhite, so linear 2.0 (white + 1 EV) reaches 1.0
//    and highlights still roll off when exposure is raised;
//  * blend back to the identity below mid-grey (0.18), removing the toe.
vec3 acesFit(vec3 x) {
    const float a = 2.51; const float b = 0.03;
    const float cc = 2.43; const float d = 0.59; const float e = 0.14;
    return (x * (a * x + b)) / (x * (cc * x + d) + e);
}

const float kAcesWhite = 2.0;

vec3 acesSdr(vec3 c) {
    vec3 shoulder = min(acesFit(c) / acesFit(vec3(kAcesWhite)), vec3(1.0));
    vec3 t = smoothstep(vec3(0.0), vec3(0.18), c);
    return mix(c, shoulder, t);
}

vec3 toneMap(vec3 c) {
    if (uToneMap == 1) {
        return c / (1.0 + c);
    } else if (uToneMap == 2) {
        return clamp(acesSdr(max(c, 0.0)), 0.0, 1.0);
    }
    // HDR outputs keep highlights above 1.0; SDR clips in linearToSrgb.
    return c;
}

// ---------- HSL ----------
vec3 rgbToHsl(vec3 c) {
    float maxC = max(c.r, max(c.g, c.b));
    float minC = min(c.r, min(c.g, c.b));
    float l = (maxC + minC) * 0.5;
    float d = maxC - minC;
    if (d < 1e-5) return vec3(0.0, 0.0, l);
    float s = l > 0.5 ? d / (2.0 - maxC - minC) : d / (maxC + minC);
    float h;
    if (maxC == c.r)      h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
    else if (maxC == c.g) h = (c.b - c.r) / d + 2.0;
    else                  h = (c.r - c.g) / d + 4.0;
    return vec3(h / 6.0, s, l);
}

float hueToRgb(float p, float q, float t) {
    t = fract(t);
    if (t < 1.0 / 6.0) return p + (q - p) * 6.0 * t;
    if (t < 0.5)       return q;
    if (t < 2.0 / 3.0) return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
    return p;
}

vec3 hslToRgb(vec3 hsl) {
    if (hsl.y < 1e-5) return vec3(hsl.z);
    float q = hsl.z < 0.5 ? hsl.z * (1.0 + hsl.y) : hsl.z + hsl.y - hsl.z * hsl.y;
    float p = 2.0 * hsl.z - q;
    return vec3(hueToRgb(p, q, hsl.x + 1.0 / 3.0),
                hueToRgb(p, q, hsl.x),
                hueToRgb(p, q, hsl.x - 1.0 / 3.0));
}

vec3 adjustHsl(vec3 srgb) {
    vec3 hsl = rgbToHsl(srgb);
    hsl.x = fract(hsl.x + uHueShift / 360.0);
    hsl.y = clamp(hsl.y * (1.0 + uSaturation), 0.0, 1.0);
    hsl.z = clamp(hsl.z + uLightness * 0.5, 0.0, 1.0);
    return hslToRgb(hsl);
}

// ---------- 3D LUT (input/output in display-referred sRGB) ----------
vec3 applyLut(vec3 srgb) {
    // Sample texel centres so 0.0 and 1.0 hit the first/last lattice points.
    vec3 coord = clamp(srgb, 0.0, 1.0) * ((uLutSize - 1.0) / uLutSize) + 0.5 / uLutSize;
    vec3 graded = texture(uLut, coord).rgb;
    return mix(srgb, graded, uLutStrength);
}

void main() {
    vec4 src = texture(uTexture, vTexCoord);
    // Bitmaps are uploaded non-premultiplied by GLUtils; colour work is done on straight RGB.
    vec3 srgb = src.rgb;

    srgb = adjustHsl(srgb);
    srgb = applyLut(srgb);

    vec3 lin = srgbToLinear(srgb) * exp2(uExposure);
    lin = toneMap(lin);

    vec3 encoded = encodeOutput(lin);
    float a = src.a * uAlpha;
    fragColor = vec4(encoded * a, a);
}

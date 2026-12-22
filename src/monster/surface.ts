// Normal and roughness maps, made from the paint itself. The drawings were lit from above, so
// brighter paint is taken to stand higher: broad folds and fine fibres are measured separately.
// Red and green hold the slope, blue the roughness, alpha how deep a crevice is (1 is open).
export const surfaceShader = /* glsl */ `
varying vec2 at;
uniform sampler2D from;
uniform vec2 texel;
uniform float relief;
float height(vec2 p) { return sqrt(dot(texture2D(from, p).rgb, vec3(.3, .55, .15))); }
vec2 slope(float r) {
  vec2 d = texel * r;
  float a = height(at + vec2(-d.x, d.y)), b = height(at + vec2(0., d.y)), c = height(at + d);
  float e = height(at - vec2(d.x, 0.)), f = height(at + vec2(d.x, 0.));
  float g = height(at - d), h = height(at - vec2(0., d.y)), i = height(at + vec2(d.x, -d.y));
  return vec2(c + 2. * f + i - a - 2. * e - g, a + 2. * b + c - g - 2. * h - i) * .25;
}
void main() {
  vec2 s = (slope(1.) * 1.1 + slope(2.5) * .8 + slope(6.) * .4) * relief;
  s /= 1. + length(s);
  float here = height(at), around = 0.;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * .7854;
    around += height(at + vec2(cos(a), sin(a)) * texel * (i % 2 == 0 ? 5. : 9.)) / 8.;
  }
  float crevice = clamp(1. - (around - here) * 2.6, .45, 1.);
  // Worn, raised paint is smoother than what collects between it.
  float rough = clamp(.62 - (here - around) * 1.4 + length(s) * .35, 0., 1.);
  gl_FragColor = vec4(s * .5 + .5, rough, crevice);
}`;

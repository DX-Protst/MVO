#version 300 es
precision highp float;

uniform sampler2D scene;
uniform vec2 viewport;
uniform float density;
uniform float night;
uniform vec4 rect; // top left and size in CSS pixels
uniform vec2 light;
uniform float lift;
uniform int material; // 0 header, 1 new, 2 open, 3 recents
out vec4 pixel;

void main() {
  vec2 point = vec2(gl_FragCoord.x, viewport.y - gl_FragCoord.y) / density;
  vec2 halfSize = rect.zw * .5;
  vec2 local = point - rect.xy - halfSize;
  bool panel = material == 3;
  float radius = panel ? 28. : halfSize.y;

  // Signed distance to the rounded rectangle and its outward screen normal.
  vec2 q = abs(local) - halfSize + radius;
  float depth = radius - (length(max(q, 0.)) + min(max(q.x, q.y), 0.));
  if (depth < -.6) discard;
  vec2 axis = q.x > q.y ? vec2(1., 0.) : vec2(0., 1.);
  vec2 outward = sign(local) * (max(q.x, q.y) > 0. ? normalize(max(q, 0.)) : axis);

  // A convex bevel surrounds a flat pane. Trace an air-to-glass ray to
  // the photograph, keeping the entire optical model in logical pixels.
  float bevel = panel ? 9. : 6. + lift * 1.5;
  float slope = pow(clamp(1. - depth / bevel, 0., 1.), 2.);
  vec3 normal = vec3(outward * slope, sqrt(1. - slope * slope));
  vec3 ray = refract(vec3(0., 0., -1.), normal, 1. / 1.48);
  vec2 offset = ray.xy * (panel ? 48. : 34. + 12. * lift) / -ray.z;
  if (!panel) offset -= local * (.04 + .025 * lift);

  // Keep UVs aligned with the top-centered, cover-sized CSS background.
  vec2 imageSize = vec2(textureSize(scene, 0));
  vec2 scale = viewport / imageSize;
  vec2 cover = imageSize * max(scale.x, scale.y);
  vec2 origin = vec2((cover.x - viewport.x) * .5, 0.);
  vec2 uv = ((point + offset) * density + origin) / cover;
  float blur = mix(panel ? 16. : 3.3, .65, sqrt(slope));
  float lod = max(0., log2(blur * density * imageSize.x / cover.x));
  vec3 color = textureLod(scene, uv, lod).rgb * mix(1., .537, night);

  vec3 frost = mix(vec3(.99, 1., 1.), vec3(.045, .075, .12), night);
  float tint = panel ? mix(.63, .57, night) : mix(.32, .59, night);
  if (material == 1) {
    frost = vec3(1.);
    tint = .84;
  }
  if (material == 2) {
    frost = vec3(.032, .094, .16);
    tint = .52;
  }
  color = mix(color, frost, tint * (1. - .48 * slope));

  // Grazing reflections and the moving specular lobe react to the pointer.
  vec2 delta = light - point;
  float nearLight = 1. - smoothstep(0., panel ? 330. : 195., length(delta));
  vec2 direction = normalize(vec2(-.45, -.9) + nearLight * delta * .024);
  float alignment = dot(direction, outward);
  float rim = 1. - smoothstep(.2, 1.4, depth);
  float specular = pow(abs(alignment), 5.) * (.24 + nearLight * .37);
  float reflection = rim * (.31 + specular + .12 * alignment)
                   + slope * (.07 + specular * .29)
                   + nearLight * (panel ? .043 : .063) + .033 * lift;
  color = mix(color, vec3(1.), min(reflection, 1.));
  float alpha = smoothstep(-.5, .5, depth);
  pixel = vec4(color * alpha, alpha);
}

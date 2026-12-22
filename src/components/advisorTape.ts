/**
 * Das Motiv hinter dem Berater als Grafik-Programm (Davin 22.12.: „ein anderes 3D-Design, was clean aussieht“):
 * ein Schneider-Maßband, das als endlose, in sich gedrehte Schleife schwebt und langsam durchläuft.
 * Echtes 3D: Jeder Bildpunkt schaut durch eine Kamera, sucht das Band im Raum und beleuchtet es (Licht von links oben,
 * Schatten auf sich selbst, seidiger Glanz). Hell: weißes Band auf Weiß, dunkel: schwarzes Satinband.
 *
 * Der Text ist bewusst nur das, was GLSL (Browser) und SkSL (iPhone/Android) beide verstehen → überall dasselbe Bild.
 * r = Größe · t = Sekunden · a = KI denkt (0–1) · d = dunkel (0–1) · f = Startbild (1) oder Gespräch (0) · cam = Kamera-Versatz
 */
export const TAPE_UNIFORMS =
  'uniform vec2 r; uniform float t; uniform float a; uniform float d; uniform float f; uniform vec2 cam;';

export const TAPE_SCENE = `
const float WIDE = 0.27;

vec2 turn(vec2 p, float w) {
  float s = sin(w);
  float c = cos(w);
  return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
}

/* Lage auf dem Band: quer, Dicke, Winkel entlang der Schleife */
vec3 along(vec3 p) {
  float w = atan(p.z, p.x);
  float ring = 1.0 + 0.10 * sin(2.0 * w + t * 0.31);
  float lift = 0.13 * sin(3.0 * w - t * 0.23);
  return vec3(turn(vec2(length(p.xz) - ring, p.y - lift), w * 1.5 + t * 0.16), w);
}

float tape(vec3 p) {
  vec3 l = along(p);
  vec2 b = abs(l.xy) - vec2(WIDE, 0.004);
  return (length(max(b, vec2(0.0))) + min(max(b.x, b.y), 0.0) - 0.014) * 0.62;
}

vec3 pose(vec3 p) {
  p.xy = turn(p.xy, 0.30 + 0.05 * sin(t * 0.17));
  p.yz = turn(p.yz, 0.74 + 0.10 * sin(t * 0.13) + cam.y * 0.9);
  p.xz = turn(p.xz, t * 0.10 + cam.x * 1.3);
  return p;
}

vec4 scene(vec2 px) {
  /* im Gespräch rückt das Band in die Mitte und wird leise */
  float size = mix(0.52, 0.335, f) * min(1.0, r.y / r.x / 2.16);
  vec2 uv = (px - vec2(0.5 * r.x, mix(0.42, 0.2, f) * r.y)) / r.x * vec2(1.0, -1.0) / size;
  float blur = 1.0 / (r.x * size);

  vec3 paper = mix(mix(vec3(1.0), vec3(0.945, 0.945, 0.941), smoothstep(0.1, 1.0, px.y / r.y)), mix(vec3(0.072, 0.072, 0.076), vec3(0.050, 0.050, 0.053), smoothstep(0.0, 0.9, px.y / r.y)), d);
  /* weicher Schatten unter dem Band */
  vec2 g = (uv - vec2(0.05, -0.80)) / vec2(0.95, 0.11);
  paper *= 1.0 - mix(0.13, 0.45, d) * exp(-dot(g, g) * 1.6);

  vec3 ro = vec3(0.0, 0.0, 5.0);
  vec3 rd = normalize(vec3(uv * 1.0, -4.0));
  vec3 o = pose(ro);
  vec3 v = pose(rd);

  /* nur in der Kugel um das Band suchen */
  float b = dot(o, v);
  float h = b * b - dot(o, o) + 2.1;
  float cover = 0.0;
  vec3 c = paper;
  if (h > 0.0) {
    float s = -b - sqrt(h);
    float end = -b + sqrt(h);
    float near = 1.0;
    float hit = -1.0;
    for (int i = 0; i < 72; i++) {
      if (hit < 0.0 && s < end) {
        float e = tape(o + v * s);
        near = min(near, e / 0.62);
        if (e < 0.0012) hit = s;
        s += max(e, 0.0012);
      }
    }
    cover = hit > 0.0 ? 1.0 : smoothstep(blur * 5.5, 0.0, near);
    if (cover > 0.0) {
      vec3 p = o + v * (hit > 0.0 ? hit : min(s, end));
      vec2 k = vec2(0.004, -0.004);
      vec3 n = normalize(k.xyy * tape(p + k.xyy) + k.yyx * tape(p + k.yyx) + k.yxy * tape(p + k.yxy) + k.xxx * tape(p + k.xxx));
      vec3 sun = pose(normalize(vec3(-0.55, 0.85, 0.62)));
      vec3 sky = pose(vec3(0.0, 1.0, 0.0));
      vec3 side = pose(normalize(vec3(0.9, 0.1, 0.35)));

      /* Schatten auf sich selbst */
      float shade = 1.0;
      float q = 0.05;
      for (int i = 0; i < 16; i++) {
        float e = tape(p + n * 0.02 + sun * q);
        shade = min(shade, 9.0 * e / q + 0.1);
        q += clamp(e * 1.4, 0.03, 0.16);
      }
      shade = clamp(shade, 0.0, 1.0);
      float room = clamp(0.35 + tape(p + n * 0.22) * 4.6, 0.0, 1.0);

      float key = max(dot(n, sun), 0.0) * shade;
      float dome = 0.5 + 0.5 * dot(n, sky);
      vec3 mid1 = normalize(sun - v);
      vec3 mid2 = normalize(side - v);
      float shine = pow(max(dot(n, mid1), 0.0), 38.0) * shade;
      float sheen = pow(max(dot(n, mid2), 0.0), 9.0);
      float rim = pow(1.0 - abs(dot(n, v)), 3.0);

      /* Striche und Rand wie auf einem Maßband; die Skala läuft langsam durch */
      vec3 l = along(p);
      float go = l.z * 60.0 / 6.2831853 + t * 0.55;
      float cell = floor(go + 0.5);
      float big = step(mod(cell, 5.0), 0.5);
      float huge = step(mod(cell, 10.0), 0.5);
      float reach = 0.075 + 0.065 * big + 0.07 * huge;
      float line = smoothstep(0.055 + 0.035 * big + blur * 14.0, 0.055 + 0.035 * big - blur * 4.0, abs(go - cell));
      float from = l.x + WIDE;
      float ink = line * smoothstep(reach + blur * 1.5, reach - blur * 1.5, from) * step(0.018, from);
      ink = max(ink, smoothstep(0.006 + blur, 0.006, abs(l.x - WIDE + 0.03))) * step(0.0, hit);

      vec3 light = vec3(0.70 + 0.12 * dome + 0.22 * key) * mix(0.80, 1.0, room) + 0.08 * shine - 0.07 * rim;
      vec3 satin = vec3(0.075 + 0.060 * dome + 0.17 * key) * mix(0.5, 1.0, room) + vec3(0.55) * shine + vec3(0.26) * sheen * room + vec3(0.30) * rim * dome;
      vec3 tone = mix(light, satin, d);
      tone = mix(tone, mix(vec3(0.07) + 0.10 * key, tone + vec3(0.62) * mix(0.5, 1.0, key), d), ink * 0.92);
      tone *= 1.0 + 0.10 * a;
      c = mix(paper, tone, cover);
    }
  }
  /* im Gespräch nur noch angedeutet, damit man gut lesen kann */
  c = mix(paper, c, mix(0.30, 1.0, f));
  float grain = fract(sin(dot(px, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  return vec4(c + grain * 0.008, 1.0);
}
`;

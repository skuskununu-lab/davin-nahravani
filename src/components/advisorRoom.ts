/**
 * Der Raum hinter dem Berater als Grafik-Programm (Davin 22.12.: „3D-Animation im Hintergrund vom Advisor“).
 * Jeder Bildpunkt schaut durch eine Kamera in einen echten kleinen Raum: Wand, Boden, Rundbogen mit Nebenraum,
 * davor ein dünner Vorhang im Wind. Die Sonne scheint durch ein Fenster links; Sprossen und Blätter werfen Schatten,
 * die richtig über Boden und Wand laufen. Bewegt sich die Kamera (kippen, scrollen), verschiebt sich alles räumlich.
 *
 * Der Text ist bewusst nur das, was GLSL (Browser) und SkSL (iPhone/Android) beide verstehen → überall dasselbe Bild.
 * r = Größe · t = Sekunden · a = KI denkt (0–1) · d = dunkel (0–1) · cam = Kamera-Versatz (rechts, hoch)
 */
export const ROOM_UNIFORMS = 'uniform vec2 r; uniform float t; uniform float a; uniform float d; uniform vec2 cam;';

export const ROOM_SCENE = `
const float WIN = 2.3;
const vec3 SUN = vec3(1.0, 0.60, 0.72);
const vec3 ARCH = vec3(0.50, 0.62, 1.42);

float leaf(vec2 p, float ang, float len, float soft) {
  float s = sin(ang); float c = cos(ang);
  p = vec2(c * p.x + s * p.y, c * p.y - s * p.x) / len;
  float w = 0.36 * (1.0 - p.x * p.x);
  return smoothstep(soft, -soft, abs(p.y) - w) * step(abs(p.x), 1.0);
}

/* Sonne an einem Punkt im Raum: zurück zur Sonne laufen und schauen, was im Fenster im Weg ist */
float sun(vec3 p) {
  float far = p.x + WIN;
  vec2 q = vec2(p.z - SUN.z * far + 1.72, p.y + SUN.y * far - 2.12);
  float pen = 0.02 + 0.016 * far;
  float light = 0.0;
  for (int i = 0; i < 2; i++) {
    for (int j = 0; j < 3; j++) {
      vec2 k = abs(q - vec2((float(i) - 0.5) * 0.84, (float(j) - 1.0) * 0.74));
      light += smoothstep(0.39 + pen, 0.39 - pen, k.x) * smoothstep(0.335 + pen, 0.335 - pen, k.y);
    }
  }
  float shade = 1.0;
  for (int i = 0; i < 9; i++) {
    float f = float(i);
    float wind = sin(t * 0.62 + f * 0.55) * (1.0 + 0.5 * a);
    vec2 c = vec2(1.02 - f * 0.150, 1.10 - f * 0.172 + sin(f * 1.3) * 0.04);
    c += vec2(wind * 0.020, cos(t * 0.47 + f * 0.6) * 0.016) * (1.0 + f * 0.30);
    float ang = (mod(f, 2.0) < 0.5 ? 0.25 : -1.75) + wind * 0.11;
    shade *= 1.0 - 0.66 * leaf(q - c + vec2(cos(ang), sin(ang)) * 0.20, ang, 0.21, 0.045 + 0.014 * f);
  }
  vec2 e = q - vec2(0.44, 0.46);
  float along = e.x * -0.656 + e.y * -0.755;
  float away = e.x * -0.755 + e.y * 0.656;
  shade *= 1.0 - 0.45 * smoothstep(0.030, 0.006, abs(away + sin(along * 2.6 + t * 0.4) * 0.03)) * smoothstep(1.02, 0.80, abs(along));
  return clamp(light, 0.0, 1.0) * shade;
}

vec4 room(vec2 px) {
  vec3 ro = vec3(0.06 + 0.13 * sin(t * 0.11) + cam.x, 1.36 + 0.05 * sin(t * 0.083) + cam.y, -3.4);
  vec3 rd = vec3((px.x - 0.5 * r.x) / r.x - ro.x * 0.30, (0.34 * r.y - px.y) / r.x, 1.5);

  float zw = -ro.z / rd.z;
  float zf = rd.y < 0.0 ? -ro.y / rd.y : 1000.0;
  float amb = 0.0;
  float lit = 0.0;
  float warm = 0.0;
  vec3 p = ro + rd * zw;
  vec2 q = vec2(p.x - ARCH.x, max(p.y - ARCH.z, 0.0));
  float gap = length(q) - ARCH.y;

  if (zf < zw) {
    p = ro + rd * zf;
    amb = 0.60 - 0.34 * exp(p.z * 2.6) * smoothstep(ARCH.y - 0.02, ARCH.y + 0.30, abs(p.x - ARCH.x)) - 0.20 * smoothstep(-0.9, -3.2, p.z);
    lit = sun(p);
    warm = 1.0;
  } else if (gap > 0.0) {
    amb = 0.66 - 0.30 * exp(-p.y * 3.4) - 0.16 * smoothstep(1.7, 3.4, p.y);
    lit = sun(p);
    amb += 0.16 * smoothstep(0.022, 0.0, gap);
  } else {
    /* durch den Bogen: Laibung (0.42 tief), dahinter ein heller Nebenraum */
    float side = rd.x > 0.0 ? 1.0 : -1.0;
    float ts = (ARCH.x + side * ARCH.y - ro.x) / rd.x;
    vec2 o = vec2(ro.x - ARCH.x, ro.y - ARCH.z);
    float qa = dot(rd.xy, rd.xy);
    float qb = dot(o, rd.xy);
    float tc = (-qb + sqrt(max(qb * qb - qa * (dot(o, o) - ARCH.y * ARCH.y), 0.0))) / qa;
    float ty = ro.y + rd.y * ts > ARCH.z ? tc : ts;
    vec3 h = ro + rd * ty;
    if (h.z < 0.42 && zf > ty) {
      p = h;
      float open = step(ARCH.x - ARCH.y, p.x - p.z * SUN.x / SUN.z);
      amb = 0.36 - 0.10 * side * step(p.y, ARCH.z) + 0.30 * smoothstep(0.0, 0.42, p.z);
      lit = side > 0.0 ? sun(p) * open : 0.0;
    } else {
      float zb = (2.7 - ro.z) / rd.z;
      if (zf < zb) {
        p = ro + rd * zf;
        float open = step(ARCH.x - ARCH.y, p.x - p.z * SUN.x / SUN.z);
        lit = p.z < 0.9 ? sun(p) * open : 0.0;
        amb = 0.52 + 0.40 * smoothstep(0.1, 1.6, p.z);
        warm = 1.0;
      } else {
        p = ro + rd * zb;
        amb = 1.02 + 0.10 * smoothstep(0.2, 2.2, p.y) - 0.20 * exp(-p.y * 3.0);
      }
      lit += 0.55 * smoothstep(0.42, 2.4, p.z);
    }

    /* Vorhang im Bogen: Falten und Wind verschieben ihn nach vorne und hinten */
    float tv = (0.20 - ro.z) / rd.z;
    vec2 v = ro.xy + rd.xy * tv;
    float low = smoothstep(ARCH.z + ARCH.y, 0.1, v.y);
    float blow = low * low * (0.20 + 0.10 * a) * (0.65 + 0.35 * sin(t * 0.31)) * sin(v.x * 2.6 - t * 0.55 + v.y * 1.1);
    v = ro.xy + rd.xy * (tv - blow / rd.z);
    float x = v.x - ARCH.x + 0.10 * low * sin(t * 0.42 + v.y * 1.3) * (1.0 + 0.6 * a);
    float ph = x * 27.0 + 1.3 * sin(v.y * 1.5 - t * 0.5) + 0.7 * sin(x * 9.0 + 0.4);
    float fold = sin(ph);
    float slope = cos(ph) * (0.55 + 0.45 * low);
    float hem = 0.07 + 0.035 * sin(ph * 0.5 + t * 0.4) + 0.10 * abs(blow);
    float edge = -0.10 + 0.05 * sin(v.y * 2.4 - t * 0.6) * low;
    float cloth = smoothstep(hem, hem + 0.012, v.y) * smoothstep(edge, edge + 0.02, x);
    float dens = 0.66 + 0.22 * abs(slope);
    amb = mix(amb, 0.80 - 0.34 * slope + 0.10 * fold + 0.8 * blow, cloth * dens);
    lit = mix(lit, 0.62 - 0.20 * slope, cloth * dens);
    warm *= 1.0 - cloth * dens;
  }

  /* Staub im Licht: kleine Punkte in verschiedener Tiefe */
  float dust = 0.0;
  for (int i = 0; i < 10; i++) {
    float f = float(i);
    float z = 1.1 + 1.9 * fract(f * 0.618);
    vec3 m = vec3(1.4 * fract(f * 0.754 + t * 0.006) - 0.75, 0.3 + 2.0 * fract(f * 0.37 + t * 0.009), ro.z + z);
    vec2 s = (m.xy + 0.06 * vec2(sin(t * 0.3 + f), cos(t * 0.23 + f * 2.0)) - ro.xy) / z * 1.5;
    vec2 at = vec2((px.x - 0.5 * r.x) / r.x, (0.34 * r.y - px.y) / r.x) - s - vec2(ro.x * 0.30, 0.0);
    dust += smoothstep(0.012 / z, 0.0, length(at)) * (0.5 + 0.5 * sin(t * 0.5 + f * 2.4));
  }

  float light = clamp(lit, 0.0, 1.0) * (0.66 + 0.34 * a);
  vec3 low = mix(mix(vec3(0.800, 0.778, 0.748), vec3(0.785, 0.757, 0.722), warm), mix(vec3(0.044, 0.043, 0.044), vec3(0.040, 0.038, 0.037), warm), d);
  vec3 mid = mix(mix(vec3(0.950, 0.940, 0.925), vec3(0.936, 0.922, 0.902), warm), mix(vec3(0.094, 0.091, 0.090), vec3(0.082, 0.078, 0.075), warm), d);
  vec3 top = mix(vec3(1.0, 0.993, 0.974), vec3(0.392, 0.326, 0.248), d);
  vec3 c = mix(low, mid, clamp(amb, 0.0, 1.15));
  c = mix(c, top, light * mix(0.86, 0.62, d));
  c += dust * mix(vec3(0.05), vec3(0.16, 0.13, 0.09), d);
  float grain = fract(sin(dot(px, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  return vec4(c + grain * 0.010, 1.0);
}
`;

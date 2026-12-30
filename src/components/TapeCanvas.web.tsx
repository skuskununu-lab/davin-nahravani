/** Browser: dasselbe Maßband (advisorTape.ts) mit WebGL. Ohne WebGL bleibt der Hintergrund einfach leer. */
import React, { useEffect, useRef } from 'react';

import { TAPE_SCENE, TAPE_UNIFORMS } from './advisorTape';
import type { TapeProps } from './TapeCanvas';

const VERTEX = 'attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }';
const FRAGMENT = `precision highp float; ${TAPE_UNIFORMS}${TAPE_SCENE}void main() { gl_FragColor = scene(vec2(gl_FragCoord.x, r.y - gl_FragCoord.y)); }`;

function prepare(gl: WebGLRenderingContext) {
  const program = gl.createProgram()!;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(program, 'p');
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const u = (name: string) => gl.getUniformLocation(program, name);
  return { r: u('r'), t: u('t'), a: u('a'), d: u('d'), f: u('f'), cam: u('cam') };
}

export function TapeCanvas({ width, height, dark, t, energy, front, cam, running }: TapeProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const scene = useRef<{ gl: WebGLRenderingContext; u: ReturnType<typeof prepare> } | null>(null);
  useEffect(() => {
    const canvas = ref.current;
    const gl = canvas?.getContext('webgl', { antialias: false, powerPreference: 'low-power' });
    if (!canvas || !gl) return;
    scene.current ??= { gl, u: prepare(gl) };
    const { u } = scene.current;
    gl.viewport(0, 0, canvas.width, canvas.height);
    let id = 0;
    const draw = () => {
      gl.uniform2f(u.r, canvas.width, canvas.height);
      gl.uniform1f(u.t, t.get());
      gl.uniform1f(u.a, energy.get());
      gl.uniform1f(u.d, dark ? 1 : 0);
      gl.uniform1f(u.f, front.get());
      gl.uniform2f(u.cam, cam.get().x, cam.get().y);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (running) id = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(id);
  }, [width, height, dark, running, t, energy, front, cam]);
  // so fein wie auf dem Handy (TapeCanvas.tsx)
  const fine = Math.min(1.5, window.devicePixelRatio || 1);
  return (
    <canvas
      ref={ref}
      width={Math.round(width * fine)}
      height={Math.round(height * fine)}
      style={{ width, height, display: 'block' }}
    />
  );
}

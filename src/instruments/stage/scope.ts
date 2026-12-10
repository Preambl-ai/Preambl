import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  LineSegments,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  LineBasicMaterial,
  Vector3,
} from 'three'
import { clamp01, lerp, smootherstep, smoothstep } from '@/story/stage/math'
import { BOX, SCOPE } from './dims'
import { GlowPoints } from './effects'

const LAVENDER = 'vec3(0.474, 0.381, 1.0)'

/**
 * Pulse shapes, drawn not measured: a fast rise, then a fast and a slow decay. A neutron's pulse
 * carries more of its light in the slow part (the tail), which is what tells the two apart.
 * x runs 0..1 across the plot; the result is 0 at the baseline and 1 at the peak.
 */
const X0 = 0.12
const SLOW_N = 0.3
const SLOW_G = 0.05
const RISE = 0.008
const FAST = 0.035
const LONG = 0.22
function raw(x: number, slow: number) {
  const t = x - X0
  if (t <= 0) return 0
  return (1 - Math.exp(-t / RISE)) * ((1 - slow) * Math.exp(-t / FAST) + slow * Math.exp(-t / LONG))
}
const peak = (slow: number) => {
  let m = 0
  for (let i = 0; i < 4000; i++) m = Math.max(m, raw(i / 4000, slow))
  return m
}
const PEAK_N = peak(SLOW_N)
const PEAK_G = peak(SLOW_G)
export const pulseN = (x: number) => raw(x, SLOW_N) / PEAK_N
/** where the tail begins, in plot x */
const TAIL_X = X0 + 0.085

/** The plot area inside the display, as fractions of its width and height. */
const PLOT = { x0: 0.07, x1: 0.95, y0: 0.16, y1: 0.86 }
/** the trace's height within the plot */
const curveY = (v: number) => 0.06 + 0.84 * v

export interface Scope {
  group: Group
  /** corners of the trace, in world space, for the recognition bracket */
  corners: Vector3[]
  anchors: { trace: Vector3; samples: Vector3; gamma: Vector3; tail: Vector3 }
  update(p: number, t: number, B: ScopeBeats): void
  scale: GlowPoints['scale']
}

export interface ScopeBeats {
  scope: readonly [number, number, number, number]
  trace: readonly [number, number]
  samples: readonly [number, number]
  gamma: readonly [number, number]
  tail: readonly [number, number]
  fall: readonly [number, number]
}

/** A point on the display, from plot coordinates (0..1 each way) to world space. */
function onScope(px: number, py: number, out = new Vector3()) {
  const u = lerp(PLOT.x0, PLOT.x1, px)
  const v = lerp(PLOT.y0, PLOT.y1, py)
  return out.set(SCOPE.x + (u - 0.5) * SCOPE.w, SCOPE.y + (v - 0.5) * SCOPE.h, SCOPE.z + 0.001)
}

/**
 * The display that rises out of the instrument box: the pulse as it arrives, its digital samples,
 * the gamma pulse beside it for comparison, and the tail that tells them apart. The samples then
 * drop out of the display into the FPGA below.
 */
export function buildScope(mobile: boolean): Scope {
  const group = new Group()
  group.name = 'scope'

  const mat = new ShaderMaterial({
    uniforms: {
      uAmt: { value: 0 },
      uDraw: { value: 0 },
      uGamma: { value: 0 },
      uTail: { value: 0 },
      uT: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uAmt; uniform float uDraw; uniform float uGamma; uniform float uTail; uniform float uT;
      varying vec2 vUv;
      const float X0 = ${X0.toFixed(4)};
      float raw(float x, float slow) {
        float t = x - X0;
        if (t <= 0.0) return 0.0;
        return (1.0 - exp(-t / ${RISE.toFixed(4)})) * ((1.0 - slow) * exp(-t / ${FAST.toFixed(4)}) + slow * exp(-t / ${LONG.toFixed(4)}));
      }
      float curve(float x, float slow, float pk) { return 0.06 + 0.84 * raw(x, slow) / pk; }
      // distance to the curve in metres, so the line keeps one width however steep it is
      float lineD(vec2 q, float slow, float pk) {
        float e = 0.0015;
        float y = curve(q.x, slow, pk);
        float s = (curve(q.x + e, slow, pk) - curve(q.x - e, slow, pk)) / (2.0 * e);
        float W = ${(SCOPE.w * (PLOT.x1 - PLOT.x0)).toFixed(4)};
        float H = ${(SCOPE.h * (PLOT.y1 - PLOT.y0)).toFixed(4)};
        float k = s * H / W;
        return abs(q.y - y) * H / sqrt(1.0 + k * k);
      }
      void main() {
        // it builds from the bottom up, with a bright line at the edge
        float front = uAmt * 1.15;
        if (vUv.y > front) discard;
        float ed = (vUv.y - front) / 0.012;
        float edge = exp(-ed * ed) * step(uAmt, 0.999);
        vec2 q = vec2((vUv.x - ${PLOT.x0.toFixed(3)}) / ${(PLOT.x1 - PLOT.x0).toFixed(3)}, (vUv.y - ${PLOT.y0.toFixed(3)}) / ${(PLOT.y1 - PLOT.y0).toFixed(3)});
        float inPlot = step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);
        float px = fwidth(vUv.y) * ${SCOPE.h.toFixed(4)};

        // panel, frame and corner ticks
        vec3 col = ${LAVENDER} * 0.022;
        vec2 b = min(vUv, 1.0 - vUv);
        float frame = 1.0 - smoothstep(0.0, 1.5 * fwidth(vUv.x), min(b.x * 1.8, b.y));
        float tick = step(min(b.x, b.y), 0.006) * step(max(b.x, b.y), 0.07);
        col += ${LAVENDER} * (frame * 0.35 + tick * 0.9);
        // the grid, and the baseline
        vec2 g = abs(fract(q * vec2(10.0, 5.0) + 0.5) - 0.5) / fwidth(q * vec2(10.0, 5.0));
        float grid = (1.0 - min(min(g.x, g.y), 1.0)) * inPlot;
        col += ${LAVENDER} * grid * 0.1;
        float base = (1.0 - smoothstep(0.0, 1.5 * px, abs(q.y - 0.06) * ${(SCOPE.h * (PLOT.y1 - PLOT.y0)).toFixed(4)})) * inPlot;
        col += ${LAVENDER} * base * 0.3;

        // the tail of the neutron pulse, shaded and hatched
        float yN = curve(q.x, ${SLOW_N.toFixed(3)}, ${PEAK_N.toFixed(5)});
        float under = step(0.06, q.y) * step(q.y, yN) * step(${TAIL_X.toFixed(4)}, q.x) * inPlot;
        float hatch = step(0.6, fract((vUv.x * 1.8 + vUv.y) * 60.0));
        col += ${LAVENDER} * under * uTail * (0.12 + hatch * 0.18);

        // the gamma pulse, dashed, for comparison
        float dG = lineD(q, ${SLOW_G.toFixed(3)}, ${PEAK_G.toFixed(5)});
        float dash = step(0.45, fract(q.x * 46.0));
        col += vec3(0.36, 0.3, 0.9) * (1.0 - smoothstep(0.0, 1.3 * px, dG)) * dash * uGamma * 1.4 * inPlot;

        // the pulse itself, drawn in left to right
        float dN = lineD(q, ${SLOW_N.toFixed(3)}, ${PEAK_N.toFixed(5)});
        float drawn = step(q.x, uDraw) * inPlot;
        float lineN = 1.0 - smoothstep(0.0, 1.4 * px, dN);
        float haloN = exp(-dN / (px * 7.0)) * 0.3;
        float hx = (q.x - uDraw) / 0.012;
        float head = exp(-hx * hx) * step(uDraw, 0.999);
        col += vec3(0.86, 0.82, 1.0) * (lineN * 1.6 + haloN) * drawn * (1.0 + head * 2.0);

        // a faint scan, and the building edge
        col *= 0.9 + 0.1 * sin(vUv.y * 420.0 - uT * 3.0);
        col += ${LAVENDER} * edge * 1.4;
        gl_FragColor = vec4(col * min(1.0, uAmt * 1.6), 1.0);
      }`,
  })
  const panel = new Mesh(new PlaneGeometry(SCOPE.w, SCOPE.h), mat)
  panel.position.set(SCOPE.x, SCOPE.y, SCOPE.z)
  panel.frustumCulled = false
  group.add(panel)

  // light from the slot on the box up to the display's lower edge
  const beamMat = new ShaderMaterial({
    uniforms: { uAmt: { value: 0 } },
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uAmt; varying vec2 vUv;
      void main() {
        float a = (0.05 + 0.1 * (1.0 - vUv.y)) * (1.0 - pow(abs(vUv.x - 0.5) * 2.0, 4.0)) * uAmt;
        gl_FragColor = vec4(${LAVENDER} * a, 1.0);
      }`,
  })
  const bg = new BufferGeometry()
  const y0 = BOX.top + 0.002
  const z0 = BOX.z0 + BOX.wall / 2
  const y1 = SCOPE.y - SCOPE.h / 2
  const half0 = BOX.x * 0.8
  const half1 = SCOPE.w / 2
  bg.setAttribute(
    'position',
    new BufferAttribute(new Float32Array([-half0, y0, z0, half0, y0, z0, half1, y1, SCOPE.z, -half1, y1, SCOPE.z]), 3),
  )
  bg.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2))
  bg.setIndex([0, 1, 2, 0, 2, 3])
  const beam = new Mesh(bg, beamMat)
  beam.frustumCulled = false
  group.add(beam)

  /* ---- the samples: dots on the pulse at a steady spacing, each with a stem to the baseline ---- */
  const N = mobile ? 18 : 24
  const xs = Array.from({ length: N }, (_, i) => X0 - 0.045 + i * (0.86 / (N - 1)))
  const home = xs.map((x) => onScope(x, curveY(pulseN(x))))
  const foot = xs.map((x) => onScope(x, 0.06))
  const dots = new GlowPoints(N, new Color(0.9, 0.86, 1.0).multiplyScalar(3.2))
  group.add(dots.points)
  const stemPos = new Float32Array(N * 6)
  const stemCol = new Float32Array(N * 6)
  const sg = new BufferGeometry()
  sg.setAttribute('position', new BufferAttribute(stemPos, 3))
  sg.setAttribute('color', new BufferAttribute(stemCol, 3))
  const stems = new LineSegments(sg, new LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: AdditiveBlending }))
  stems.frustumCulled = false
  group.add(stems)
  // where each sample goes in: a small patch just above the FPGA's cooler
  const land = xs.map((_, i) => new Vector3(((i % 6) - 2.5) * 0.004, 0.022, (Math.floor(i / 6) - 1.5) * 0.004))
  const ctrl = new Vector3()
  const lav = new Color(0.474, 0.381, 1.0)

  const corners: Vector3[] = []
  for (let i = 0; i < 8; i++) corners.push(onScope(i & 1 ? 0.97 : X0 - 0.03, i & 2 ? 1.0 : 0.02).clone())

  const anchors = {
    trace: onScope(X0 + 0.04, curveY(pulseN(X0 + 0.04))),
    samples: home[Math.round(N * 0.62)].clone(),
    gamma: onScope(0.42, curveY(raw(0.42, SLOW_G) / PEAK_G)),
    tail: onScope(0.5, curveY(pulseN(0.5)) * 0.5 + 0.03),
  }

  return {
    group,
    corners,
    anchors,
    scale: (c, h) => dots.scale(c, h),
    update(p, t, B) {
      const amt = smoothstep(B.scope[0], B.scope[1], p) * (1 - smoothstep(B.scope[2], B.scope[3], p))
      const built = smoothstep(B.scope[0], B.scope[1], p)
      const fade = 1 - smoothstep(B.scope[2], B.scope[3], p)
      panel.visible = beam.visible = amt > 0.002
      mat.uniforms.uAmt.value = built * fade
      mat.uniforms.uDraw.value = smootherstep(B.trace[0], B.trace[1], p) * 1.02
      mat.uniforms.uGamma.value = smoothstep(B.gamma[0], B.gamma[1], p)
      mat.uniforms.uTail.value = smoothstep(B.tail[0], B.tail[1], p)
      mat.uniforms.uT.value = t
      beamMat.uniforms.uAmt.value = amt

      // samples appear one by one, then drop out of the display into the FPGA
      const any = p > B.samples[0] && p < B.fall[1] + 0.01
      dots.points.visible = stems.visible = any
      if (!any) return
      const fallP = (p - B.fall[0]) / (B.fall[1] - B.fall[0])
      for (let i = 0; i < N; i++) {
        const a = smoothstep(lerp(B.samples[0], B.samples[1], (i / N) * 0.85), lerp(B.samples[0], B.samples[1], (i / N) * 0.85) + 0.004, p)
        const f = smootherstep(0, 1, clamp01(fallP * 1.7 - (i / N) * 0.7))
        const h = home[i]
        const e = land[i]
        // a short arc: out toward the camera and down into the box
        ctrl.set(lerp(h.x, e.x, 0.3), h.y + 0.02, h.z + 0.09)
        const u = 1 - f
        const x = u * u * h.x + 2 * u * f * ctrl.x + f * f * e.x
        const y = u * u * h.y + 2 * u * f * ctrl.y + f * f * e.y
        const z = u * u * h.z + 2 * u * f * ctrl.z + f * f * e.z
        dots.pos.set([x, y, z], i * 3)
        dots.size[i] = 0.0055 * (1 - 0.55 * f)
        dots.alpha[i] = a * (1 - smoothstep(0.85, 1, f))
        // the stem stays with the display
        const s = a * (1 - f) * 0.7
        stemPos.set([foot[i].x, foot[i].y, foot[i].z, h.x, h.y, h.z], i * 6)
        stemCol.set([lav.r * s, lav.g * s, lav.b * s, lav.r * s * 1.6, lav.g * s * 1.6, lav.b * s * 1.6], i * 6)
      }
      dots.commit()
      sg.attributes.position.needsUpdate = true
      sg.attributes.color.needsUpdate = true
    },
  }
}

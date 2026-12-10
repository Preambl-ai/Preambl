import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  Points,
  ShaderMaterial,
  Vector3,
  type PerspectiveCamera,
} from 'three'
import { clamp01, lerp, rng, smoothstep } from '@/story/stage/math'
import { BEAM, CRYSTAL, DYNODES, PMT, SOURCE, START_X } from './dims'

/**
 * Soft glowing dots, positioned from JS every frame: the dust the particle lights up, the light
 * in the crystal, the electrons in the tube and the pulse samples all use it. Sizes are in metres.
 */
export class GlowPoints {
  readonly points: Points
  readonly pos: Float32Array
  readonly size: Float32Array
  readonly alpha: Float32Array
  private mat: ShaderMaterial
  constructor(
    readonly count: number,
    color: Color,
  ) {
    this.pos = new Float32Array(count * 3)
    this.size = new Float32Array(count)
    this.alpha = new Float32Array(count)
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(this.pos, 3))
    g.setAttribute('aSize', new BufferAttribute(this.size, 1))
    g.setAttribute('aAlpha', new BufferAttribute(this.alpha, 1))
    this.mat = new ShaderMaterial({
      uniforms: { uColor: { value: color }, uScale: { value: 800 } },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute float aSize; attribute float aAlpha;
        uniform float uScale;
        varying float vA;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float px = uScale * aSize / max(-mv.z, 1e-6);
          // dots smaller than a pixel keep their light and lose their size
          vA = aAlpha * min(1.0, px / 1.5);
          gl_PointSize = clamp(px, 1.5, 64.0);
          gl_Position = projectionMatrix * mv;
          if (aAlpha < 0.002) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; varying float vA;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float r2 = dot(c, c) * 4.0;
          float a = (exp(-r2 * 5.0) + 0.6 * exp(-r2 * 28.0)) * vA;
          if (!(a > 0.002)) discard;
          gl_FragColor = vec4(uColor * a, 1.0);
        }`,
    })
    this.points = new Points(g, this.mat)
    this.points.frustumCulled = false
  }
  /** pixels per metre at unit distance, from the drawing buffer height and the lens */
  scale(camera: PerspectiveCamera, heightPx: number) {
    this.mat.uniforms.uScale.value = heightPx / (2 * Math.tan((camera.fov * Math.PI) / 360))
  }
  commit() {
    const g = this.points.geometry
    g.attributes.position.needsUpdate = true
    g.attributes.aSize.needsUpdate = true
    g.attributes.aAlpha.needsUpdate = true
  }
}

/** A streak along -x from its origin: bright at the head, fading to the tail. Scaled (length, radius, radius). */
function streak(color: Color, wake: boolean) {
  const geo = new CylinderGeometry(1, 1, 1, 20, 1, true).rotateZ(-Math.PI / 2).translate(-0.5, 0, 0)
  const mat = new ShaderMaterial({
    uniforms: { uColor: { value: color }, uAmt: { value: 1 }, uLen: { value: 1 } },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    vertexShader: /* glsl */ `
      varying float vU; varying vec3 vN; varying vec3 vV;
      void main() {
        vU = uv.y;
        vec3 p = position;
        ${wake ? '' : 'p.yz *= mix(0.25, 1.0, uv.y);'}
        vec4 w = modelMatrix * vec4(p, 1.0);
        vN = normalize(mat3(modelMatrix) * normal);
        vV = normalize(cameraPosition - w.xyz);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uAmt; uniform float uLen;
      varying float vU; varying vec3 vN; varying vec3 vV;
      void main() {
        float c = clamp(abs(dot(normalize(vN), vV)), 0.0, 1.0);
        float u = clamp(vU, 0.0, 1.0);
        float a = ${wake ? 'exp(-(1.0 - u) * uLen / 0.45) * 0.5' : 'u * u * u'} * c * c * sqrt(c) * uAmt;
        // written so a NaN fails the test too: one bad pixel would spread through the bloom
        if (!(a > 0.002)) discard;
        gl_FragColor = vec4(uColor * a, 1.0);
      }`,
  })
  const m = new Mesh(geo, mat)
  m.frustumCulled = false
  return { mesh: m, mat }
}

export interface Effects {
  group: Group
  /** the particle at beam position x; `show` 0..1; `dist` is the camera's distance for sizing */
  particle(x: number, show: number, t: number, dist: number): void
  dust(x: number, amt: number, t: number): void
  /** the burst of light where the particle strikes the crystal */
  burst(rise: number, amt: number): void
  photons(f: number, amt: number): void
  electrons(f: number, amt: number): void
  scale(camera: PerspectiveCamera, heightPx: number): void
}

const WHITE = new Color(1.0, 0.96, 1.0)
const LAV = new Color(0.474, 0.381, 1.0)

export function buildEffects(mobile: boolean): Effects {
  const group = new Group()
  group.name = 'effects'
  const r = rng(31)

  /* ---- the particle: a hot core, its halo, the streak behind it and the wake it leaves in the air ---- */
  const core = new GlowPoints(5, WHITE.clone().multiplyScalar(5))
  const halo = new GlowPoints(1, LAV.clone().multiplyScalar(2.2))
  const trail = streak(LAV.clone().multiplyScalar(3.2), false)
  const wake = streak(LAV.clone().multiplyScalar(1.4), true)
  group.add(wake.mesh, trail.mesh, halo.points, core.points)

  /* ---- motes in the air along the beam, lit as the particle passes ---- */
  const nDust = mobile ? 260 : 520
  const dust = new GlowPoints(nDust, LAV.clone().multiplyScalar(2.4))
  const dustHome = Array.from({ length: nDust }, () => {
    const rad = 0.3 * Math.sqrt(r())
    const a = r() * Math.PI * 2
    return { x: lerp(SOURCE.muzzle + 0.03, CRYSTAL.x0 - 0.02, r()), y: Math.cos(a) * rad, z: Math.sin(a) * rad, rad, ph: r() * 6.28 }
  })
  group.add(dust.points)

  /* ---- light in the crystal: photons from the strike to the tube's window ---- */
  const nPh = 72
  const photons = new GlowPoints(nPh, new Color(0.85, 0.8, 1.0).multiplyScalar(3))
  const phData = Array.from({ length: nPh }, () => {
    const a = r() * Math.PI * 2
    const rad = PMT.glass * 0.9 * Math.sqrt(r())
    const b = r() * Math.PI * 2
    return {
      end: new Vector3(PMT.x0 + 0.008, BEAM.y + Math.cos(a) * rad, BEAM.z + Math.sin(a) * rad),
      side: new Vector3(0, Math.cos(b), Math.sin(b)),
      bounce: 1 + Math.floor(r() * 3),
      delay: r() * 0.35,
    }
  })
  const hit = new Vector3()
  group.add(photons.points)

  /* ---- electrons hopping down the dynode chain, more at every stage ---- */
  const stops = [[PMT.x0 + 0.01, 0] as const, ...DYNODES, [PMT.x1 - 0.026, 0] as const]
  const hops = stops.length - 1
  const perHop = Array.from({ length: hops }, (_, h) => Math.min(2 ** h, mobile ? 24 : 48))
  const nEl = perHop.reduce((a, b) => a + b, 0)
  const electrons = new GlowPoints(nEl, new Color(0.82, 0.76, 1.0).multiplyScalar(4.5))
  const elJit = Array.from({ length: nEl }, () => [r() - 0.5, r() - 0.5, r() - 0.5, r() - 0.5, r()])
  group.add(electrons.points)

  const burst = new GlowPoints(2, new Color(0.9, 0.85, 1.0).multiplyScalar(4))
  group.add(burst.points)

  const all = [core, halo, dust, photons, electrons, burst]

  return {
    group,
    particle(x, show, t, dist) {
      const s = Math.max(0.0028, dist * 0.008)
      const vis = show > 0.002
      core.points.visible = halo.points.visible = trail.mesh.visible = vis
      wake.mesh.visible = vis && x > SOURCE.muzzle
      if (!vis) return
      // the core, and three sparks circling it
      core.pos.set([x, BEAM.y, BEAM.z])
      core.size[0] = s
      core.alpha[0] = show
      for (let k = 1; k < 5; k++) {
        const a = t * 7 + (k * Math.PI * 2) / 4
        core.pos.set([x - s * 0.4, BEAM.y + Math.cos(a) * s * 1.6, BEAM.z + Math.sin(a) * s * 1.6], k * 3)
        core.size[k] = s * 0.28
        core.alpha[k] = show * 0.8
      }
      core.commit()
      // the halo breathes while it waits, and settles once it is moving
      const moving = smoothstep(START_X + 0.01, START_X + 0.15, x)
      halo.pos.set([x, BEAM.y, BEAM.z])
      halo.size[0] = s * (4.2 + (1 - moving) * 0.8 * Math.sin(t * 3.1))
      halo.alpha[0] = show * 0.55
      halo.commit()
      // the streak lengthens as it gathers speed down the bore
      const len = lerp(0.01, 0.42, smoothstep(START_X + 0.01, SOURCE.muzzle, x))
      trail.mesh.position.set(x, BEAM.y, BEAM.z)
      trail.mesh.scale.set(len, s * 0.45, s * 0.45)
      trail.mat.uniforms.uAmt.value = show * (0.4 + 0.6 * moving)
      if (wake.mesh.visible) {
        const L = x - SOURCE.muzzle
        wake.mesh.position.set(x, BEAM.y, BEAM.z)
        wake.mesh.scale.set(L, s * 0.22, s * 0.22)
        wake.mat.uniforms.uLen.value = L
        wake.mat.uniforms.uAmt.value = show
      }
    },
    dust(x, amt, t) {
      dust.points.visible = amt > 0.002
      if (!dust.points.visible) return
      dustHome.forEach((d, i) => {
        dust.pos[i * 3] = d.x + Math.sin(t * 0.21 + d.ph) * 0.01
        dust.pos[i * 3 + 1] = BEAM.y + d.y + Math.sin(t * 0.33 + d.ph * 2) * 0.008
        dust.pos[i * 3 + 2] = BEAM.z + d.z
        dust.size[i] = 0.0032
        const dx = d.x - x
        const pass = Math.exp(-((dx / 0.05) ** 2)) * Math.exp(-d.rad / 0.07) * 2.4
        const after = dx < 0 ? Math.exp(dx / 0.3) * Math.exp(-d.rad / 0.05) * 0.7 : 0
        dust.alpha[i] = amt * (0.05 + pass + after)
      })
      dust.commit()
    },
    burst(rise, amt) {
      burst.points.visible = amt > 0.002
      if (!burst.points.visible) return
      const x = CRYSTAL.x0 + (CRYSTAL.x1 - CRYSTAL.x0) * 0.3
      burst.pos.set([x, BEAM.y, BEAM.z, x, BEAM.y, BEAM.z])
      burst.size[0] = lerp(0.03, 0.07, rise)
      burst.alpha[0] = amt * 2.2
      burst.size[1] = lerp(0.08, 0.4, rise)
      burst.alpha[1] = amt * 0.5 * (1 - rise * 0.5)
      burst.commit()
    },
    photons(f, amt) {
      photons.points.visible = amt > 0.002
      if (!photons.points.visible) return
      hit.set(CRYSTAL.x0 + (CRYSTAL.x1 - CRYSTAL.x0) * 0.3, BEAM.y, BEAM.z)
      phData.forEach((d, i) => {
        const k = clamp01((f - d.delay * 0.5) / 0.55)
        const off = Math.abs(Math.sin(k * Math.PI * d.bounce)) * CRYSTAL.r * 0.85 * (1 - k)
        photons.pos[i * 3] = lerp(hit.x, d.end.x, k)
        photons.pos[i * 3 + 1] = lerp(hit.y, d.end.y, k) + d.side.y * off
        photons.pos[i * 3 + 2] = lerp(hit.z, d.end.z, k) + d.side.z * off
        photons.size[i] = 0.0026
        photons.alpha[i] = amt * (k > 0 && k < 1 ? 1 : 0) * (0.5 + 0.5 * (1 - k))
      })
      photons.commit()
    },
    electrons(f, amt) {
      electrons.points.visible = amt > 0.002
      if (!electrons.points.visible) return
      let i = 0
      for (let h = 0; h < hops; h++) {
        const k = clamp01(f * hops * 0.9 - h * 0.9)
        const [x0, y0] = stops[h]
        const [x1, y1] = stops[h + 1]
        for (let j = 0; j < perHop[h]; j++, i++) {
          const q = elJit[i]
          const spread0 = 0.002 + h * 0.0011
          const spread1 = 0.002 + (h + 1) * 0.0011
          const kk = clamp01(k * (1 + q[4] * 0.25))
          electrons.pos[i * 3] = lerp(x0, x1, kk)
          electrons.pos[i * 3 + 1] = BEAM.y + lerp(y0 + q[0] * spread0, y1 + q[1] * spread1, kk) + Math.sin(kk * Math.PI) * 0.004 * Math.sign(y1 - y0 || 1)
          electrons.pos[i * 3 + 2] = BEAM.z + lerp(q[2] * spread0 * 2.5, q[3] * spread1 * 2.5, kk)
          electrons.size[i] = 0.0032
          electrons.alpha[i] = amt * Math.sqrt(Math.sin(kk * Math.PI))
        }
      }
      electrons.commit()
    },
    scale(camera, heightPx) {
      for (const g of all) g.scale(camera, heightPx)
    },
  }
}

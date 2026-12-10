import {
  AdditiveBlending,
  BackSide,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NoColorSpace,
  Object3D,
  Quaternion,
  RepeatWrapping,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
  Vector3,
  type Material,
  type Texture,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { BITS, clamp01, col, glow, P, smootherstep, smoothstep } from '@/story/stage/math'
import { BEATS } from '../timeline'
import { BODY, MOTORS, NACELLE_Y, PROP_R } from './dims'

export interface Drone {
  /** the whole drone; the stage tilts and moves it while it flies, and puts the board in it */
  group: Group
  /** everything but the board, so it can step aside once the camera is inside the chip */
  body: Group
  textures: Texture[]
  /** the gimbal camera's lens, for the view cone */
  lens: Object3D
  /** p: progress; t: seconds; target: what the gimbal camera looks at (world), look: how much */
  update(p: number, t: number, target: Vector3 | null, look: number): void
}

/* ---------------- the body's shape: one outline, a domed canopy above it and a hull below ---------------- */

const LEN = BODY.rear - BODY.front
const superE = (x: number, k: number) => Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(x)), k)), 1 / k)
/** half width of the outline at u (0 = nose, 1 = tail): rounder at the nose, squarer at the tail */
const halfW = (u: number) => {
  const s = 2 * u - 1
  return BODY.halfW * superE(s, s < 0 ? 2.2 : 3.2)
}
/** the canopy's height above the rim at u, peaking a little behind the middle */
const domeH = (u: number) => BODY.dome * superE(u < 0.56 ? (u - 0.56) / 0.56 : (u - 0.56) / 0.44, 2.4)
const bellyD = (u: number) => BODY.belly * superE(2 * u - 1, 3)
const zAt = (u: number) => BODY.front + LEN * u
const uAt = (z: number) => (z - BODY.front) / LEN

function canopyPoint(u: number, v: number, out: Vector3) {
  return out.set(halfW(u) * v, BODY.rim + domeH(u) * superE(v, 2.6), zAt(u))
}
function hullPoint(u: number, v: number, out: Vector3) {
  return out.set(halfW(u) * v, BODY.rim - bellyD(u) * superE(v, 3.2), zAt(u))
}
/** the hull's dark lining: a little narrower and shallower than the hull */
function liningPoint(u: number, v: number, out: Vector3) {
  hullPoint(u, v, out)
  return out.set(out.x * 0.965, BODY.rim - (BODY.rim - out.y) * 0.93, out.z)
}

/** A thin flat ribbon along a polyline, `h` tall (glowing lines). */
function ribbon(pts: Vector3[], h: number) {
  const pos: number[] = []
  const idx: number[] = []
  pts.forEach((q) => pos.push(q.x, q.y + h / 2, q.z, q.x, q.y - h / 2, q.z))
  for (let i = 0; i < pts.length - 1; i++) {
    const a = i * 2
    idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  return g
}

/** A surface over (u, v) in [0,1] x [-1,1], denser near the nose, tail and rim where it curves most. */
function sheet(nu: number, nv: number, point: (u: number, v: number, out: Vector3) => void, outwardUp: boolean) {
  const pos: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  const p = new Vector3()
  for (let i = 0; i <= nu; i++) {
    const u = 0.5 - 0.5 * Math.cos((Math.PI * i) / nu)
    for (let j = 0; j <= nv; j++) {
      const v = -Math.cos((Math.PI * j) / nv)
      point(u, v, p)
      pos.push(p.x, p.y, p.z)
      uv.push(u, (v + 1) / 2)
    }
  }
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nv; j++) {
      const a = i * (nv + 1) + j
      const b = a + nv + 1
      if (outwardUp) idx.push(a, b, a + 1, b, b + 1, a + 1)
      else idx.push(a, a + 1, b, b, a + 1, b + 1)
    }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/** A flat band along the rim, between the outline and a slightly smaller copy of it. */
function rimBand(n: number, inset: number, y: number) {
  const pos: number[] = []
  const idx: number[] = []
  const ring = (k: number) => {
    const pts: [number, number][] = []
    for (let i = 0; i <= n; i++) {
      const u = 0.5 - 0.5 * Math.cos((Math.PI * i) / n)
      pts.push([halfW(u) * k, zAt(u)])
    }
    // right side nose to tail, then left side tail to nose
    return [...pts, ...pts.slice(1, -1).reverse().map(([x, z]) => [-x, z] as [number, number])]
  }
  const outer = ring(1)
  const inner = ring(1 - inset)
  outer.forEach(([x, z], i) => {
    pos.push(x, y, z, inner[i][0], y, inner[i][1])
  })
  const m = outer.length
  for (let i = 0; i < m; i++) {
    const a = i * 2
    const b = ((i + 1) % m) * 2
    idx.push(a, b, a + 1, b, b + 1, a + 1)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/* ---------------- painted surfaces ---------------- */

function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d')!] as const
}
function tex(c: HTMLCanvasElement, srgb: boolean, repeat = false) {
  const t = new CanvasTexture(c)
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace
  t.anisotropy = 8
  t.minFilter = LinearMipmapLinearFilter
  if (repeat) t.wrapS = t.wrapT = RepeatWrapping
  return t
}

/**
 * The canopy's paint, in (u, v): light shell with panel seams, a dark glass sensor visor at
 * the nose with one violet light line across it, vents behind the dome, and eight light bars
 * on the tail that read 1010 0101.
 */
function canopyTextures() {
  const W = 1024
  const H = 512
  const [cc, g] = canvas(W, H)
  const [rc, r] = canvas(W, H)
  const [ec, e] = canvas(W, H)
  const X = (u: number) => u * W
  const Y = (v: number) => ((v + 1) / 2) * H
  g.fillStyle = '#E4E3E7'
  g.fillRect(0, 0, W, H)
  r.fillStyle = 'rgb(92,92,92)' // roughness 0.36
  r.fillRect(0, 0, W, H)
  e.fillStyle = '#000'
  e.fillRect(0, 0, W, H)
  // a faint top-to-side tone, like a moulded part
  const sh = g.createLinearGradient(0, 0, 0, H)
  sh.addColorStop(0, 'rgba(60,58,70,0.10)')
  sh.addColorStop(0.5, 'rgba(255,255,255,0.0)')
  sh.addColorStop(1, 'rgba(60,58,70,0.10)')
  g.fillStyle = sh
  g.fillRect(0, 0, W, H)
  // seams
  const seam = (pts: [number, number][], w = 2) => {
    g.strokeStyle = 'rgba(30,29,36,0.75)'
    g.lineWidth = w
    g.beginPath()
    pts.forEach(([u, v], i) => (i ? g.lineTo(X(u), Y(v)) : g.moveTo(X(u), Y(v))))
    g.stroke()
  }
  for (const v of [-0.58, 0.58]) seam([[0.2, v], [0.9, v * 0.92]])
  seam([[0.2, -0.58], [0.2, 0.58]])
  seam([[0.9, -0.53], [0.9, 0.53]])
  // the visor: dark glass round the nose
  const vis = new Path2D()
  vis.moveTo(0, Y(-0.86))
  vis.bezierCurveTo(X(0.1), Y(-0.86), X(0.16), Y(-0.6), X(0.165), Y(0))
  vis.bezierCurveTo(X(0.16), Y(0.6), X(0.1), Y(0.86), 0, Y(0.86))
  vis.closePath()
  g.fillStyle = '#0E0E11'
  g.fill(vis)
  r.fillStyle = 'rgb(18,18,18)' // roughness 0.07
  r.fill(vis)
  g.strokeStyle = 'rgba(20,19,24,1)'
  g.lineWidth = 3
  g.stroke(vis)
  // the light line across the visor
  e.strokeStyle = '#B7A6FF'
  e.lineWidth = 5
  e.lineCap = 'round'
  e.beginPath()
  e.moveTo(X(0.085), Y(-0.66))
  e.quadraticCurveTo(X(0.118), Y(0), X(0.085), Y(0.66))
  e.stroke()
  // stereo sensor windows either side of the line
  for (const v of [-0.42, 0.42])
    for (const du of [-0.03, 0.03]) {
      g.fillStyle = '#050506'
      g.beginPath()
      g.ellipse(X(0.1 + du), Y(v), 9, 13, 0, 0, Math.PI * 2)
      g.fill()
      g.strokeStyle = 'rgba(120,118,135,0.55)'
      g.lineWidth = 1.5
      g.stroke()
    }
  // vents behind the dome
  for (let i = 0; i < 7; i++) {
    const u = 0.77 + i * 0.018
    g.fillStyle = '#16151A'
    g.beginPath()
    g.roundRect(X(u) - 3, Y(-0.26), 6, Y(0.26) - Y(-0.26), 3)
    g.fill()
  }
  // the tail lights: eight bars, tall for 1 and short for 0
  BITS.forEach((b, i) => {
    const v = -0.33 + (i + (i >= 4 ? 0.6 : 0)) * 0.086
    const len = b ? 0.04 : 0.017
    g.fillStyle = '#121116'
    g.fillRect(X(0.955) - 2, Y(v) - 7, X(len) + 4, 14)
    e.fillStyle = '#B7A6FF'
    e.fillRect(X(0.957), Y(v) - 4, X(len), 8)
  })
  return { map: tex(cc, true), rough: tex(rc, false), emissive: tex(ec, true) }
}

/** The hull's paint: seams, a cooling intake under the belly, and two status lights. */
function hullTexture() {
  const W = 1024
  const H = 512
  const [c, g] = canvas(W, H)
  g.fillStyle = '#D9D8DD'
  g.fillRect(0, 0, W, H)
  const X = (u: number) => u * W
  const Y = (v: number) => ((v + 1) / 2) * H
  g.strokeStyle = 'rgba(30,29,36,0.7)'
  g.lineWidth = 2
  for (const v of [-0.5, 0.5]) {
    g.beginPath()
    g.moveTo(X(0.16), Y(v))
    g.lineTo(X(0.88), Y(v * 0.9))
    g.stroke()
  }
  // intake: rows of slots
  for (let i = 0; i < 9; i++) {
    g.fillStyle = '#121116'
    g.beginPath()
    g.roundRect(X(0.42 + i * 0.026) - 4, Y(-0.3), 8, Y(0.3) - Y(-0.3), 4)
    g.fill()
  }
  return tex(c, true)
}

/** Carbon fibre: a 2/2 twill of dark tows with a soft sheen across each one. */
function carbonTexture() {
  const N = 256
  const [c, g] = canvas(N, N)
  g.fillStyle = '#0c0c0f'
  g.fillRect(0, 0, N, N)
  const n = 8
  const s = N / n
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const horiz = (i + j) % 4 < 2
      const grad = horiz ? g.createLinearGradient(0, j * s, 0, j * s + s) : g.createLinearGradient(i * s, 0, i * s + s, 0)
      grad.addColorStop(0, '#16161b')
      grad.addColorStop(0.5, '#34333d')
      grad.addColorStop(1, '#16161b')
      g.fillStyle = grad
      g.fillRect(i * s + 1, j * s + 1, s - 2, s - 2)
    }
  return tex(c, true, true)
}

/** The spinning disc each propeller sweeps: soft blade trails and a faint ring at the tips. */
const discFrag = /* glsl */ `
  uniform float uAngle;
  uniform float uDir;
  uniform float uAmt;
  varying vec2 vUv;
  void main() {
    vec2 d = vUv - 0.5;
    float r = length(d) * 2.0;
    if (r > 1.0 || r < 0.12) discard;
    // two blades: a bright leading edge with a long trail behind it
    float ph = fract(uDir * (uAngle - atan(d.y, d.x)) / 3.14159265);
    float trail = exp(-ph * 5.0) * 0.6 + 0.1;
    float tip = exp(-pow((r - 0.885) / 0.018, 2.0));
    float alpha = (trail * smoothstep(0.12, 0.3, r) * (1.0 - smoothstep(0.93, 1.0, r)) * 0.22 + tip * 0.13) * uAmt;
    vec3 c = mix(vec3(0.05, 0.05, 0.07), vec3(0.47, 0.38, 1.0) * 1.2, tip);
    gl_FragColor = vec4(c, alpha);
  }
`

/** A twisted, swept propeller blade along +x from the hub, lofted through thin cambered sections. */
function bladeGeometry(seg: number) {
  const stations = 18
  const around = seg
  const pos: number[] = []
  const col3: number[] = []
  const idx: number[] = []
  const r0 = 0.014
  for (let i = 0; i <= stations; i++) {
    const t = i / stations
    const r = r0 + (PROP_R - r0) * t
    const chord = 0.012 + 0.03 * Math.sin(Math.min(1, t * 1.6) * Math.PI * 0.5) * (1 - Math.pow(t, 3) * 0.75)
    const tipRound = t > 0.94 ? Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.94) / 0.06, 2))) : 1
    const c = chord * Math.max(0.12, tipRound)
    const twist = (26 - 17 * t) * (Math.PI / 180)
    const sweep = 0.008 * Math.sin(t * Math.PI) - 0.004 * t
    const thick = c * (0.11 - 0.05 * t)
    const band = t > 0.84 && t < 0.9 // a light stripe near each tip
    for (let k = 0; k < around; k++) {
      const a = (k / around) * Math.PI * 2
      // section in (chord, thickness): an ellipse, cambered upward
      const cx = Math.cos(a) * c * 0.5
      const cy = Math.sin(a) * thick * 0.5 + (1 - Math.pow((2 * cx) / c, 2)) * c * 0.04
      const z = cx * Math.cos(twist) - cy * Math.sin(twist) + sweep
      const y = cx * Math.sin(twist) + cy * Math.cos(twist)
      pos.push(r, y, z)
      if (band) col3.push(0.72, 0.65, 1.0)
      else col3.push(0.1, 0.1, 0.12)
    }
  }
  for (let i = 0; i < stations; i++)
    for (let k = 0; k < around; k++) {
      const a = i * around + k
      const b = i * around + ((k + 1) % around)
      const c2 = a + around
      const d = b + around
      idx.push(a, c2, b, b, c2, d)
    }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new Float32BufferAttribute(col3, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/* ---------------- the drone ---------------- */

export function buildDrone(mobile: boolean): Drone {
  const group = new Group()
  group.name = 'drone'
  const body = new Group()
  group.add(body)
  const textures: Texture[] = []
  const radial = mobile ? 20 : 32
  const seg = mobile ? 3 : 5

  const ct = canopyTextures()
  const hullMap = hullTexture()
  const carbon = carbonTexture()
  carbon.repeat.set(10, 32)
  textures.push(ct.map, ct.rough, ct.emissive, hullMap, carbon)

  const canopyMat = new MeshPhysicalMaterial({
    map: ct.map,
    roughnessMap: ct.rough,
    roughness: 1,
    metalness: 0.05,
    clearcoat: 0.6,
    clearcoatRoughness: 0.22,
    emissive: glow(P.white, 2.6),
    emissiveMap: ct.emissive,
  })
  const shell = new MeshPhysicalMaterial({ color: col('#E4E3E7'), roughness: 0.36, metalness: 0.05, clearcoat: 0.55, clearcoatRoughness: 0.28 })
  const hullMat = new MeshPhysicalMaterial({ map: hullMap, roughness: 0.42, metalness: 0.05, clearcoat: 0.4, clearcoatRoughness: 0.3 })
  const joint = new MeshStandardMaterial({ color: col('#2A2931'), roughness: 0.42, metalness: 0.7 })
  const inner = new MeshStandardMaterial({ color: col('#18171C'), roughness: 0.6, metalness: 0.3, side: BackSide })
  const gasket = new MeshStandardMaterial({ color: col('#121115'), roughness: 0.85, metalness: 0 })
  const carbonMat = new MeshPhysicalMaterial({ map: carbon, color: col('#FFFFFF'), roughness: 0.38, metalness: 0.2, clearcoat: 0.9, clearcoatRoughness: 0.12 })
  const bell = new MeshStandardMaterial({ color: col('#26252D'), roughness: 0.3, metalness: 0.85 })
  const bright = new MeshStandardMaterial({ color: col('#BDBCC3'), roughness: 0.25, metalness: 1 })
  const bladeMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.1, side: DoubleSide })
  const rubber = new MeshStandardMaterial({ color: col('#141317'), roughness: 0.9, metalness: 0 })
  const glass = new MeshPhysicalMaterial({ color: col('#0B0B0F'), roughness: 0.05, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.03 })
  const violetLine = new MeshBasicMaterial({ color: glow(P.signal, 2.6) })
  const frontLed = new MeshBasicMaterial({ color: glow(P.starlight, 3.2) })
  const rearBase = glow('#E6E2FF', 2)
  // the canopy fades on its own, so its parts get their own copies of the shared materials
  const canopyShell = shell.clone()
  const canopyDark = joint.clone()

  const mesh = (geo: BufferGeometry, mat: Material, parent: Object3D = body, x = 0, y = 0, z = 0, cast = true) => {
    const m = new Mesh(geo, mat)
    m.position.set(x, y, z)
    m.castShadow = cast
    m.receiveShadow = true
    parent.add(m)
    return m
  }
  const Y = new Vector3(0, 1, 0)
  /** a turned part between two points (a tapered tube, a strut) */
  const between = (geo: BufferGeometry, mat: Material, a: Vector3, b: Vector3, parent: Object3D = body) => {
    const m = mesh(geo, mat, parent)
    m.position.copy(a).add(b).multiplyScalar(0.5)
    m.quaternion.copy(new Quaternion().setFromUnitVectors(Y, b.clone().sub(a).normalize()))
    return m
  }
  /** a turned shell: smooth and slightly swollen, tapering from rTop to rBot, top at y = 0 */
  const pod = (rTop: number, rBot: number, len: number, bulge = 0.06) => {
    const pts: Vector2[] = []
    const capT = Math.min(rTop * 0.7, len * 0.3)
    const capB = Math.min(rBot * 0.7, len * 0.3)
    for (let i = 0; i <= 6; i++) {
      const a = (i / 6) * (Math.PI / 2)
      pts.push(new Vector2(rBot * Math.sin(a), -len + capB * (1 - Math.cos(a))))
    }
    for (let i = 1; i < 10; i++) {
      const u = i / 10
      pts.push(new Vector2(rBot + (rTop - rBot) * u + Math.sin(u * Math.PI) * bulge * Math.max(rTop, rBot), -len + capB + (len - capB - capT) * u))
    }
    for (let i = 0; i <= 6; i++) {
      const a = (1 - i / 6) * (Math.PI / 2)
      pts.push(new Vector2(rTop * Math.sin(a), -capT * (1 - Math.cos(a))))
    }
    return new LatheGeometry(pts, radial)
  }

  /* ---- hull: the outer belly, its dark lining, and the rim the canopy closes on ---- */
  const nu = mobile ? 40 : 64
  const nv = mobile ? 24 : 36
  mesh(sheet(nu, nv, (u, v, o) => hullPoint(u, v, o), false), hullMat)
  mesh(sheet(nu, nv, liningPoint, false), inner, body, 0, 0, 0, false)
  mesh(rimBand(nu, 0.04, BODY.rim + 0.0002), gasket, body, 0, 0, 0, false)
  // a light line along each side of the hull, just under the seam
  const sideLine = new MeshBasicMaterial({ color: glow(P.signal, 1.8), side: DoubleSide })
  for (const sgn of [-1, 1]) {
    const pts: Vector3[] = []
    for (let i = 0; i <= 90; i++) {
      const u = 0.5 - 0.5 * Math.cos((Math.PI * i) / 90)
      if (u > 0.04 && u < 0.96) pts.push(new Vector3(sgn * halfW(u) * 1.004, BODY.rim - 0.0045, zAt(u)))
    }
    body.add(new Mesh(ribbon(pts, 0.0022), sideLine))
  }
  // standoffs the board is screwed to, down in the hull
  for (const [x, z] of [
    [-0.087, -0.085],
    [0.087, -0.085],
    [-0.087, 0.062],
    [0.087, 0.062],
  ])
    mesh(new CylinderGeometry(0.0034, 0.0034, 0.03, 16), joint, body, x, -0.02, z, false)

  /* ---- canopy: solid, then a hologram that a scan line dissolves ---- */
  const canopy = new Group()
  body.add(canopy)
  const canopyGeo = sheet(nu, nv, canopyPoint, true)
  const solid = mesh(canopyGeo, canopyMat, canopy)
  // the GPS puck on top, behind the dome's peak
  const gpsU = 0.6
  const gpsY = BODY.rim + domeH(gpsU)
  const puck = mesh(new CylinderGeometry(0.022, 0.024, 0.008, radial), canopyShell, canopy, 0, gpsY + 0.001, zAt(gpsU))
  const puckTop = mesh(new CylinderGeometry(0.017, 0.017, 0.0012, radial), canopyDark, canopy, 0, gpsY + 0.0052, zAt(gpsU), false)
  const holoMat = new ShaderMaterial({
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vN = normalize(mat3(modelMatrix) * normal);
        vV = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uAmt;
      uniform float uSweep;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        // the scan line runs from nose to tail; behind it the canopy is gone
        float behind = uSweep - vUv.x;
        if (behind > 0.0) discard;
        float front = exp(-pow(behind / 0.012, 2.0));
        float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
        float rows = smoothstep(0.6, 1.0, sin(vUv.x * 260.0 - uTime * 5.0));
        float cols = smoothstep(0.92, 1.0, sin(vUv.y * 140.0));
        vec3 c = vec3(0.474, 0.381, 1.0) * (0.06 + f * 0.9 + rows * 0.1 + cols * 0.08) + vec3(0.8, 0.75, 1.0) * front * 3.0;
        gl_FragColor = vec4(c * uAmt, 1.0);
      }
    `,
    uniforms: { uAmt: { value: 0 }, uSweep: { value: -0.1 }, uTime: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
  })
  const holo = new Mesh(canopyGeo, holoMat)
  holo.visible = false
  canopy.add(holo)
  const fadeMats = [canopyMat, canopyShell, canopyDark]

  /* ---- arms, nacelles, motors, propellers, legs ---- */
  const props: { g: Group; dir: number; disc: ShaderMaterial; blades: Mesh }[] = []
  const bladeGeo = bladeGeometry(mobile ? 8 : 12)
  const discGeo = new CircleGeometry(PROP_R * 1.02, 48).rotateX(-Math.PI / 2)
  const ledsRear: MeshBasicMaterial[] = []
  MOTORS.forEach(([mx, mz], i) => {
    const sx = Math.sign(mx)
    const front = mz < 0
    // the arm leaves the hull below the rim and runs out to the nacelle
    const za = front ? -0.15 : 0.13
    const root = new Vector3(sx * halfW(uAt(za)) * 0.7, BODY.rim - 0.022, za)
    const tip = new Vector3(mx, NACELLE_Y - 0.004, mz)
    between(new CylinderGeometry(0.0115, 0.0155, root.distanceTo(tip), radial, 1), carbonMat, root, tip)
    // a shell fairing where the arm meets the body
    const dir = tip.clone().sub(root).normalize()
    const fairing = mesh(pod(0.021, 0.016, 0.085, 0.05), shell, body)
    fairing.position.copy(root).addScaledVector(dir, 0.012)
    fairing.quaternion.setFromUnitVectors(new Vector3(0, -1, 0), dir)
    const collar = mesh(new TorusGeometry(0.0158, 0.0016, 6, radial), joint, body)
    collar.position.copy(root).addScaledVector(dir, 0.095)
    collar.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), dir)

    // the nacelle: a turned shell with a light ring round its top
    const nac = new Group()
    nac.position.set(mx, NACELLE_Y, mz)
    body.add(nac)
    const nacH = 0.036
    mesh(pod(0.03, 0.024, nacH, 0.04), shell, nac, 0, nacH * 0.5, 0)
    mesh(new CylinderGeometry(0.0295, 0.0295, 0.004, radial), joint, nac, 0, nacH * 0.5 + 0.002, 0)
    mesh(new TorusGeometry(0.0298, 0.0011, 6, radial), violetLine, nac, 0, nacH * 0.5 - 0.001, 0, false).rotation.x = Math.PI / 2
    // the motor: a dark bell with a machined edge and vents in its top
    const mY = nacH * 0.5 + 0.004
    mesh(new CylinderGeometry(0.0255, 0.0262, 0.021, radial), bell, nac, 0, mY + 0.0105, 0)
    mesh(new TorusGeometry(0.0252, 0.0012, 6, radial), bright, nac, 0, mY + 0.021, 0).rotation.x = Math.PI / 2
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2
      const v = mesh(new RoundedBoxGeometry(0.012, 0.001, 0.0045, 1, 0.0008), gasket, nac, Math.cos(a) * 0.015, mY + 0.0212, Math.sin(a) * 0.015, false)
      v.rotation.y = -a
    }
    // the propeller: hub, spinner and two blades, with the disc they sweep
    const pg = new Group()
    pg.position.set(0, mY + 0.025, 0)
    nac.add(pg)
    mesh(new CylinderGeometry(0.012, 0.013, 0.008, radial), bell, pg)
    mesh(new SphereGeometry(0.011, radial, 12, 0, Math.PI * 2, 0, Math.PI / 2), shell, pg, 0, 0.004, 0)
    const blades = new Mesh(bladeGeo, bladeMat)
    const b2 = new Mesh(bladeGeo, bladeMat)
    b2.rotation.y = Math.PI
    blades.add(b2)
    blades.castShadow = b2.castShadow = true
    pg.add(blades)
    const discMat = new ShaderMaterial({
      vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: discFrag,
      uniforms: { uAngle: { value: 0 }, uDir: { value: i === 0 || i === 3 ? 1 : -1 }, uAmt: { value: 1 } },
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    })
    const disc = new Mesh(discGeo, discMat)
    disc.position.y = 0.002
    pg.add(disc)
    props.push({ g: pg, dir: i === 0 || i === 3 ? 1 : -1, disc: discMat, blades })

    // a landing leg under the nacelle, angled out, with a rubber foot
    const legTop = new Vector3(mx, NACELLE_Y - nacH * 0.4, mz)
    const legFoot = new Vector3(mx + sx * 0.028, NACELLE_Y - 0.15, mz + (front ? -0.02 : 0.02))
    between(new CylinderGeometry(0.0055, 0.0085, legTop.distanceTo(legFoot), radial), joint, legTop, legFoot)
    mesh(new SphereGeometry(0.0095, radial, 12), rubber, body, legFoot.x, legFoot.y, legFoot.z).scale.set(1, 0.6, 1.5)
    // a light on the outside of each nacelle: violet at the front, white at the back
    const led = front ? frontLed : new MeshBasicMaterial({ color: rearBase.clone() })
    if (!front) ledsRear.push(led)
    const l = mesh(new SphereGeometry(0.0042, 16, 10), led, nac, sx * 0.024, -0.004, front ? -0.014 : 0.014, false)
    l.scale.set(1, 0.6, 1)
  })

  /* ---- the gimbal camera under the nose ---- */
  const gu = 0.13
  const gz = zAt(gu)
  const gy = BODY.rim - bellyD(gu) * 0.92
  const yoke = new Group()
  yoke.position.set(0, gy, gz)
  body.add(yoke)
  mesh(new CylinderGeometry(0.012, 0.014, 0.014, radial), joint, yoke, 0, -0.004, 0)
  mesh(new RoundedBoxGeometry(0.074, 0.006, 0.016, seg, 0.0025), joint, yoke, 0, -0.013, 0)
  for (const s of [-1, 1]) mesh(new RoundedBoxGeometry(0.006, 0.05, 0.02, seg, 0.0025), joint, yoke, s * 0.034, -0.036, 0)
  const pitch = new Group()
  pitch.position.set(0, -0.046, 0)
  yoke.add(pitch)
  mesh(new RoundedBoxGeometry(0.056, 0.046, 0.052, seg, 0.012), shell, pitch)
  for (const s of [-1, 1]) mesh(new CylinderGeometry(0.008, 0.008, 0.006, radial), joint, pitch, s * 0.03, 0, 0).rotation.z = Math.PI / 2
  const barrel = mesh(new CylinderGeometry(0.017, 0.0175, 0.012, radial), joint, pitch, 0, 0, -0.03)
  barrel.rotation.x = Math.PI / 2
  const lensGlass = mesh(new CylinderGeometry(0.0128, 0.0128, 0.002, radial), glass, pitch, 0, 0, -0.0362, false)
  lensGlass.rotation.x = Math.PI / 2
  // a violet ring round the lens (a torus faces z, like the lens)
  mesh(new TorusGeometry(0.0142, 0.0008, 6, radial), violetLine, pitch, 0, 0, -0.0365, false)
  const lens = new Object3D()
  lens.position.set(0, 0, -0.04)
  pitch.add(lens)

  /* ---- per frame ---- */
  const tmp = new Vector3()
  const local = new Vector3()
  let canopyShown = 1
  const update = (p: number, t: number, target: Vector3 | null, look: number) => {
    // propellers: they spin the whole time the drone is in the air
    props.forEach((pr) => {
      const a = t * 46 * pr.dir
      pr.blades.rotation.y = a
      pr.disc.uniforms.uAngle.value = a
    })
    // the rear lights breathe
    const pulse = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(t * 2.2), 6)
    ledsRear.forEach((m) => m.color.copy(rearBase).multiplyScalar(pulse))

    // the gimbal looks at the target (pitch only; the drone yaws with the road)
    let pitchTo = -0.12
    if (target && look > 0.001) {
      group.updateMatrixWorld()
      local.copy(target)
      yoke.worldToLocal(local)
      tmp.set(0, -0.046, 0)
      local.sub(tmp)
      const want = Math.atan2(local.y, -local.z)
      pitchTo = -0.12 + (Math.max(-1.3, Math.min(0.2, want)) + 0.12) * look
    }
    pitch.rotation.x = pitchTo

    // the canopy: solid, crossfading to a hologram, lifting, then dissolved by a scan from nose to tail
    const toHolo = smoothstep(BEATS.canopy[0], BEATS.canopy[1], p)
    const lift = smootherstep(BEATS.canopyLift[0], BEATS.canopyLift[1], p)
    const sweep = clamp01((p - BEATS.dissolve[0]) / (BEATS.dissolve[1] - BEATS.dissolve[0]))
    canopy.position.y = lift * 0.05
    canopy.rotation.x = lift * 0.06
    const solidA = 1 - toHolo
    if (solidA !== canopyShown) {
      canopyShown = solidA
      fadeMats.forEach((m) => {
        m.transparent = solidA < 0.999
        m.opacity = solidA
        m.depthWrite = solidA > 0.6
      })
      solid.visible = puck.visible = puckTop.visible = solidA > 0.002
    }
    holo.visible = toHolo > 0.002 && sweep < 1
    holoMat.uniforms.uAmt.value = toHolo * (1 - smoothstep(0.85, 1, sweep))
    holoMat.uniforms.uSweep.value = -0.05 + 1.1 * sweep
    holoMat.uniforms.uTime.value = t
  }

  return { group, body, textures, lens, update }
}

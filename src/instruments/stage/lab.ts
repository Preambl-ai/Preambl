import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  RepeatWrapping,
  ShaderMaterial,
  SRGBColorSpace,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  type Material,
  type Texture,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { BITS, col, glow, P } from '@/story/stage/math'
import { BASE, BEAM, BENCH_Y, BORE, BOX, CRYSTAL, DYNODES, PMT, RINGS, SOURCE } from './dims'

const LAVENDER = 'vec3(0.474, 0.381, 1.0)'

export interface Lab {
  group: Group
  textures: Texture[]
  /** the drive rings in the bore: their glow is set every frame */
  rings: InstancedMesh
  crystal: ShaderMaterial
  dynodes: MeshStandardMaterial
  cable: { curve: CatmullRomCurve3; glow: ShaderMaterial }
  /** the source's status bars and light band */
  status: MeshBasicMaterial[]
  /** the lit slot the display rises from */
  emitter: MeshBasicMaterial
  /** world points for the labels */
  anchors: { source: Vector3; crystal: Vector3; pmt: Vector3; box: Vector3 }
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d') as CanvasRenderingContext2D] as const
}
function tex(c: HTMLCanvasElement, srgb = true) {
  const t = new CanvasTexture(c)
  if (srgb) t.colorSpace = SRGBColorSpace
  t.anisotropy = 8
  return t
}

/** The bench top: a tapped-hole grid like an optical table, with a faint lavender line every half metre. */
function benchTextures() {
  const N = 512
  const holes = 20
  const [c, g] = canvas(N, N)
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, N, N)
  const step = N / holes
  for (let i = 0; i < holes; i++)
    for (let j = 0; j < holes; j++) {
      g.fillStyle = '#2a2a30'
      g.beginPath()
      g.arc((i + 0.5) * step, (j + 0.5) * step, step * 0.17, 0, Math.PI * 2)
      g.fill()
    }
  const [e, h] = canvas(N, N)
  h.fillStyle = '#000'
  h.fillRect(0, 0, N, N)
  h.fillStyle = '#fff'
  h.fillRect(0, 0, N, 2)
  h.fillRect(0, 0, 2, N)
  const map = tex(c)
  const emissive = tex(e)
  for (const t of [map, emissive]) {
    t.wrapS = t.wrapT = RepeatWrapping
    t.repeat.set(24, 24)
  }
  return { map, emissive }
}

/** The source's shell: panel seams, a vent grille and the radiation mark, painted round the body. */
function shellTexture() {
  const W = 1024
  const H = 512
  const [c, g] = canvas(W, H)
  g.fillStyle = '#ffffff'
  g.fillRect(0, 0, W, H)
  g.strokeStyle = 'rgba(0,0,0,0.22)'
  g.lineWidth = 2
  // seams round the body (u is round, v along the axis)
  for (const v of [0.18, 0.62]) {
    g.beginPath()
    g.moveTo(0, v * H)
    g.lineTo(W, v * H)
    g.stroke()
  }
  for (const u of [0.125, 0.375, 0.625, 0.875]) {
    g.beginPath()
    g.moveTo(u * W, 0.18 * H)
    g.lineTo(u * W, 0.62 * H)
    g.stroke()
  }
  // vents on the upper flank
  g.fillStyle = 'rgba(0,0,0,0.5)'
  for (let i = 0; i < 9; i++) g.fillRect(0.53 * W, (0.28 + i * 0.03) * H, 0.07 * W, 0.012 * H)
  // the radiation mark on the side that faces the bench
  const cx = 0.25 * W
  const cy = 0.42 * H
  const R = 0.075 * H
  g.fillStyle = 'rgba(20,20,26,0.82)'
  for (let k = 0; k < 3; k++) {
    const a = -Math.PI / 2 + (k * 2 * Math.PI) / 3
    g.beginPath()
    g.moveTo(cx, cy)
    g.arc(cx, cy, R, a - Math.PI / 6, a + Math.PI / 6)
    g.closePath()
    g.fill()
  }
  g.fillStyle = '#ffffff'
  g.beginPath()
  g.arc(cx, cy, R * 0.3, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = 'rgba(20,20,26,0.82)'
  g.beginPath()
  g.arc(cx, cy, R * 0.2, 0, Math.PI * 2)
  g.fill()
  g.strokeStyle = 'rgba(20,20,26,0.5)'
  g.lineWidth = 2
  g.beginPath()
  g.arc(cx, cy, R * 1.35, 0, Math.PI * 2)
  g.stroke()
  return tex(c)
}

/** Lines along the bore, so the walls read as they rush past. */
function boreTexture() {
  const [c, g] = canvas(256, 64)
  g.fillStyle = '#000'
  g.fillRect(0, 0, 256, 64)
  for (let i = 0; i < 16; i++) {
    g.fillStyle = i % 4 === 0 ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.22)'
    g.fillRect(i * 16, 0, i % 4 === 0 ? 2 : 1, 64)
  }
  const t = tex(c)
  t.wrapS = t.wrapT = RepeatWrapping
  return t
}

/** The instrument box's front panel: the mark, a row of status lights, the vent slots. */
function panelTexture() {
  const W = 1024
  const H = 256
  const [c, g] = canvas(W, H)
  g.fillStyle = '#1a191f'
  g.fillRect(0, 0, W, H)
  g.fillStyle = 'rgba(255,255,255,0.78)'
  g.font = `700 ${H * 0.16}px "JetBrains Mono", ui-monospace, monospace`
  g.textBaseline = 'middle'
  g.fillText('PREAMBL', W * 0.06, H * 0.42)
  g.fillStyle = 'rgba(255,255,255,0.35)'
  g.font = `500 ${H * 0.085}px "JetBrains Mono", ui-monospace, monospace`
  g.fillText('PULSE CLASSIFIER', W * 0.06, H * 0.64)
  g.fillStyle = 'rgba(0,0,0,0.6)'
  for (let i = 0; i < 14; i++) g.fillRect(W * (0.56 + i * 0.028), H * 0.3, W * 0.012, H * 0.4)
  return tex(c)
}

/**
 * The bench and everything on it: the particle source, the detector (crystal, tube, base), the
 * cable to the instrument box, and the box the board sits in. Built in world space.
 */
export function buildLab(mobile: boolean): Lab {
  const group = new Group()
  group.name = 'lab'
  const textures: Texture[] = []
  const std = (hex: string, roughness: number, metalness: number) => new MeshStandardMaterial({ color: col(hex), roughness, metalness })
  const add = <T extends Mesh>(m: T, cast = true, parent: Object3D = group) => {
    m.castShadow = cast
    m.receiveShadow = true
    parent.add(m)
    return m
  }
  /** A turned part along the beam: profile points are [radius, x]. */
  const lathe = (pts: [number, number][], mat: Material, segs = 64) => {
    // profiles run both ways along the axis (the bore runs back inside the body), so both faces draw
    mat.side = DoubleSide
    const geo = new LatheGeometry(
      pts.map(([r, x]) => new Vector2(r, x)),
      segs,
    ).rotateZ(-Math.PI / 2)
    const m = add(new Mesh(geo, mat))
    m.position.set(0, BEAM.y, BEAM.z)
    return m
  }
  const alongX = <T extends CylinderGeometry | TorusGeometry>(g: T) => (g instanceof TorusGeometry ? g.rotateY(Math.PI / 2) : g.rotateZ(-Math.PI / 2))

  /* ---- the bench ---- */
  const bench = benchTextures()
  textures.push(bench.map, bench.emissive)
  const benchMat = new MeshStandardMaterial({
    color: col('#0B0B0F'),
    map: bench.map,
    emissive: new Color(0.474, 0.381, 1.0),
    emissiveMap: bench.emissive,
    emissiveIntensity: 0.14,
    roughness: 0.8,
    metalness: 0.1,
    envMapIntensity: 0.08,
  })
  const benchTop = add(new Mesh(new PlaneGeometry(12, 12).rotateX(-Math.PI / 2), benchMat), false)
  benchTop.position.set(-1.0, BENCH_Y, -0.6)

  /* ---- the particle source ---- */
  const sTex = shellTexture()
  textures.push(sTex)
  const shell = new MeshStandardMaterial({ color: col('#DAD9DF'), map: sTex, roughness: 0.36, metalness: 0.05 })
  const dark = std('#1A1A20', 0.45, 0.55)
  const R = SOURCE.r
  // back cap with cooling fins
  lathe(
    [
      [0.0001, SOURCE.back],
      [0.142, SOURCE.back],
      [0.152, SOURCE.back + 0.01],
      [0.152, -2.66],
    ],
    dark,
  )
  const fins = new InstancedMesh(new BoxGeometry(0.075, 0.012, 0.004), dark, 16)
  const o = new Object3D()
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2
    o.position.set(-2.715, BEAM.y + Math.cos(a) * 0.16, BEAM.z + Math.sin(a) * 0.16)
    o.rotation.set(a, 0, 0)
    o.updateMatrix()
    fins.setMatrixAt(i, o.matrix)
  }
  fins.castShadow = true
  group.add(fins)
  // the shell in two sections, with a lit band between them
  lathe(
    [
      [0.152, -2.66],
      [R - 0.003, -2.655],
      [R, -2.64],
      [R, -2.215],
      [R - 0.005, -2.208],
    ],
    shell,
  )
  lathe(
    [
      [R - 0.005, -2.208],
      [R - 0.012, -2.203],
      [R - 0.012, -2.187],
      [R - 0.005, -2.182],
    ],
    dark,
  )
  const bandMat = new MeshBasicMaterial({ color: glow(P.signal, 2.2) })
  add(new Mesh(alongX(new TorusGeometry(R - 0.011, 0.0035, 8, 96)), bandMat), false).position.set(-2.195, BEAM.y, BEAM.z)
  lathe(
    [
      [R - 0.005, -2.182],
      [R, -2.175],
      [R, SOURCE.nozzle + 0.02],
      [R - 0.006, SOURCE.nozzle],
    ],
    shell,
  )
  // the nozzle tapers to the muzzle
  lathe(
    [
      [R - 0.006, SOURCE.nozzle],
      [R - 0.03, SOURCE.nozzle + 0.04],
      [0.095, -1.72],
      [0.088, -1.7],
    ],
    shell,
  )
  // the muzzle, and the bore inside it all the way back
  const muzzleMat = std('#2A2A31', 0.3, 0.9)
  lathe(
    [
      [0.088, -1.7],
      [0.086, -1.665],
      [0.078, SOURCE.muzzle],
      [0.062, SOURCE.muzzle],
      [BORE.r, SOURCE.muzzle - 0.006],
    ],
    muzzleMat,
  )
  const bTex = boreTexture()
  bTex.repeat.set(1, 6)
  textures.push(bTex)
  const boreMat = new MeshStandardMaterial({
    color: col('#060609'),
    roughness: 0.42,
    metalness: 0.6,
    envMapIntensity: 0.15,
    emissive: new Color(0.474, 0.381, 1.0),
    emissiveMap: bTex,
    emissiveIntensity: 0.22,
  })
  const bore = lathe(
    [
      [BORE.r, SOURCE.muzzle - 0.006],
      [BORE.r, BORE.x0],
      [0.0001, BORE.x0],
    ],
    boreMat,
  )
  bore.castShadow = false
  bore.receiveShadow = false
  // the muzzle's light ring
  add(new Mesh(alongX(new TorusGeometry(0.07, 0.0022, 8, 80)), new MeshBasicMaterial({ color: glow(P.starlight, 2.4) })), false).position.set(
    SOURCE.muzzle - 0.0005,
    BEAM.y,
    BEAM.z,
  )
  // the drive rings down the bore
  const rings = new InstancedMesh(alongX(new TorusGeometry(BORE.r - 0.0045, 0.0026, 10, 64)), new MeshBasicMaterial({ color: 0xffffff }), RINGS.length)
  RINGS.forEach((x, i) => {
    o.position.set(x, BEAM.y, BEAM.z)
    o.rotation.set(0, 0, 0)
    o.updateMatrix()
    rings.setMatrixAt(i, o.matrix)
    rings.setColorAt(i, new Color(0, 0, 0))
  })
  group.add(rings)
  // two saddles under the body
  for (const x of [-2.52, -2.02]) {
    const h = BEAM.y - R * 0.55 - BENCH_Y
    add(new Mesh(new RoundedBoxGeometry(0.08, h, 0.26, 2, 0.01), dark)).position.set(x, BENCH_Y + h / 2, BEAM.z)
  }
  // the status panel on the flank facing the bench: eight bars reading 1010 0101
  const panel = add(new Mesh(new RoundedBoxGeometry(0.2, 0.07, 0.012, 2, 0.004), std('#141418', 0.4, 0.3)))
  panel.position.set(-2.42, BEAM.y + 0.035, BEAM.z + R - 0.002)
  const status: MeshBasicMaterial[] = []
  BITS.forEach((b, i) => {
    const m = new MeshBasicMaterial({ color: glow(P.signal, b ? 2.6 : 0.7) })
    status.push(m)
    const h = b ? 0.036 : 0.014
    add(new Mesh(new BoxGeometry(0.009, h, 0.002), m), false).position.set(-2.493 + i * 0.021, BEAM.y + 0.035 - 0.018 + h / 2, BEAM.z + R + 0.0055)
  })
  status.push(bandMat)
  // conduits from the back cap down to the bench
  const conduit = std('#1E1E24', 0.5, 0.2)
  for (const dz of [-0.06, 0.06]) {
    const c = new CatmullRomCurve3([
      new Vector3(SOURCE.back - 0.002, BEAM.y + 0.04, BEAM.z + dz),
      new Vector3(SOURCE.back - 0.08, BEAM.y + 0.02, BEAM.z + dz * 1.4),
      new Vector3(SOURCE.back - 0.16, BENCH_Y + 0.05, BEAM.z + dz * 2.2),
      new Vector3(SOURCE.back - 0.4, BENCH_Y + 0.012, BEAM.z + dz * 3.5),
    ])
    add(new Mesh(new TubeGeometry(c, 40, 0.011, 10), conduit))
  }

  /* ---- the detector: crystal, photomultiplier tube, base ---- */
  // the crystal: clear, faintly violet, lit from inside by the flash
  const crystal = new ShaderMaterial({
    uniforms: { uFlash: { value: 0 }, uHit: { value: new Vector3() } },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV; varying vec3 vW;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        vV = normalize(cameraPosition - w.xyz);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uFlash; uniform vec3 uHit;
      varying vec3 vN; varying vec3 vV; varying vec3 vW;
      void main() {
        float f = pow(1.0 - abs(dot(normalize(vN), vV)), 2.0);
        float near = exp(-pow(length(vW - uHit) / 0.05, 2.0));
        vec3 c = ${LAVENDER} * (0.06 + f * 0.5) + vec3(0.8, 0.75, 1.0) * uFlash * (0.25 + near * 1.6 + f * 0.6);
        gl_FragColor = vec4(c, 0.16 + f * 0.5 + uFlash * 0.4);
      }`,
  })
  const crystalMesh = add(new Mesh(alongX(new CylinderGeometry(CRYSTAL.r, CRYSTAL.r, CRYSTAL.x1 - CRYSTAL.x0, 64, 1)), crystal), false)
  crystalMesh.position.set((CRYSTAL.x0 + CRYSTAL.x1) / 2, BEAM.y, BEAM.z)
  crystalMesh.receiveShadow = false
  crystalMesh.renderOrder = 2
  const metal = std('#B9B8BF', 0.3, 1)
  // the entrance window's retaining ring, and the coupling ring to the tube
  add(new Mesh(alongX(new TorusGeometry(CRYSTAL.r + 0.001, 0.003, 10, 80)), metal)).position.set(CRYSTAL.x0, BEAM.y, BEAM.z)
  add(new Mesh(alongX(new CylinderGeometry(CRYSTAL.r + 0.004, CRYSTAL.r + 0.004, 0.012, 64, 1, true)), metal)).position.set(CRYSTAL.x1, BEAM.y, BEAM.z)

  // the tube's shield, cut away on the side facing the camera so the inside shows
  const shieldMat = std('#25242B', 0.42, 0.75)
  shieldMat.side = DoubleSide
  const open = Math.PI / 2.6
  const len = PMT.x1 - PMT.x0
  add(new Mesh(alongX(new CylinderGeometry(PMT.r, PMT.r, len, 64, 1, true, (7 * Math.PI) / 4 + open, Math.PI * 2 - 2 * open)), shieldMat)).position.set(
    (PMT.x0 + PMT.x1) / 2,
    BEAM.y,
    BEAM.z,
  )
  for (const x of [PMT.x0 + 0.004, PMT.x1 - 0.004]) add(new Mesh(alongX(new TorusGeometry(PMT.r, 0.0035, 10, 80)), metal)).position.set(x, BEAM.y, BEAM.z)
  // the glass envelope
  const glass = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: crystal.vertexShader,
    fragmentShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV;
      void main() {
        float f = pow(1.0 - abs(dot(normalize(vN), vV)), 3.0);
        gl_FragColor = vec4(vec3(0.75, 0.74, 0.86) * (0.05 + f * 0.6), 0.05 + f * 0.45);
      }`,
  })
  const env = add(new Mesh(alongX(new CylinderGeometry(PMT.glass, PMT.glass, len - 0.012, 48, 1)), glass), false)
  env.position.set((PMT.x0 + PMT.x1) / 2, BEAM.y, BEAM.z)
  env.renderOrder = 3
  // the photocathode on the inside of the window, and the dynode chain behind it
  add(new Mesh(alongX(new CylinderGeometry(PMT.glass - 0.002, PMT.glass - 0.002, 0.0015, 48)), std('#3A2F6E', 0.25, 0.8))).position.set(
    PMT.x0 + 0.008,
    BEAM.y,
    BEAM.z,
  )
  const dynodes = std('#C8C7CE', 0.28, 1)
  dynodes.emissive = new Color(0.474, 0.381, 1.0)
  dynodes.emissiveIntensity = 0
  DYNODES.forEach(([x, y], i) => {
    const d = add(new Mesh(new BoxGeometry(0.014, 0.0022, 0.026), dynodes))
    d.position.set(x, BEAM.y + y, BEAM.z)
    d.rotation.z = (i % 2 ? 1 : -1) * 0.55
  })
  // the anode
  add(new Mesh(new BoxGeometry(0.004, 0.018, 0.022), dynodes)).position.set(PMT.x1 - 0.026, BEAM.y, BEAM.z)
  // the base: socket, divider housing and the signal connector
  lathe(
    [
      [PMT.r, PMT.x1],
      [BASE.r, PMT.x1 + 0.004],
      [BASE.r, BASE.x1 - 0.004],
      [BASE.r - 0.006, BASE.x1],
      [0.0001, BASE.x1],
    ],
    std('#17161B', 0.5, 0.35),
  )
  lathe(
    [
      [0.0065, BASE.x1],
      [0.0065, BASE.x1 + 0.016],
      [0.0001, BASE.x1 + 0.016],
    ],
    metal,
    24,
  )
  // V-blocks under the crystal and the tube
  for (const x of [-0.6, -0.38]) {
    const h = BEAM.y - PMT.r * 0.8 - BENCH_Y
    add(new Mesh(new RoundedBoxGeometry(0.05, h, 0.11, 2, 0.006), dark)).position.set(x, BENCH_Y + h / 2, BEAM.z)
  }

  /* ---- the cable from the tube's base to the box ---- */
  const cy = BENCH_Y + 0.006
  const curve = new CatmullRomCurve3(
    [
      [BASE.x1 + 0.014, BEAM.y, BEAM.z],
      [BASE.x1 + 0.06, BEAM.y - 0.005, BEAM.z + 0.01],
      [-0.13, 0.07, BEAM.z + 0.06],
      [-0.1, cy, BEAM.z + 0.16],
      [-0.085, cy, -0.5],
      [-0.07, cy, -0.26],
      [-0.06, cy + 0.004, BOX.z0 - 0.05],
      [-0.06, -0.012, BOX.z0 - 0.016],
      [-0.06, -0.012, BOX.z0 - 0.004],
    ].map(([x, y, z]) => new Vector3(x, y, z)),
    false,
    'centripetal',
  )
  add(new Mesh(new TubeGeometry(curve, 240, 0.0034, 10), std('#141318', 0.48, 0.15)))
  const cableGlow = new ShaderMaterial({
    uniforms: { uHead: { value: -1 }, uAmt: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    vertexShader: /* glsl */ `
      varying float vU;
      void main() { vU = uv.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uHead; uniform float uAmt; varying float vU;
      void main() {
        float d = uHead - vU;
        float hd = d / 0.012;
        float head = exp(-hd * hd);
        float trail = d > 0.0 ? exp(-d / 0.05) * 0.5 : 0.0;
        float a = (head * 4.5 + trail) * uAmt;
        if (!(a > 0.003)) discard;
        gl_FragColor = vec4(${LAVENDER} * a, 1.0);
      }`,
  })
  const glowTube = add(new Mesh(new TubeGeometry(curve, 240, 0.0056, 10), cableGlow), false)
  glowTube.receiveShadow = false
  glowTube.frustumCulled = false

  /* ---- the instrument box round the board ---- */
  const boxMat = std('#1C1B21', 0.46, 0.6)
  const pTex = panelTexture()
  textures.push(pTex)
  const front = new MeshStandardMaterial({ map: pTex, roughness: 0.45, metalness: 0.5 })
  const H = BOX.top - BENCH_Y
  const W = BOX.wall
  const D = BOX.z1 - BOX.z0
  const yMid = BENCH_Y + H / 2
  // floor, side walls, rear wall, front panel
  add(new Mesh(new BoxGeometry(BOX.x * 2, BOX.floor - BENCH_Y, D), boxMat)).position.set(0, (BOX.floor + BENCH_Y) / 2, (BOX.z0 + BOX.z1) / 2)
  for (const sx of [-1, 1]) add(new Mesh(new RoundedBoxGeometry(W, H, D, 2, 0.002), boxMat)).position.set(sx * (BOX.x - W / 2), yMid, (BOX.z0 + BOX.z1) / 2)
  add(new Mesh(new RoundedBoxGeometry(BOX.x * 2, H, W, 2, 0.002), boxMat)).position.set(0, yMid, BOX.z0 + W / 2)
  add(new Mesh(new BoxGeometry(BOX.x * 2, H, W), [boxMat, boxMat, boxMat, boxMat, front, boxMat])).position.set(0, yMid, BOX.z1 - W / 2)
  // the signal input on the rear wall
  const bnc = add(new Mesh(new CylinderGeometry(0.0062, 0.0062, 0.012, 24).rotateX(Math.PI / 2), metal))
  bnc.position.set(-0.06, -0.012, BOX.z0 - 0.004)
  // status lights on the front panel
  const led = new MeshBasicMaterial({ color: glow(P.signal, 2.6) })
  status.push(led)
  for (let i = 0; i < 3; i++) add(new Mesh(new BoxGeometry(0.004, 0.0024, 0.001), i === 0 ? led : new MeshBasicMaterial({ color: glow(P.starlight, 0.6) })), false).position.set(0.07 + i * 0.008, yMid + 0.008, BOX.z1 + 0.0005)
  // standoffs holding the board above the floor
  for (const [x, z] of [
    [-0.088, -0.09],
    [0.088, -0.09],
    [-0.088, 0.066],
    [0.088, 0.066],
  ])
    add(new Mesh(new CylinderGeometry(0.003, 0.003, -0.0058 - BOX.floor, 12), metal)).position.set(x, (BOX.floor - 0.0058) / 2, z)
  // the display's emitter: a lit slot along the top of the rear wall
  const emitter = new MeshBasicMaterial({ color: glow(P.starlight, 1.8), transparent: true, opacity: 0 })
  add(new Mesh(new BoxGeometry(BOX.x * 1.6, 0.0016, 0.003), emitter), false).position.set(0, BOX.top + 0.0009, BOX.z0 + W / 2)

  if (mobile) fins.count = 8

  return {
    group,
    textures,
    rings,
    crystal,
    dynodes,
    cable: { curve, glow: cableGlow },
    status,
    emitter,
    anchors: {
      source: new Vector3(-1.9, BEAM.y + R, BEAM.z),
      crystal: new Vector3((CRYSTAL.x0 + CRYSTAL.x1) / 2, BEAM.y + CRYSTAL.r, BEAM.z),
      pmt: new Vector3(-0.4, BEAM.y + PMT.r, BEAM.z),
      box: new Vector3(BOX.x * 0.6, BOX.top, BOX.z1),
    },
  }
}

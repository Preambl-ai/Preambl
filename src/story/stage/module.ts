import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  CapsuleGeometry,
  CatmullRomCurve3,
  Curve,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Path,
  PlaneGeometry,
  Shape,
  TubeGeometry,
  Vector3,
  type Material,
  type Texture,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { boardLayout, substrateCaps, type Part, type Passive, type Region } from './board'
import { BATTERY, BOARD, BOARD_Y, DIE, MEM, MEM_SIZE, PKG } from './dims'
import { clamp01, col, glow, P, rng, smootherstep, windowed } from './math'
import {
  batteryTexture,
  boardTextures,
  brushedTexture,
  busGlowTexture,
  flexTexture,
  lidTexture,
  packageTexture,
  pulseTexture,
  shieldTexture,
  substrateTexture,
} from './textures'

/**
 * The compute module in the robot's chest, built in the board frame (board surface in xz,
 * the die facing +y). The stage stands it upright. The die itself is part of the chip.
 */
/** The scroll windows the module animates over. */
export interface ModuleBeats {
  heatsinkOff: readonly [number, number]
  lidOff: readonly [number, number]
  /** weights flowing from memory to the processor: in, in, out, out */
  streams: readonly [number, number, number, number]
}

export interface Module {
  group: Group
  textures: Texture[]
  /** in the board frame */
  anchors: { memory: Vector3; processor: Vector3; battery: Vector3; stream: Vector3 }
  update(p: number, t: number): void
}

/** Fades a set of materials together. Fully opaque materials go back to the opaque pass. */
function fader(mats: Material[]) {
  mats.forEach((m) => (m.transparent = true))
  let last = -1
  return (a: number, root: Object3D) => {
    if (a === last) return
    last = a
    root.visible = a > 0.002
    mats.forEach((m) => {
      m.opacity = a
      m.depthWrite = a > 0.6
    })
  }
}

/** A flat ribbon along a curve: flex cables. v runs from 0 at the first point to 1 at the last. */
function ribbon(points: Pt3[], width: number, side: Vector3, segs = 40) {
  const curve = new CatmullRomCurve3(
    points.map((p) => new Vector3(...p)),
    false,
    'centripetal',
  )
  const pos: number[] = []
  const nor: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  const p = new Vector3()
  const t = new Vector3()
  const n = new Vector3()
  const s = new Vector3()
  for (let i = 0; i <= segs; i++) {
    const u = i / segs
    curve.getPointAt(u, p)
    curve.getTangentAt(u, t)
    n.crossVectors(t, side).normalize()
    s.crossVectors(n, t).normalize()
    for (const k of [-0.5, 0.5]) {
      pos.push(p.x + s.x * width * k, p.y + s.y * width * k, p.z + s.z * width * k)
      nor.push(n.x, n.y, n.z)
      uv.push(k + 0.5, u)
    }
    if (i < segs) {
      const a = i * 2
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  return g
}
type Pt3 = [number, number, number]

/** A coil spring standing on y = 0. */
class Helix extends Curve<Vector3> {
  r: number
  h: number
  turns: number
  constructor(r: number, h: number, turns: number) {
    super()
    this.r = r
    this.h = h
    this.turns = turns
  }
  getPoint(t: number, target = new Vector3()) {
    const a = t * this.turns * Math.PI * 2
    return target.set(Math.cos(a) * this.r, t * this.h, Math.sin(a) * this.r)
  }
}

/** What differs between machines: whether the board has its own battery, and the mark on the processor's lid. */
export interface ModuleOptions {
  battery?: boolean
  lidMark?: string
}

export function buildModule(mobile: boolean, BEATS: ModuleBeats, opts: ModuleOptions = {}): Module {
  const group = new Group()
  group.name = 'module'
  const textures: Texture[] = []
  const o = new Object3D()
  const L = boardLayout()
  const top = BOARD_Y
  const std = (hex: string, roughness: number, metalness: number) => new MeshStandardMaterial({ color: col(hex), roughness, metalness })
  const add = <T extends Mesh>(m: T, cast = true, parent: Object3D = group) => {
    m.castShadow = cast
    m.receiveShadow = true
    parent.add(m)
    return m
  }
  /** Instances of a geometry at parts' footprints, each standing on the board. */
  const instance = (parts: (Part & { lift?: number })[], geo: BufferGeometry, mat: Material | Material[], unit: boolean, lift = 0) => {
    const m = new InstancedMesh(geo, mat, parts.length)
    parts.forEach((p, i) => {
      o.position.set(p.x, top + (p.lift ?? lift) + p.h / 2, p.z)
      if (unit) o.scale.set(p.w, p.h, p.d)
      o.updateMatrix()
      m.setMatrixAt(i, o.matrix)
    })
    o.scale.set(1, 1, 1)
    return add(m)
  }

  /* ---- the board: colour, roughness, metal and relief all painted from one layout ---- */
  const boardMat = (map: Texture, orm: Texture) =>
    new MeshStandardMaterial({ map, roughnessMap: orm, metalnessMap: orm, bumpMap: orm, bumpScale: 1, roughness: 1, metalness: 1 })
  const base = boardTextures(L, L.region, mobile ? 1536 : 2048)
  textures.push(base.color, base.orm)
  const edge = std('#1B1A20', 0.65, 0)
  const board = add(new Mesh(new BoxGeometry(BOARD.w, BOARD.t, BOARD.d), [edge, edge, boardMat(base.color, base.orm), edge, edge, edge]), false)
  board.position.set(0, top - BOARD.t / 2, BOARD.z)
  if (!mobile) {
    // a sharper copy of the middle of the board, where the camera comes closest
    const R: Region = { x0: -0.062, z0: -0.052, x1: 0.062, z1: 0.036 }
    const d = boardTextures(L, R, 2048)
    textures.push(d.color, d.orm)
    // 20 µm above the board: far more than the depth buffer resolves at any distance it is seen from
    const decal = add(new Mesh(new PlaneGeometry(R.x1 - R.x0, R.z1 - R.z0).rotateX(-Math.PI / 2), boardMat(d.color, d.orm)), false)
    decal.position.set((R.x0 + R.x1) / 2, top + 0.00002, (R.z0 + R.z1) / 2)
  }

  /* ---- parts on the board ---- */
  const pTex = packageTexture()
  textures.push(pTex)
  const epoxy = std('#131316', 0.55, 0.08)
  const pkgTop = new MeshStandardMaterial({ map: pTex, roughness: 0.5, metalness: 0.08 })
  const moulded = [epoxy, epoxy, pkgTop, epoxy, epoxy, epoxy]
  instance(L.ics, new BoxGeometry(1, 1, 1), moulded, true)
  instance(
    MEM.map((m) => ({ x: m.x, z: m.z, w: MEM_SIZE.w, d: MEM_SIZE.d, h: MEM_SIZE.t })),
    new BoxGeometry(MEM_SIZE.w, MEM_SIZE.t, MEM_SIZE.d),
    moulded,
    false,
    0.00035,
  )
  instance(L.inductors, new RoundedBoxGeometry(0.0078, 0.0036, 0.0078, 2, 0.0007), std('#222125', 0.5, 0.35), false)
  const connMat = std('#19181D', 0.5, 0.12)
  instance(L.connectors, new BoxGeometry(1, 1, 1), connMat, true)
  // the opening on top of each connector body
  instance(
    L.connectors.map((c) => ({ x: c.x, z: c.z, w: c.w - 0.0016, d: c.d - 0.0016, h: 0.0002, lift: c.h })),
    new BoxGeometry(1, 1, 1),
    std('#080809', 0.8, 0),
    true,
  ).castShadow = false
  const bright = std('#CECDD2', 0.28, 1)
  instance(L.cans, new BoxGeometry(1, 1, 1), bright, true)

  // passives on the board and on the processor package: a body and two metal ends each
  const passives: (Passive & { y: number })[] = [
    ...L.passives.map((p) => ({ ...p, y: top })),
    ...substrateCaps().map((p) => ({ ...p, y: -DIE.t })),
  ]
  const bodies = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ roughness: 0.5, metalness: 0.05 }), passives.length)
  const ends = new InstancedMesh(
    mergeGeometries([new BoxGeometry(0.2, 1, 1.02).translate(-0.4, 0, 0), new BoxGeometry(0.2, 1, 1.02).translate(0.4, 0, 0)]),
    std('#CDCCD1', 0.26, 1),
    passives.length,
  )
  const capCol = col('#67666E')
  const resCol = col('#111114')
  passives.forEach((p, i) => {
    o.rotation.set(0, p.vert ? Math.PI / 2 : 0, 0)
    o.position.set(p.x, p.y + p.h * 0.47, p.z)
    o.scale.set(p.l * 0.62, p.h * 0.94, p.s * 0.98)
    o.updateMatrix()
    bodies.setMatrixAt(i, o.matrix)
    bodies.setColorAt(i, p.res ? resCol : capCol)
    o.position.y = p.y + p.h / 2
    o.scale.set(p.l, p.h, p.s)
    o.updateMatrix()
    ends.setMatrixAt(i, o.matrix)
  })
  o.rotation.set(0, 0, 0)
  o.scale.set(1, 1, 1)
  add(bodies)
  add(ends)

  // the radio's shield can, and the status light
  const shTex = shieldTexture()
  textures.push(shTex)
  const shSide = std('#B5B4BA', 0.34, 1)
  const shTop = new MeshStandardMaterial({ color: col('#C0BFC6'), map: shTex, roughness: 0.36, metalness: 1 })
  add(new Mesh(new BoxGeometry(0.03, 0.0024, 0.022), [shSide, shSide, shTop, shSide, shSide, shSide])).position.set(0.06, top + 0.0012, 0.047)
  add(new Mesh(new BoxGeometry(0.0016, 0.0006, 0.0008), new MeshBasicMaterial({ color: glow(P.signal, 2.4) })), false).position.set(
    L.led[0],
    top + 0.0003,
    L.led[1],
  )

  // screws holding the board down, and the cooler's spring posts
  const screwMat = std('#4A4951', 0.32, 0.9)
  const recessMat = std('#080809', 0.7, 0.2)
  const heads = L.mounts.map(([x, z]) => ({ x, z, w: 1, d: 1, h: 0.0017 }))
  instance(heads, new CylinderGeometry(0.0029, 0.0031, 0.0017, 32), screwMat, false)
  instance(heads, new CylinderGeometry(0.0012, 0.0012, 0.0002, 6), recessMat, false, 0.0016)
  const coldTop = PKG.lidT + 0.004 // top of the cold plate, where the spring arms rest
  instance(
    L.posts.map(([x, z]) => ({ x, z, w: 1, d: 1, h: coldTop - top })),
    new CylinderGeometry(0.0022, 0.0022, coldTop - top, 20),
    std('#9D9CA4', 0.32, 1),
    false,
  )

  /* ---- the processor package: substrate, its capacitors (above), and the lid ---- */
  const subTex = substrateTexture(mobile)
  textures.push(subTex)
  const subSide = std('#1F1E25', 0.5, 0.1)
  const subTop = new MeshStandardMaterial({ map: subTex, roughness: 0.42, metalness: 0.15 })
  const substrate = add(new Mesh(new BoxGeometry(PKG.substrate, PKG.substrateT, PKG.substrate), [subSide, subSide, subTop, subSide, subSide, subSide]))
  substrate.position.y = -DIE.t - PKG.substrateT / 2

  const lTex = lidTexture(opts.lidMark)
  textures.push(lTex)
  const lidSide = std('#BCBBC2', 0.3, 1)
  const lidTop = new MeshStandardMaterial({ color: col('#C2C1C7'), map: lTex, roughness: 0.26, metalness: 1 })
  const lidH = DIE.t + PKG.lidT
  const lid = add(new Mesh(new RoundedBoxGeometry(PKG.lid, lidH, PKG.lid, 2, 0.0007), [lidSide, lidSide, lidTop, lidSide, lidSide, lidSide]))
  lid.position.y = -DIE.t + lidH / 2
  const fadeLid = fader([lidSide, lidTop])

  /* ---- the cooler: cold plate, spring bracket, heat pipes, fin stack and blower fan ---- */
  const cooler = new Group()
  group.add(cooler)
  const brush = brushedTexture()
  textures.push(brush)
  const alu = std('#C5C5CA', 0.3, 1)
  const plateMat = new MeshStandardMaterial({ color: col('#C4C4C9'), map: brush, roughness: 0.32, metalness: 1 })
  const pipeMat = std('#D1D0D5', 0.2, 1)
  const springMat = std('#9C9BA3', 0.3, 1)
  const bracketMat = new MeshStandardMaterial({ color: col('#8E8D95'), map: brush, roughness: 0.3, metalness: 1 })
  const fanMat = std('#18181C', 0.42, 0.35)
  const bladeMat = std('#25242C', 0.5, 0.2)
  const hubMat = std('#312F39', 0.35, 0.5)
  const capMat = std('#403E4A', 0.6, 0.1)
  const coolRecess = std('#080809', 0.7, 0.2)
  const coolScrew = std('#4A4951', 0.32, 0.9)
  const fadeCooler = fader([alu, plateMat, pipeMat, springMat, bracketMat, fanMat, bladeMat, hubMat, capMat, coolRecess, coolScrew])

  add(new Mesh(new RoundedBoxGeometry(0.04, 0.004, 0.04, 2, 0.0009), plateMat), true, cooler).position.y = PKG.lidT + 0.002
  for (const [px, pz] of L.posts) {
    const sx = Math.sign(px)
    const sz = Math.sign(pz)
    const arm = add(new Mesh(new BoxGeometry(0.023, 0.0007, 0.0046), bracketMat), true, cooler)
    arm.position.set(sx * 0.0215, coldTop + 0.0004, sz * 0.0215)
    arm.rotation.y = Math.atan2(-sz, sx)
    add(new Mesh(new CylinderGeometry(0.0034, 0.0034, 0.0008, 24), bracketMat), true, cooler).position.set(px, coldTop + 0.0004, pz)
  }
  const springH = 0.0034
  const coolInst = (geo: BufferGeometry, mat: Material, y: number, cast = true) => {
    const m = new InstancedMesh(geo, mat, L.posts.length)
    L.posts.forEach(([x, z], i) => {
      o.position.set(x, y, z)
      o.updateMatrix()
      m.setMatrixAt(i, o.matrix)
    })
    return add(m, cast, cooler)
  }
  if (!mobile) coolInst(new TubeGeometry(new Helix(0.0017, springH, 3.5), 90, 0.00028, 6), springMat, coldTop + 0.0008)
  coolInst(new CylinderGeometry(0.0009, 0.0009, springH, 12), springMat, coldTop + 0.0008 + springH / 2)
  coolInst(new CylinderGeometry(0.0025, 0.0025, 0.0016, 24), coolScrew, coldTop + 0.0008 + springH + 0.0008)
  coolInst(new CylinderGeometry(0.001, 0.001, 0.0002, 6), coolRecess, coldTop + 0.0008 + springH + 0.0017, false)
  // heat pipes: two flattened pipes, half sunk into the cold plate, running up through the fin stack
  const pipeY = coldTop + 0.0028 * 0.45 * 0.35
  for (const x of [-0.0065, 0.0075]) {
    const len = 0.1055
    const pipe = add(new Mesh(new CapsuleGeometry(0.0028, len - 0.0056, 6, 18), pipeMat), true, cooler)
    pipe.rotation.x = Math.PI / 2
    pipe.scale.set(1, 1, 0.45)
    pipe.position.set(x, pipeY, 0.0185 - len / 2)
  }
  const finH = 0.0125
  const nFins = mobile ? 16 : 22
  const fins = new InstancedMesh(new BoxGeometry(0.044, finH, 0.0003), alu, nFins)
  for (let i = 0; i < nFins; i++) {
    o.position.set(0.002, top + 0.0012 + finH / 2, -0.0855 + (i * 0.027) / (nFins - 1))
    o.updateMatrix()
    fins.setMatrixAt(i, o.matrix)
  }
  add(fins, true, cooler)
  for (const sx of [-1, 1]) add(new Mesh(new BoxGeometry(0.0004, finH, 0.0284), alu), true, cooler).position.set(0.002 + sx * 0.022, top + 0.0012 + finH / 2, -0.072)

  // the blower: a housing with a round intake, and a rotor of curved blades inside it
  const fanX = 0.0505
  const fanZ = -0.068
  const hx = 0.003
  const shape = new Shape()
  {
    const w = 0.026
    const d = 0.0216
    const r = 0.004
    shape.moveTo(-w + r, -d)
    shape.lineTo(w - r, -d)
    shape.quadraticCurveTo(w, -d, w, -d + r)
    shape.lineTo(w, d - r)
    shape.quadraticCurveTo(w, d, w - r, d)
    shape.lineTo(-w + r, d)
    shape.quadraticCurveTo(-w, d, -w, d - r)
    shape.lineTo(-w, -d + r)
    shape.quadraticCurveTo(-w, -d, -w + r, -d)
    const hole = new Path()
    hole.absarc(hx, 0, 0.0165, 0, Math.PI * 2, true)
    shape.holes.push(hole)
  }
  const housing = add(new Mesh(new ExtrudeGeometry(shape, { depth: 0.0115, bevelEnabled: false, curveSegments: 40 }).rotateX(-Math.PI / 2), fanMat), true, cooler)
  housing.position.set(fanX, top, fanZ)
  add(new Mesh(new CylinderGeometry(0.0165, 0.0165, 0.0004, 40), fanMat), false, cooler).position.set(fanX + hx, top + 0.0002, fanZ)
  const rotor = new Group()
  rotor.position.set(fanX + hx, top, fanZ)
  cooler.add(rotor)
  add(new Mesh(new CylinderGeometry(0.0072, 0.0072, 0.0082, 32), hubMat), true, rotor).position.y = 0.0004 + 0.0041
  add(new Mesh(new CylinderGeometry(0.0056, 0.0056, 0.0001, 32), capMat), false, rotor).position.y = 0.0087
  const nBlades = mobile ? 15 : 23
  const blades = new InstancedMesh(new BoxGeometry(0.0078, 0.0076, 0.00028), bladeMat, nBlades)
  for (let i = 0; i < nBlades; i++) {
    const a = (i / nBlades) * Math.PI * 2
    o.position.set(Math.cos(a) * 0.0114, 0.0046, Math.sin(a) * 0.0114)
    o.rotation.set(0, -a + 0.5, 0)
    o.updateMatrix()
    blades.setMatrixAt(i, o.matrix)
  }
  o.rotation.set(0, 0, 0)
  add(blades, true, rotor)

  /* ---- cables: flex to the head and to each arm, the antenna lead, the battery harness ---- */
  const fTex = flexTexture()
  textures.push(fTex)
  const flexMat = new MeshStandardMaterial({ map: fTex, roughness: 0.42, metalness: 0.15, side: DoubleSide })
  const fy = top + 0.0016
  add(
    new Mesh(
      ribbon(
        [
          [-0.047, fy, -0.0885],
          [-0.047, fy + 0.0005, -0.0935],
          [-0.047, fy - 0.0008, -0.0984],
          [-0.047, fy - 0.005, -0.0996],
          [-0.047, fy - 0.014, -0.0996],
          [-0.047, -0.027, -0.0996],
        ],
        0.017,
        new Vector3(1, 0, 0),
      ),
      flexMat,
    ),
  )
  for (const sd of [-1, 1])
    add(
      new Mesh(
        ribbon(
          [
            [sd * 0.0845, fy, 0.01],
            [sd * 0.091, fy + 0.0006, 0.01],
            [sd * 0.0975, fy - 0.0008, 0.01],
            [sd * 0.1005, fy - 0.006, 0.01],
            [sd * 0.1012, fy - 0.014, 0.01],
            [sd * 0.1012, -0.027, 0.01],
          ],
          0.016,
          new Vector3(0, 0, 1),
        ),
        flexMat,
      ),
    )
  const wire = (pts: Pt3[], r: number, mat: Material) =>
    add(
      new Mesh(
        new TubeGeometry(
          new CatmullRomCurve3(
            pts.map((p) => new Vector3(...p)),
            false,
            'centripetal',
          ),
          40,
          r,
          8,
        ),
        mat,
      ),
    )
  wire(
    [
      [0.081, top + 0.0014, 0.04],
      [0.0865, top + 0.0026, 0.0405],
      [0.093, top + 0.002, 0.042],
      [0.0985, top - 0.004, 0.0445],
      [0.1, top - 0.014, 0.046],
      [0.1, -0.027, 0.046],
    ],
    0.0006,
    std('#131216', 0.5, 0.1),
  )

  // the battery pack, below the board, held by two straps, wired up to the board's connector
  const bY = BOARD_Y - BOARD.t - 0.004 + BATTERY.t / 2
  const bFrontY = bY + BATTERY.t / 2
  if (opts.battery ?? true) {
    const bTex = batteryTexture()
    textures.push(bTex)
    const bSide = std('#201F26', 0.72, 0.1)
    const bFront = new MeshStandardMaterial({ map: bTex, roughness: 0.7, metalness: 0.1 })
    add(new Mesh(new RoundedBoxGeometry(BATTERY.w, BATTERY.t, BATTERY.d, 3, 0.004), [bSide, bSide, bFront, bSide, bSide, bSide])).position.set(0, bY, BATTERY.z)
    const strap = std('#8F8E96', 0.38, 0.9)
    for (const sx of [-1, 1]) add(new Mesh(new BoxGeometry(0.009, BATTERY.t + 0.0012, BATTERY.d + 0.0012), strap)).position.set(sx * 0.08, bY, BATTERY.z)
    const bConnZ = BATTERY.z - BATTERY.d / 2 + 0.0045
    add(new Mesh(new BoxGeometry(0.009, 0.004, 0.006), connMat)).position.set(-0.035, bFrontY + 0.002, bConnZ)
    const wireMats = [std('#1a191f', 0.55, 0.1), std('#4a4856', 0.5, 0.1), std('#1a191f', 0.55, 0.1), std('#D4D3D9', 0.5, 0.05)]
    for (let k = 0; k < 4; k++) {
      const x = -0.035 + (k - 1.5) * 0.0016
      wire(
        [
          [x, top + 0.003, 0.0688],
          [x, top + 0.0047, 0.0745],
          [x, bFrontY - 0.0047, 0.0815],
          [x, bFrontY + 0.002, bConnZ - 0.003],
        ],
        0.00075,
        wireMats[k],
      )
    }
  }

  /* ---- weights on the move: the bus traces light up and pulses run along them ---- */
  const BG: Region = { x0: -0.0405, z0: -0.0165, x1: 0.0405, z1: 0.0165 }
  const busTex = busGlowTexture(L, BG, mobile ? 1024 : 2048)
  textures.push(busTex)
  const glowMat = new MeshBasicMaterial({ color: glow(P.signal, 1.3), alphaMap: busTex, transparent: true, depthWrite: false, blending: AdditiveBlending, opacity: 0 })
  const busGlow = add(new Mesh(new PlaneGeometry(BG.x1 - BG.x0, BG.z1 - BG.z0).rotateX(-Math.PI / 2), glowMat), false)
  busGlow.position.set(0, top + 0.00006, 0)

  const lanes = L.lanes.filter((_, i) => !mobile || i % 2 === 0)
  const laneLen = lanes.map((ln) => {
    const seg: number[] = []
    for (let i = 1; i < ln.length; i++) seg.push(Math.hypot(ln[i][0] - ln[i - 1][0], ln[i][1] - ln[i - 1][1]))
    return { seg, total: seg.reduce((a, b) => a + b, 0) }
  })
  const perLane = 2
  const puTex = pulseTexture()
  textures.push(puTex)
  const pulseMat = new MeshBasicMaterial({ color: glow(P.starlight, 3.2), alphaMap: puTex, transparent: true, depthWrite: false, blending: AdditiveBlending })
  const pulses = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), pulseMat, lanes.length * perLane)
  pulses.frustumCulled = false
  group.add(pulses)
  const phase = lanes.map((_, i) => rng(100 + i)())

  const anchors = {
    memory: new Vector3(MEM[1].x, top + MEM_SIZE.t, MEM[1].z + MEM_SIZE.d / 2),
    processor: new Vector3(0.02, coldTop, -0.02),
    battery: new Vector3(BATTERY.w * 0.3, bFrontY, BATTERY.z),
    stream: new Vector3(0.03, top + 0.0004, -0.007),
  }

  const update = (p: number, t: number) => {
    // the cooler lifts off toward the camera and dissolves; then the lid
    const hs = smootherstep(BEATS.heatsinkOff[0], BEATS.heatsinkOff[1], p)
    cooler.position.y = hs * 0.03
    fadeCooler(1 - hs, cooler)
    if (cooler.visible) rotor.rotation.y = -t * 2.2
    const ld = smootherstep(BEATS.lidOff[0], BEATS.lidOff[1], p)
    lid.position.y = -DIE.t + lidH / 2 + ld * 0.005
    fadeLid(1 - ld, lid)

    const s = windowed(p, ...BEATS.streams)
    busGlow.visible = pulses.visible = s > 0.002
    if (!pulses.visible) return
    glowMat.opacity = s * 0.55
    pulseMat.opacity = s
    let i = 0
    lanes.forEach((ln, li) => {
      const { seg, total } = laneLen[li]
      for (let k = 0; k < perLane; k++) {
        const u = (t * 0.34 + phase[li] + k / perLane) % 1
        let d = u * total
        let j = 0
        while (j < seg.length - 1 && d > seg[j]) d -= seg[j++]
        const a = ln[j]
        const b = ln[j + 1]
        const f = Math.min(1, d / seg[j])
        const dx = (b[0] - a[0]) / seg[j]
        const dz = (b[1] - a[1]) / seg[j]
        const env = clamp01(u * 7) * clamp01((1 - u) * 5)
        o.position.set(a[0] + (b[0] - a[0]) * f - dx * 0.0016, top + 0.0001, a[1] + (b[1] - a[1]) * f - dz * 0.0016)
        o.rotation.set(0, Math.atan2(-dz, dx), 0)
        o.scale.set(0.0032 * env + 1e-5, 1, 0.0005)
        o.updateMatrix()
        pulses.setMatrixAt(i++, o.matrix)
      }
    })
    pulses.instanceMatrix.needsUpdate = true
  }

  return { group, textures, anchors, update }
}

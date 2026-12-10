import {
  BoxGeometry,
  CapsuleGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  SphereGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
  type Texture,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { BEATS } from '../timeline'
import { CHEST, FLOOR_Y, HEAD, MUG, TABLE } from './dims'
import { col, glow, P, smootherstep, windowed } from './math'

export interface Robot {
  group: Group
  textures: Texture[]
  /** world points for labels */
  anchors: { visor: Vector3 }
  update(p: number, t: number): void
}

/**
 * An original humanoid, built from rounded primitives: a light shell over dark joints, a
 * dark visor with one blue light line. It stands still from the waist down and its torso
 * never moves, because the compute module in its chest is the point the camera orbits.
 * Only the head (which turns to look at the mug), the arms (a slow idle sway) and the chest
 * plate (which swings open) are animated.
 */
export function buildRobot(mobile: boolean): Robot {
  const group = new Group()
  group.name = 'robot'
  const seg = mobile ? 3 : 5
  const radial = mobile ? 16 : 28

  const shell = new MeshPhysicalMaterial({ color: col('#E4E3E7'), roughness: 0.36, metalness: 0.05, clearcoat: 0.55, clearcoatRoughness: 0.28 })
  const joint = new MeshStandardMaterial({ color: col('#2A2931'), roughness: 0.42, metalness: 0.7 })
  const inner = new MeshStandardMaterial({ color: col('#1E1D23'), roughness: 0.45, metalness: 0.55 })
  const gasket = new MeshStandardMaterial({ color: col('#121115'), roughness: 0.85, metalness: 0 })
  const slot = new MeshStandardMaterial({ color: col('#070708'), roughness: 0.9, metalness: 0 })
  const visorMat = new MeshPhysicalMaterial({ color: col('#0F0F11'), roughness: 0.12, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.06 })
  const line = new MeshBasicMaterial({ color: glow(P.signal, 3.4), toneMapped: true })
  const lineBase = line.color.clone()

  const rbox = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, seg, r)
  const mesh = (geo: BufferGeometry, mat: Material, x = 0, y = 0, z = 0, parent: Group = group) => {
    const m = new Mesh(geo, mat)
    m.position.set(x, y, z)
    m.castShadow = true
    m.receiveShadow = true
    parent.add(m)
    return m
  }

  /* ---- torso: a shell around an open cavity, which the chest plate covers ---- */
  const o = CHEST.open
  const midY = (o.top + o.bottom) / 2
  const frontD = CHEST.front * 2 // the frame around the opening runs from -front to +front
  mesh(rbox(CHEST.w, CHEST.top - CHEST.bottom, -CHEST.back - 0.03, 0.06), shell, 0, (CHEST.top + CHEST.bottom) / 2, (CHEST.back - 0.03) / 2)
  mesh(rbox(CHEST.w, CHEST.top - o.top + 0.006, frontD, 0.035), shell, 0, (CHEST.top + o.top) / 2 - 0.003, 0)
  mesh(rbox(CHEST.w - 0.04, o.bottom - CHEST.bottom + 0.006, frontD, 0.035), shell, 0, (o.bottom + CHEST.bottom) / 2 + 0.003, 0)
  const sideW = CHEST.w / 2 - o.x
  for (const s of [-1, 1]) mesh(rbox(sideW + 0.006, o.top - o.bottom + 0.02, frontD, 0.02), shell, s * (o.x + sideW / 2 - 0.003), midY, 0)
  // the cavity's dark lining
  mesh(new BoxGeometry(o.x * 2, o.top - o.bottom, 0.004), inner, 0, midY, CHEST.liner)
  for (const s of [-1, 1]) mesh(new BoxGeometry(0.004, o.top - o.bottom, CHEST.front - CHEST.liner), inner, s * (o.x - 0.002), midY, (CHEST.front + CHEST.liner) / 2)
  mesh(new BoxGeometry(o.x * 2, 0.004, CHEST.front - CHEST.liner), inner, 0, o.top - 0.002, (CHEST.front + CHEST.liner) / 2)
  mesh(new BoxGeometry(o.x * 2, 0.004, CHEST.front - CHEST.liner), inner, 0, o.bottom + 0.002, (CHEST.front + CHEST.liner) / 2)
  // ribs either side of the board, slots where its cables leave, and the standoffs it is screwed to
  for (const s of [-1, 1]) {
    mesh(new BoxGeometry(0.003, o.top - o.bottom - 0.004, 0.012), inner, s * 0.1105, midY, CHEST.liner + 0.006)
    for (const y of [o.top - 0.032, -0.1]) mesh(new BoxGeometry(0.016, 0.003, 0.008), inner, s * 0.104, y, CHEST.liner + 0.004)
    mesh(new BoxGeometry(0.0055, 0.019, 0.002), slot, s * 0.1012, -0.01, CHEST.liner + 0.0021)
    for (const y of [0.089, -0.065]) {
      const st = mesh(new CylinderGeometry(0.0036, 0.0036, 0.0212, radial), inner, s * 0.087, y, -0.0154)
      st.rotation.x = Math.PI / 2
    }
  }
  mesh(new BoxGeometry(0.019, 0.0045, 0.002), slot, -0.047, 0.0996, CHEST.liner + 0.0021)
  mesh(new BoxGeometry(0.004, 0.004, 0.002), slot, 0.1, -0.046, CHEST.liner + 0.0021)
  // a service light along the top of the opening
  mesh(new BoxGeometry(o.x * 2 - 0.03, 0.0025, 0.004), new MeshBasicMaterial({ color: glow(P.starlight, 1.15) }), 0, o.top - 0.0053, CHEST.front - 0.01).castShadow = false
  // a gasket round the opening, and the screws the plate hides
  const gz = CHEST.front + 0.0005
  for (const y of [o.top + 0.002, o.bottom - 0.002]) mesh(new BoxGeometry(o.x * 2 + 0.008, 0.004, 0.003), gasket, 0, y, gz)
  for (const s of [-1, 1]) mesh(new BoxGeometry(0.004, o.top - o.bottom, 0.003), gasket, s * (o.x + 0.002), midY, gz)
  for (const [x, y] of [
    [-1, o.top + 0.018],
    [1, o.top + 0.018],
    [-1, o.bottom - 0.016],
    [1, o.bottom - 0.016],
    [-1, midY],
  ]) {
    const hd = mesh(new CylinderGeometry(0.003, 0.003, 0.0015, radial), joint, x * (o.x + 0.016), y, CHEST.front + 0.00075)
    hd.rotation.x = Math.PI / 2
    const rc = mesh(new CylinderGeometry(0.0013, 0.0013, 0.0004, 6), slot, x * (o.x + 0.016), y, CHEST.front + 0.0016)
    rc.rotation.x = Math.PI / 2
  }

  // the chest plate hangs on a hinge at the robot's left edge of the opening (world +x)
  const hinge = new Group()
  hinge.position.set(o.x + 0.02, midY, CHEST.front)
  group.add(hinge)
  const plateW = o.x * 2 + 0.04
  const plateT = 0.014
  const px0 = -plateW / 2 + 0.02
  mesh(rbox(plateW, o.top - o.bottom + 0.04, plateT, 0.006), shell, px0, 0, plateT / 2, hinge)
  // a thin blue seam across the plate: the one accent on the body
  const seam = mesh(new BoxGeometry(plateW * 0.6, 0.003, 0.002), line, px0, 0.07, plateT + 0.0005, hinge)
  seam.castShadow = false
  // the plate's inside: a dark liner, stiffening ribs, and a latch at its free edge
  mesh(new BoxGeometry(o.x * 2 - 0.008, o.top - o.bottom - 0.008, 0.003), inner, px0, 0, -0.0015, hinge)
  for (const dx of [-0.07, 0, 0.07]) mesh(new BoxGeometry(0.003, o.top - o.bottom - 0.03, 0.006), inner, px0 + dx, 0, -0.006, hinge)
  for (const dy of [-0.08, 0, 0.08]) mesh(new BoxGeometry(o.x * 2 - 0.03, 0.003, 0.006), inner, px0, dy, -0.006, hinge)
  mesh(rbox(0.014, 0.034, 0.009, 0.002), joint, px0 - o.x + 0.014, 0, -0.0075, hinge)

  // waist, pelvis
  mesh(new CylinderGeometry(0.11, 0.12, 0.12, radial), joint, 0, CHEST.bottom - 0.05, -0.08)
  mesh(rbox(0.32, 0.15, 0.21, 0.06), shell, 0, CHEST.bottom - 0.17, -0.08)

  /* ---- head ---- */
  mesh(new CylinderGeometry(0.042, 0.05, 0.1, radial), joint, 0, CHEST.top + 0.03, -0.06)
  const head = new Group()
  head.rotation.order = 'YXZ'
  head.position.set(0, CHEST.top + 0.07, -0.055)
  group.add(head)
  const hy = HEAD.y - head.position.y
  const hz = HEAD.z - head.position.z
  mesh(rbox(HEAD.w, HEAD.h, HEAD.d, 0.075), shell, 0, hy, hz, head)
  mesh(rbox(HEAD.w * 0.92, 0.074, 0.03, 0.014), visorMat, 0, hy + 0.005, hz + HEAD.d / 2 - 0.008, head)
  const visorLine = mesh(new BoxGeometry(HEAD.w * 0.7, 0.005, 0.002), line.clone(), 0, hy + 0.005, hz + HEAD.d / 2 + 0.008, head)
  visorLine.castShadow = false
  for (const s of [-1, 1]) {
    const ear = mesh(new CylinderGeometry(0.042, 0.042, 0.02, radial), joint, s * (HEAD.w / 2 + 0.006), hy, hz, head)
    ear.rotation.z = Math.PI / 2
  }

  /* ---- arms ---- */
  const shoulderY = CHEST.top - 0.045
  const arms: { upper: Group; fore: Group; side: number }[] = []
  for (const s of [-1, 1]) {
    mesh(new SphereGeometry(0.062, radial, radial / 2), joint, s * (CHEST.w / 2 + 0.035), shoulderY, -0.08)
    const upper = new Group()
    upper.position.set(s * (CHEST.w / 2 + 0.05), shoulderY, -0.08)
    group.add(upper)
    mesh(rbox(0.13, 0.11, 0.16, 0.05), shell, 0, 0.005, 0, upper) // shoulder cap
    mesh(new CapsuleGeometry(0.047, 0.17, 4, radial), shell, 0, -0.15, 0, upper)
    mesh(new SphereGeometry(0.044, radial, radial / 2), joint, 0, -0.285, 0, upper)
    const fore = new Group()
    fore.position.set(0, -0.285, 0)
    upper.add(fore)
    mesh(new CapsuleGeometry(0.042, 0.17, 4, radial), shell, 0, -0.13, 0, fore)
    mesh(new CylinderGeometry(0.03, 0.03, 0.03, radial), joint, 0, -0.245, 0, fore)
    mesh(rbox(0.035, 0.11, 0.075, 0.016), shell, 0, -0.31, 0.004, fore) // hand
    arms.push({ upper, fore, side: s })
  }

  /* ---- legs ---- */
  const hipY = CHEST.bottom - 0.26
  for (const s of [-1, 1]) {
    const x = s * 0.1
    mesh(new SphereGeometry(0.068, radial, radial / 2), joint, x, hipY, -0.08)
    mesh(new CapsuleGeometry(0.068, 0.25, 4, radial), shell, x, hipY - 0.2, -0.08)
    mesh(new SphereGeometry(0.058, radial, radial / 2), joint, x, hipY - 0.4, -0.08)
    mesh(new CapsuleGeometry(0.057, 0.26, 4, radial), shell, x, hipY - 0.6, -0.085)
    mesh(new CylinderGeometry(0.036, 0.04, 0.05, radial), joint, x, FLOOR_Y + 0.085, -0.085)
    mesh(rbox(0.11, 0.06, 0.25, 0.025), shell, x, FLOOR_Y + 0.03, -0.05)
  }

  // where the head looks: the mug on the table
  const mug = new Vector3(TABLE.x, FLOOR_Y + TABLE.h + MUG.h * 0.6, TABLE.z)
  const eye = new Vector3(0, HEAD.y, HEAD.z)
  const d = mug.clone().sub(eye)
  const yaw = Math.atan2(d.x, d.z)
  const pitch = Math.atan2(-d.y, Math.hypot(d.x, d.z))

  const anchors = { visor: new Vector3() }
  const update = (p: number, t: number) => {
    // look at the mug, hold while it is recognised, then face forward again as the chest opens
    const look = smootherstep(BEATS.look[0], BEATS.look[1], p) * (1 - smootherstep(BEATS.lookBack[0], BEATS.lookBack[1], p))
    const idle = Math.sin(t * 0.5) * 0.012
    head.rotation.y = yaw * look + idle
    head.rotation.x = pitch * 0.85 * look + Math.sin(t * 0.37) * 0.006
    // the visor line brightens while the robot recognises the mug
    const k = 1 + 1.6 * windowed(p, ...BEATS.classify)
    ;(visorLine.material as MeshBasicMaterial).color.copy(lineBase).multiplyScalar(k)
    // arms: hanging, a slow sway
    for (const a of arms) {
      const sway = Math.sin(t * 0.6 + a.side) * 0.015
      a.upper.rotation.set(sway, 0, a.side * 0.075)
      a.fore.rotation.set(-0.22 + sway * 0.6, 0, 0)
    }
    // the chest plate swings out on its hinge and back a little out of the way
    const op = smootherstep(BEATS.plate[0], BEATS.plate[1], p)
    hinge.rotation.y = op * 1.95
    hinge.position.set(o.x + 0.02 + op * 0.05, midY, CHEST.front + op * 0.035)
    visorLine.getWorldPosition(anchors.visor)
  }

  return { group, textures: [], anchors, update }
}

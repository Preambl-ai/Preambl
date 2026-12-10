import {
  BoxGeometry,
  CapsuleGeometry,
  CylinderGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
  type BufferGeometry,
  type Material,
  type Texture,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { BEATS } from '../timeline'
import { CHEST, FLOOR_Y, HEAD, MUG, TABLE } from './dims'
import { col, glow, P, smootherstep, windowed } from '@/story/stage/math'

export interface Robot {
  group: Group
  textures: Texture[]
  /** world points for labels */
  anchors: { visor: Vector3 }
  update(p: number, t: number): void
}

/**
 * An original humanoid: light turned shells over dark joints and hinges, jointed hands,
 * and a dark visor with one violet light line. It stands still from the waist down and its torso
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

  /**
   * A turned shell for a limb: smooth, slightly swollen in the middle, tapering from rTop to
   * rBot, with rounded ends. Its top is at y = 0 and it hangs down by len.
   */
  const pod = (rTop: number, rBot: number, len: number, bulge = 0.07) => {
    const pts: Vector2[] = []
    const capT = Math.min(rTop * 0.65, len * 0.22)
    const capB = Math.min(rBot * 0.65, len * 0.22)
    const n = 12
    for (let i = 0; i <= 6; i++) {
      const a = (i / 6) * (Math.PI / 2)
      pts.push(new Vector2(rBot * Math.sin(a), -len + capB * (1 - Math.cos(a))))
    }
    for (let i = 1; i < n; i++) {
      const u = i / n
      const r = rBot + (rTop - rBot) * u + Math.sin(u * Math.PI) * bulge * Math.max(rTop, rBot)
      pts.push(new Vector2(r, -len + capB + (len - capB - capT) * u))
    }
    for (let i = 0; i <= 6; i++) {
      const a = (1 - i / 6) * (Math.PI / 2)
      pts.push(new Vector2(rTop * Math.sin(a), -capT * (1 - Math.cos(a))))
    }
    return new LatheGeometry(pts, radial)
  }
  /** A dark hinge across x (elbows, knees), with light caps on its ends. */
  const hingeX = (r: number, w: number, x: number, y: number, z: number, parent: Group) => {
    mesh(new CylinderGeometry(r, r, w, radial), joint, x, y, z, parent).rotation.z = Math.PI / 2
    for (const e of [-1, 1]) mesh(new CylinderGeometry(r * 0.72, r * 0.72, 0.006, radial), shell, x + e * (w / 2 + 0.002), y, z, parent).rotation.z = Math.PI / 2
  }
  /** A thin dark ring: a panel seam or a collar where a shell meets a joint. */
  const ring = (r: number, y: number, z: number, parent: Group, x = 0, tube = 0.0028) => {
    const m = mesh(new TorusGeometry(r, tube, 6, radial), joint, x, y, z, parent)
    m.rotation.x = Math.PI / 2
    m.castShadow = false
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

  // vents down each side of the torso
  for (const sx of [-1, 1])
    for (let i = 0; i < 4; i++) mesh(rbox(0.006, 0.008, 0.11, 0.003), slot, sx * (CHEST.w / 2 + 0.0005), -0.02 - i * 0.022, -0.075)

  // waist: a dark spine with stacked segments, so the torso reads as able to bend
  mesh(new CylinderGeometry(0.085, 0.09, 0.15, radial), joint, 0, CHEST.bottom - 0.06, -0.08)
  for (const [y, r] of [
    [CHEST.bottom - 0.03, 0.118],
    [CHEST.bottom - 0.07, 0.112],
  ])
    mesh(new CylinderGeometry(r, r, 0.022, radial), shell, 0, y, -0.08).scale.z = 0.86
  // pelvis, with a dark hip actuator housing on each side
  mesh(rbox(0.3, 0.13, 0.2, 0.055), shell, 0, CHEST.bottom - 0.17, -0.08)
  mesh(rbox(0.12, 0.05, 0.03, 0.012), inner, 0, CHEST.bottom - 0.2, 0.02)
  for (const sx of [-1, 1]) {
    const hip = mesh(new CylinderGeometry(0.06, 0.06, 0.05, radial), joint, sx * 0.15, CHEST.bottom - 0.2, -0.08)
    hip.rotation.z = Math.PI / 2
  }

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
  type Finger = { segs: Group[]; curl: number[] }
  const arms: { upper: Group; fore: Group; hand: Group; fingers: Finger[]; thumb: Group[]; side: number }[] = []
  for (const s of [-1, 1]) {
    // the shoulder: a dark actuator across x under a light cap
    const act = mesh(new CylinderGeometry(0.056, 0.056, 0.07, radial), joint, s * (CHEST.w / 2 + 0.03), shoulderY, -0.08)
    act.rotation.z = Math.PI / 2
    const upper = new Group()
    upper.position.set(s * (CHEST.w / 2 + 0.05), shoulderY, -0.08)
    group.add(upper)
    mesh(rbox(0.125, 0.1, 0.15, 0.048), shell, s * 0.004, 0.012, 0, upper) // shoulder cap
    const ua = mesh(pod(0.05, 0.041, 0.19), shell, 0, -0.056, 0, upper)
    ua.scale.z = 0.92
    ring(0.043, -0.2, 0, upper, 0, 0.0022) // a panel seam above the elbow
    hingeX(0.032, 0.06, 0, -0.285, -0.004, upper)

    const fore = new Group()
    fore.position.set(0, -0.285, 0)
    upper.add(fore)
    const fa = mesh(pod(0.045, 0.032, 0.18, 0.1), shell, 0, -0.042, 0, fore)
    fa.scale.z = 0.9
    // a dark cuff and the wrist joint
    mesh(new CylinderGeometry(0.031, 0.029, 0.026, radial), inner, 0, -0.226, 0, fore)
    mesh(new SphereGeometry(0.026, radial, radial / 2), joint, 0, -0.242, 0, fore)

    /* the hand: palm faces the thigh (toward -s on x), fingers hang down and curl in */
    const hand = new Group()
    hand.position.set(0, -0.25, 0.002)
    fore.add(hand)
    const inward = -s
    mesh(rbox(0.03, 0.082, 0.074, 0.012), shell, 0, -0.043, 0, hand) // back of the hand
    mesh(rbox(0.012, 0.07, 0.066, 0.005), inner, inward * 0.012, -0.045, 0, hand) // palm pad
    // the knuckle axle the fingers turn on
    mesh(new CylinderGeometry(0.0085, 0.0085, 0.07, radial), joint, 0, -0.087, 0, hand).rotation.x = Math.PI / 2

    const fingers: Finger[] = []
    const spec = [
      { z: 0.026, len: 0.082, r: 0.0082 }, // index, at the front
      { z: 0.0088, len: 0.09, r: 0.0088 },
      { z: -0.0088, len: 0.084, r: 0.0084 },
      { z: -0.025, len: 0.068, r: 0.0074 }, // little finger
    ]
    for (const f of spec) {
      const lens = [f.len * 0.45, f.len * 0.31, f.len * 0.24]
      const segs: Group[] = []
      let parent = hand
      let y = -0.09
      lens.forEach((L, k) => {
        const g = new Group()
        g.position.set(0, y, k === 0 ? f.z : 0)
        parent.add(g)
        const r = f.r * (1 - k * 0.08)
        mesh(new SphereGeometry(r * 0.9, radial / 2, radial / 4), joint, 0, 0, 0, g)
        const ph = mesh(new CapsuleGeometry(r, Math.max(0.001, L - r * 2.2), 3, radial / 2), shell, 0, -L / 2 - r * 0.25, 0, g)
        ph.scale.x = 0.88
        segs.push(g)
        parent = g
        y = -L - r * 0.15
      })
      fingers.push({ segs, curl: [0.24, 0.36, 0.26] })
    }
    // the thumb: along the front edge of the palm, tucked in toward the index finger
    const thumb: Group[] = []
    {
      const base = new Group()
      base.position.set(inward * 0.009, -0.024, 0.03)
      hand.add(base)
      mesh(new SphereGeometry(0.0095, radial / 2, radial / 4), joint, 0, 0, 0, base)
      mesh(new CapsuleGeometry(0.0105, 0.018, 3, radial / 2), shell, 0, -0.016, 0, base).scale.x = 0.9
      thumb.push(base)
      let parent = base
      let y = -0.034
      for (const [L, r] of [
        [0.027, 0.0095],
        [0.022, 0.0086],
      ]) {
        const g = new Group()
        g.position.set(0, y, 0)
        parent.add(g)
        mesh(new SphereGeometry(r * 0.9, radial / 2, radial / 4), joint, 0, 0, 0, g)
        mesh(new CapsuleGeometry(r, L - r * 2, 3, radial / 2), shell, 0, -L / 2 - r * 0.2, 0, g).scale.x = 0.9
        thumb.push(g)
        parent = g
        y = -L - r * 0.15
      }
    }
    arms.push({ upper, fore, hand, fingers, thumb, side: s })
  }

  /* ---- legs ---- */
  const hipY = CHEST.bottom - 0.26
  for (const s of [-1, 1]) {
    const x = s * 0.1
    const z = -0.08
    const leg = new Group()
    leg.position.set(x, hipY, z)
    group.add(leg)
    mesh(new SphereGeometry(0.056, radial, radial / 2), joint, 0, 0.01, 0, leg)
    // thigh
    const th = mesh(pod(0.076, 0.058, 0.32), shell, 0, -0.03, 0, leg)
    th.scale.z = 0.94
    ring(0.06, -0.3, 0, leg, 0, 0.0024)
    // knee: a hinge with a cap over the front
    hingeX(0.04, 0.08, 0, -0.4, -0.006, leg)
    const cap = mesh(new SphereGeometry(1, radial, radial / 2), shell, 0, -0.396, 0.03, leg)
    cap.scale.set(0.05, 0.058, 0.034)
    // shin, with a dark calf insert at the back
    const sh = mesh(pod(0.062, 0.042, 0.27, 0.1), shell, 0, -0.448, 0, leg)
    sh.scale.z = 0.96
    mesh(rbox(0.05, 0.13, 0.02, 0.008), inner, 0, -0.56, -0.052, leg)
    // ankle
    mesh(new CylinderGeometry(0.034, 0.036, 0.03, radial), inner, 0, -0.71, 0, leg)
    mesh(new SphereGeometry(0.034, radial, radial / 2), joint, 0, -0.728, 0, leg)
    // foot: an upper, a separate toe cap, and a dark sole
    const fy = FLOOR_Y - hipY
    mesh(rbox(0.104, 0.058, 0.17, 0.024), shell, 0, fy + 0.04, 0.012, leg)
    mesh(rbox(0.1, 0.038, 0.07, 0.016), shell, 0, fy + 0.026, 0.14, leg)
    mesh(rbox(0.11, 0.014, 0.265, 0.006), inner, 0, fy + 0.007, 0.05, leg)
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
    // arms: hanging, a slow sway; the fingers rest curled and flex a little
    for (const a of arms) {
      const sway = Math.sin(t * 0.6 + a.side) * 0.015
      a.upper.rotation.set(sway, 0, a.side * 0.075)
      a.fore.rotation.set(-0.22 + sway * 0.6, 0, 0)
      a.hand.rotation.set(0.06, 0, -a.side * 0.05)
      const flex = Math.sin(t * 0.7 + a.side * 1.3) * 0.05
      a.fingers.forEach((f, i) => {
        const fan = (i - 1.5) * 0.035
        f.segs.forEach((g, k) => g.rotation.set(k === 0 ? fan : 0, 0, -a.side * (f.curl[k] + flex * (0.6 + i * 0.15))))
      })
      a.thumb[0].rotation.set(-0.22, 0, -a.side * 0.3)
      a.thumb[1].rotation.set(0.12, 0, -a.side * (0.3 + flex * 0.5))
      a.thumb[2].rotation.set(0.16, 0, -a.side * (0.32 + flex * 0.5))
    }
    // the chest plate swings out on its hinge and back a little out of the way
    const op = smootherstep(BEATS.plate[0], BEATS.plate[1], p)
    hinge.rotation.y = op * 1.95
    hinge.position.set(o.x + 0.02 + op * 0.05, midY, CHEST.front + op * 0.035)
    visorLine.getWorldPosition(anchors.visor)
  }

  return { group, textures: [], anchors, update }
}

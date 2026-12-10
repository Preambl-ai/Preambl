import {
  AdditiveBlending,
  Box3,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  HemisphereLight,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  Vector3,
} from 'three'
import { Engine } from '@/story/stage/Engine'
import { col, lerp, smootherstep, smoothstep, windowed } from '@/story/stage/math'
import { buildModule } from '@/story/stage/module'
import { BEATS } from '../timeline'
import { droneKeys } from './camera'
import { SPEED } from './dims'
import { buildDrone, type Drone } from './drone'
import { buildTerrain, roadHeading, type Terrain } from './terrain'

/** The key light: from behind and above while flying, over the camera's shoulder at the board, raking across the die. */
const KEY_FLIGHT = new Vector3(-0.55, 0.95, 0.6).normalize()
const KEY_BOARD = new Vector3(-0.45, 0.8, 0.62).normalize()
const KEY_CHIP = new Vector3(-0.72, 0.38, -0.58).normalize()
const HEMI = 0.95
const SKY = col('#6E6C7E')
const GROUND_FLIGHT = col('#2B2360')
const GROUND_BOARD = col('#0E0E10')
/** The vehicle's bounds in its own frame (length along x). */
const VEHICLE_BOX = (() => {
  const b = new Box3(new Vector3(-2.35, 0, -0.98), new Vector3(2.35, 1.62, 0.98))
  return Array.from({ length: 8 }, (_, i) => new Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z))
})()

/**
 * A drone following a vehicle over a holographic landscape. The drone stays at the world origin
 * (the die at its centre) and the ground moves under it; when it stops to hover, the camera rises
 * over it, the canopy dissolves, and the dive into the chip is the same as the robot's.
 */
export class Stage extends Engine {
  protected readonly chipBeats = BEATS
  private hemi!: HemisphereLight
  private rim!: DirectionalLight
  private keyDir = new Vector3()
  drone!: Drone
  terrain!: Terrain
  /** the corners of the vehicle's box in world space, for the recognition bracket */
  readonly vehicleCorners = VEHICLE_BOX.map((c) => c.clone())
  private cone!: { lines: LineSegments; faces: Mesh; pos: Float32Array; face: Float32Array }
  /** distance flown along the road, metres: it grows with time while the drone is cruising */
  private s = 0
  private vehiclePos = new Vector3()

  protected cameraKeys() {
    return droneKeys()
  }

  protected buildWorld() {
    const { mobile } = this.opts
    this.scene.background = new Color(0x000000)

    this.hemi = new HemisphereLight(SKY.clone(), GROUND_FLIGHT.clone(), HEMI)
    this.scene.add(this.hemi)
    const key = new DirectionalLight(col('#EEEEF0'), 2.6)
    key.castShadow = !this.soft
    key.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048)
    key.shadow.bias = -0.0004
    this.scene.add(key, key.target)
    this.key = key
    const fill = new DirectionalLight(col('#838195'), 0.55)
    fill.position.set(0.6, 0.35, -0.7)
    this.scene.add(fill)
    // a cool rim from ahead, so the drone's outline reads against the dark sky
    this.rim = new DirectionalLight(col('#C4BBFF'), 1.3)
    this.rim.position.set(0.4, 0.45, -1)
    this.scene.add(this.rim)

    this.terrain = buildTerrain(mobile)
    this.scene.add(this.terrain.sky, this.terrain.space)
    this.drone = buildDrone(mobile)
    this.scene.add(this.drone.group)
    this.textures.push(...this.drone.textures)
    // the board lies flat in the hull, the die at the drone's origin
    this.addModule(buildModule(mobile, BEATS), this.drone.group)

    // the gimbal camera's view: lines from the lens to a frame round the vehicle, and faint faces
    const pos = new Float32Array(16 * 3)
    const lg = new BufferGeometry()
    lg.setAttribute('position', new BufferAttribute(pos, 3))
    const lines = new LineSegments(lg, new LineBasicMaterial({ color: new Color(0.47, 0.38, 1).multiplyScalar(1.6), transparent: true, depthWrite: false, blending: AdditiveBlending }))
    const face = new Float32Array(12 * 3)
    const fg = new BufferGeometry()
    fg.setAttribute('position', new BufferAttribute(face, 3))
    const faces = new Mesh(fg, new MeshBasicMaterial({ color: new Color(0.26, 0.2, 0.92), transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide }))
    lines.frustumCulled = faces.frustumCulled = false
    this.scene.add(lines, faces)
    this.cone = { lines, faces, pos, face }
  }

  protected layout(p: number, t: number, dt: number) {
    const aspect = (this.canvas.clientWidth || 1) / (this.canvas.clientHeight || 1)
    const idle = 1 - smoothstep(0, 0.09, p)
    const drift = 0.08 * Math.sin(t * 0.11) * idle + 0.012 * Math.sin(t * 0.23) * (1 - smoothstep(0.76, 0.8, p))
    this.rig.apply(this.camera, p, aspect, drift)
    const o = this.rig.out

    // flying: the ground moves while the drone cruises, and stops once it hovers
    const fly = 1 - smoothstep(BEATS.brake[0], BEATS.brake[1], p)
    this.s += dt * SPEED * fly
    const ahead = lerp(64, 24, smootherstep(BEATS.approach[0], BEATS.approach[1], p)) + 120 * smoothstep(0.27, 0.42, p)
    const hot = windowed(p, ...BEATS.classify)
    const ground = 1 - 0.45 * smoothstep(0.3, 0.4, p)
    this.terrain.update(this.s, ahead, t, this.camera, ground, hot, 1 - smoothstep(0.3, 0.36, p))

    // the drone leans into its flight, banks through the road's bends, and flares as it stops
    const d = this.drone.group
    const turn = (roadHeading(this.s + 6) - roadHeading(this.s - 6)) / 12
    const flare = windowed(p, BEATS.brake[0], (BEATS.brake[0] + BEATS.brake[1]) / 2, (BEATS.brake[0] + BEATS.brake[1]) / 2, BEATS.brake[1])
    d.rotation.set(-0.1 * fly + 0.09 * flare, 0, (Math.max(-0.14, Math.min(0.14, turn * 9)) + 0.025 * Math.sin(t * 0.5)) * fly)
    d.position.set(0.02 * Math.sin(t * 0.37) * fly, 0.022 * Math.sin(t * 1.3) * fly, 0)

    // the gimbal camera follows the vehicle while it is being recognised
    this.terrain.vehicle.getWorldPosition(this.vehiclePos)
    const look = windowed(p, BEATS.look[0], BEATS.look[1], BEATS.lookBack[0], BEATS.lookBack[1])
    this.drone.update(p, t, this.vehiclePos, look)
    this.terrain.vehicle.updateMatrixWorld()
    this.vehicleCorners.forEach((c, i) => c.copy(VEHICLE_BOX[i]).applyMatrix4(this.terrain.vehicle.matrixWorld))
    this.updateCone(hot)

    // levels far larger than the frame step aside once they are well outside it
    const outside = o.dist > 0.03
    this.terrain.space.visible = this.terrain.sky.visible = outside
    this.drone.body.visible = o.dist > 0.02
    this.module.group.visible = o.dist > 0.0015
    this.module.update(p, t)
    this.chip?.update(p, t, o.dist)
    this.boardAnchors()

    // the light: violet bounce from the ground while flying, then the robot story's studio light
    const inside = smoothstep(BEATS.canopy[0], BEATS.partLabels[0], p)
    this.hemi.groundColor.copy(GROUND_FLIGHT).lerp(GROUND_BOARD, inside)
    this.hemi.intensity = HEMI * (1 - 0.45 * smoothstep(BEATS.stack[0], BEATS.rise[0], p))
    this.rim.intensity = 1.3 * (1 - inside)
    this.keyDir
      .copy(KEY_FLIGHT)
      .lerp(KEY_BOARD, inside)
      .lerp(KEY_CHIP, smoothstep(BEATS.stack[0], BEATS.rise[0], p))
      .normalize()
    this.placeKey(this.keyDir)
    this.placeFocus()
  }

  private corner = new Vector3()
  private lensPos = new Vector3()

  /** The view cone from the gimbal lens to a frame on the ground round the vehicle. */
  private updateCone(a: number) {
    const { lines, faces, pos, face } = this.cone
    lines.visible = faces.visible = a > 0.002
    if (!lines.visible) return
    this.drone.lens.getWorldPosition(this.lensPos)
    const v = this.terrain.vehicle
    const c: Vector3[] = []
    for (const [x, z] of [
      [-3.4, -2.1],
      [3.4, -2.1],
      [3.4, 2.1],
      [-3.4, 2.1],
    ])
      c.push(v.localToWorld(this.corner.set(x, 0.05, z)).clone())
    let i = 0
    const put = (arr: Float32Array, q: Vector3) => {
      arr[i++] = q.x
      arr[i++] = q.y
      arr[i++] = q.z
    }
    for (let k = 0; k < 4; k++) {
      put(pos, this.lensPos)
      put(pos, c[k])
    }
    for (let k = 0; k < 4; k++) {
      put(pos, c[k])
      put(pos, c[(k + 1) % 4])
    }
    i = 0
    for (let k = 0; k < 4; k++) {
      put(face, this.lensPos)
      put(face, c[k])
      put(face, c[(k + 1) % 4])
    }
    lines.geometry.attributes.position.needsUpdate = true
    faces.geometry.attributes.position.needsUpdate = true
    ;(lines.material as LineBasicMaterial).opacity = a * 0.9
    ;(faces.material as MeshBasicMaterial).opacity = a * 0.07
  }
}

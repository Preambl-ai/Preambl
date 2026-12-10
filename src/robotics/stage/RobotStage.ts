import { DirectionalLight, HemisphereLight, PointLight, Vector3 } from 'three'
import { Engine } from '@/story/stage/Engine'
import { col, smoothstep } from '@/story/stage/math'
import { buildModule } from '@/story/stage/module'
import { backdrop } from '@/story/stage/textures'
import { BEATS } from '../timeline'
import { robotKeys } from './camera'
import { CHEST } from './dims'
import { buildRobot, type Robot } from './robot'
import { buildStudio, type Studio } from './studio'

/**
 * Where the key light comes from: high and front left for the robot, then lower and more
 * frontal once the camera is looking into the chest, where the board stands upright.
 */
const CAVITY_LIGHT = 0.016
const KEY_ROBOT = new Vector3(-0.5, 1, 0.7).normalize()
const KEY_BOARD = new Vector3(-0.45, 0.62, 0.8).normalize()
const HEMI = 0.95
/** Low and raking for the inside of the die, so the cells cast long shadows across the rows. */
const KEY_CHIP = new Vector3(-0.72, 0.58, 0.38).normalize()

/**
 * One continuous dive. Everything nests around the die at the origin and the camera orbits a
 * single focus point, so each level of the story is already in view inside the one before it.
 * Lighting, post-processing and the camera's lens stay constant from start to end: only scale
 * changes, so there is nothing to cut between.
 */
export class Stage extends Engine {
  protected readonly chipBeats = BEATS
  /** a soft light inside the chest, on while it is open */
  private cavityLight!: PointLight
  private hemi!: HemisphereLight
  private keyDir = new Vector3()
  robot!: Robot
  studio!: Studio

  protected cameraKeys() {
    return robotKeys()
  }

  protected buildWorld() {
    const { mobile } = this.opts
    const bg = backdrop()
    this.textures.push(bg)
    this.scene.background = bg

    // the same three lights from the robot to the gates: they follow the focus and scale with it
    this.hemi = new HemisphereLight(col('#6E6C7E'), col('#0E0E10'), HEMI)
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
    this.cavityLight = new PointLight(col('#E9E8EC'), 0, 0.6, 2)
    this.cavityLight.position.set(0, CHEST.open.top - 0.014, CHEST.front - 0.016)
    this.scene.add(this.cavityLight)

    this.studio = buildStudio(mobile)
    this.robot = buildRobot(mobile)
    this.scene.add(this.studio.group, this.robot.group)
    this.textures.push(...this.studio.textures, ...this.robot.textures)
    // stand the board upright in the chest: board (x, y, z) -> world (x, -z, y)
    this.board.rotation.x = Math.PI / 2
    this.addModule(buildModule(mobile, BEATS), this.scene)
  }

  protected layout(p: number, t: number) {
    const aspect = (this.canvas.clientWidth || 1) / (this.canvas.clientHeight || 1)
    // a slow orbit while the intro is up, so the first frame is never still
    const idle = 1 - smoothstep(0, 0.09, p)
    const drift = 0.1 * Math.sin(t * 0.11) * idle + 0.012 * Math.sin(t * 0.23) * (1 - smoothstep(0.76, 0.8, p))
    this.rig.apply(this.camera, p, aspect, drift)
    const o = this.rig.out

    this.robot.update(p, t)
    // levels far larger than the frame step aside once they are well outside it
    this.studio.group.visible = o.dist > 0.12
    this.robot.group.visible = o.dist > 0.02
    this.module.group.visible = o.dist > 0.0015
    this.module.update(p, t)
    this.chip?.update(p, t, o.dist)
    this.boardAnchors()
    ;(this.anchors['robot.visor'] ??= new Vector3()).copy(this.robot.anchors.visor)

    this.cavityLight.intensity = CAVITY_LIGHT * smoothstep(BEATS.plate[0], BEATS.plate[1], p) * (1 - smoothstep(BEATS.lidOff[0], BEATS.lidOff[1], p))
    this.keyDir
      .copy(KEY_ROBOT)
      .lerp(KEY_BOARD, smoothstep(BEATS.plate[0], BEATS.partLabels[0], p))
      .lerp(KEY_CHIP, smoothstep(BEATS.stack[0], BEATS.rise[0], p))
      .normalize()
    // less sky inside the die, so the raking light's shadows read
    this.hemi.intensity = HEMI * (1 - 0.45 * smoothstep(BEATS.stack[0], BEATS.rise[0], p))
    this.placeKey(this.keyDir)
    this.placeFocus()
  }
}

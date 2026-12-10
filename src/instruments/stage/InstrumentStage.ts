import { BufferGeometry, Color, DirectionalLight, Fog, HemisphereLight, Line, LineDashedMaterial, Vector3 } from 'three'
import { Engine } from '@/story/stage/Engine'
import { col, glow, P, smoothstep, windowed } from '@/story/stage/math'
import { buildModule } from '@/story/stage/module'
import { BEATS } from '../timeline'
import { instrumentKeys } from './camera'
import { BEAM, CRYSTAL, IMPACT_X, RINGS, SOURCE, START_X } from './dims'
import { buildEffects, type Effects } from './effects'
import { buildLab, type Lab } from './lab'
import { buildScope, type Scope } from './scope'

/** The key light: high over the bench, over the camera's shoulder at the board, raking across the die. */
const KEY_LAB = new Vector3(-0.45, 0.85, 0.55).normalize()
const KEY_BOARD = new Vector3(-0.45, 0.8, 0.62).normalize()
const KEY_CHIP = new Vector3(-0.72, 0.38, -0.58).normalize()
const HEMI = 0.9
const SKY = col('#6E6C7E')
const GROUND_LAB = col('#1E1A3A')
const GROUND_BOARD = col('#0E0E10')
const RING = glow(P.signal, 1)

/**
 * A particle source, a detector and the instrument box it is wired to, on one bench. The camera
 * rides with a particle down the source's bore and across to the detector; the strike becomes a
 * flash of light, then a pulse that runs down the cable into the box, where a display rises to
 * show it. The samples drop into the FPGA, and the dive into the chip is the same as the robot's.
 */
export class Stage extends Engine {
  protected readonly chipBeats = BEATS
  private hemi!: HemisphereLight
  private rim!: DirectionalLight
  private keyDir = new Vector3()
  lab!: Lab
  fx!: Effects
  scope!: Scope
  private guide!: Line
  private ringCol = new Color()
  private headPos = new Vector3()

  /** the trace on the display, for the recognition bracket */
  get scopeCorners() {
    return this.scope.corners
  }

  protected cameraKeys(portrait: boolean) {
    return instrumentKeys(portrait)
  }

  protected buildWorld() {
    const { mobile } = this.opts
    this.scene.background = new Color(0x000000)
    this.scene.fog = new Fog(0x000000, 4, 10)

    this.hemi = new HemisphereLight(SKY.clone(), GROUND_LAB.clone(), HEMI)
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
    // a cool rim from behind the beam, so the machines' outlines read against the dark
    this.rim = new DirectionalLight(col('#C4BBFF'), 1.2)
    this.rim.position.set(0.3, 0.5, -1)
    this.scene.add(this.rim)

    this.lab = buildLab(mobile)
    this.scene.add(this.lab.group)
    this.textures.push(...this.lab.textures)
    this.fx = buildEffects(mobile)
    this.scene.add(this.fx.group)
    this.scope = buildScope(mobile)
    this.scene.add(this.scope.group)

    // the beam's path, marked out ahead of the particle once it is in the open
    const g = new BufferGeometry().setFromPoints([new Vector3(SOURCE.muzzle, BEAM.y, BEAM.z), new Vector3(CRYSTAL.x0, BEAM.y, BEAM.z)])
    this.guide = new Line(g, new LineDashedMaterial({ color: new Color(0.474, 0.381, 1.0).multiplyScalar(1.3), dashSize: 0.02, gapSize: 0.025, transparent: true, depthWrite: false }))
    this.guide.computeLineDistances()
    this.scene.add(this.guide)

    // the board lies flat in the box, the die at the origin
    this.addModule(buildModule(mobile, BEATS, { battery: false, lidMark: 'FPGA' }), this.scene)
  }

  protected layout(p: number, t: number) {
    const aspect = (this.canvas.clientWidth || 1) / (this.canvas.clientHeight || 1)
    const idle = 1 - smoothstep(0, 0.025, p)
    const drift = 0.06 * Math.sin(t * 0.3) * idle + 0.012 * Math.sin(t * 0.23) * (1 - smoothstep(0.76, 0.8, p))
    this.rig.apply(this.camera, p, aspect, drift)
    const o = this.rig.out
    const fx = this.fx
    // the haze follows the scale, so the bench fades into the dark however close the camera is
    const fog = this.scene.fog as Fog
    fog.near = o.dist * 1.6 + 0.3
    fog.far = o.dist * 5 + 1.6
    fx.scale(this.camera, this.renderer.domElement.height)
    this.scope.scale(this.camera, this.renderer.domElement.height)

    // the particle rides at the camera's focus along the beam until it strikes the crystal
    const show = 1 - smoothstep(BEATS.impact - 0.0015, BEATS.impact + 0.0005, p)
    const x = Math.min(o.focus.x, IMPACT_X)
    fx.particle(x, show, t, o.dist)
    fx.dust(x, smoothstep(0.11, 0.13, p) * (1 - smoothstep(0.25, 0.29, p)), t)

    // each drive ring flares as the particle passes and dims behind it; they idle at a low glow while it waits
    const waiting = 1 - smoothstep(START_X + 0.01, START_X + 0.1, x)
    RINGS.forEach((rx, i) => {
      const d = x - rx
      const k = d < 0 ? 0.12 + 0.9 * Math.exp(-((d / 0.045) ** 2)) + waiting * 0.25 * (0.6 + 0.4 * Math.sin(t * 4 - i * 0.7)) : 0.12 + 1.6 * Math.exp(-d / 0.18)
      this.lab.rings.setColorAt(i, this.ringCol.copy(RING).multiplyScalar(k * 2.4))
    })
    if (this.lab.rings.instanceColor) this.lab.rings.instanceColor.needsUpdate = true
    ;(this.guide.material as LineDashedMaterial).opacity = windowed(p, ...BEATS.beamGuide) * 0.7
    this.guide.visible = (this.guide.material as LineDashedMaterial).opacity > 0.002

    // the strike: a flash in the crystal, light crossing to the tube, a cascade inside it
    const flash = windowed(p, ...BEATS.flash)
    fx.burst(smoothstep(BEATS.flash[0], BEATS.flash[2], p), windowed(p, BEATS.flash[0], BEATS.flash[1], BEATS.flash[1], BEATS.flash[2] + 0.01))
    this.lab.crystal.uniforms.uFlash.value = flash * (0.6 + 0.4 * (1 - smoothstep(BEATS.flash[1], BEATS.flash[2], p)))
    this.lab.crystal.uniforms.uHit.value.set(CRYSTAL.x0 + (CRYSTAL.x1 - CRYSTAL.x0) * 0.3, BEAM.y, BEAM.z)
    const ph = (p - BEATS.photons[0]) / (BEATS.photons[1] - BEATS.photons[0])
    fx.photons(ph, ph > 0 && ph < 1.05 ? 1 : 0)
    const cs = (p - BEATS.cascade[0]) / (BEATS.cascade[1] - BEATS.cascade[0])
    fx.electrons(cs, cs > 0 && cs < 1.02 ? 1 : 0)
    this.lab.dynodes.emissiveIntensity = windowed(p, BEATS.cascade[0], BEATS.cascade[0] + 0.01, BEATS.cascade[1], BEATS.cascade[1] + 0.012) * 1.4

    // the pulse runs down the cable to the box
    const cu = (p - BEATS.cable[0]) / (BEATS.cable[1] - BEATS.cable[0])
    this.lab.cable.glow.uniforms.uHead.value = cu * 1.04
    this.lab.cable.glow.uniforms.uAmt.value = cu > 0 ? 1 - smoothstep(BEATS.cable[1], BEATS.cable[1] + 0.03, p) : 0

    // the display rises from the box, draws the pulse, samples it, and lets the samples fall
    this.scope.update(p, t, BEATS)
    this.lab.emitter.opacity = windowed(p, ...BEATS.scope)

    // labels
    const a = this.anchors
    const L = this.lab.anchors
    a['lab.source'] = L.source
    a['lab.crystal'] = L.crystal
    a['lab.pmt'] = L.pmt
    a['lab.box'] = L.box
    a['scope.trace'] = this.scope.anchors.trace
    a['scope.samples'] = this.scope.anchors.samples
    a['scope.gamma'] = this.scope.anchors.gamma
    a['scope.tail'] = this.scope.anchors.tail
    this.lab.cable.curve.getPointAt(Math.min(1, Math.max(0, cu)), this.headPos)
    a['lab.pulse'] = this.headPos

    // levels far larger than the frame step aside once they are well outside it
    const outside = o.dist > 0.03
    this.lab.group.visible = this.fx.group.visible = this.scope.group.visible = outside
    this.module.group.visible = o.dist > 0.0015
    this.module.update(p, t)
    this.chip?.update(p, t, o.dist)
    this.boardAnchors()

    // the light: violet bounce off the bench, then the robot story's studio light over the board
    const inside = smoothstep(0.54, 0.6, p)
    this.hemi.groundColor.copy(GROUND_LAB).lerp(GROUND_BOARD, inside)
    this.hemi.intensity = HEMI * (1 - 0.45 * smoothstep(BEATS.stack[0], BEATS.rise[0], p))
    this.rim.intensity = 1.2 * (1 - inside)
    this.keyDir
      .copy(KEY_LAB)
      .lerp(KEY_BOARD, inside)
      .lerp(KEY_CHIP, smoothstep(BEATS.stack[0], BEATS.rise[0], p))
      .normalize()
    this.placeKey(this.keyDir)
    this.placeFocus()
  }
}

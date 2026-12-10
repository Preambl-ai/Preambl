import {
  ACESFilmicToneMapping,
  BackSide,
  BoxGeometry,
  BufferGeometry,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  FrontSide,
  Group,
  HalfFloatType,
  InstancedMesh,
  Material,
  Mesh,
  MeshDepthMaterial,
  NoToneMapping,
  Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
  type Texture,
} from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import {
  BlendFunction,
  BloomEffect,
  DepthOfFieldEffect,
  EffectComposer,
  EffectPass,
  NoiseEffect,
  RenderPass,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from 'postprocessing'
import { buildChip, type Chip, type ChipBeats } from './die'
import type { Module } from './module'
import { Rig, type Key } from './rig'

export interface StageOptions {
  mobile: boolean
  /** Called once the first frames have been drawn. */
  onReady?: () => void
  /** Called every rendered frame with the progress shown, after the camera is placed. */
  onFrame?: (p: number, stage: Engine) => void
}

/** What a story page needs from its stage module: a class with the static `create`. */
export interface StageClass {
  create(canvas: HTMLCanvasElement, opts: StageOptions): Promise<Engine>
}

function isSoftwareRenderer(gl: WebGL2RenderingContext) {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER))
    return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name)
  } catch {
    return false
  }
}

const nextTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0))
const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))

/**
 * The machinery every story shares: renderer, post-processing, shader warm-up, the chip that
 * loads in the background, the eased progress and the frame loop. A story subclass builds its
 * world (lights, the machine, the board frame holding the compute module) and lays it out
 * for a progress value; the dive into the chip is the same in every story.
 */
export abstract class Engine {
  readonly renderer: WebGLRenderer
  readonly scene = new Scene()
  readonly camera = new PerspectiveCamera(30, 1, 0.1, 100)
  protected composer: EffectComposer | null = null
  protected dof: DepthOfFieldEffect | null = null
  dofPass: EffectPass | null = null
  /** the shadow-casting key light; it rides with the focus (see placeKey) */
  protected key!: DirectionalLight
  protected rig!: Rig
  protected portrait = false
  /** The board frame: the compute module and, once loaded, the chip. The die sits at its origin. */
  protected board = new Group()
  module!: Module
  chip: Chip | null = null
  /** World positions for the labels, refreshed every frame: 'module.memory', 'chip.weight', ... */
  readonly anchors: Record<string, Vector3> = {}
  /** Beyond this progress the chip is needed right away, even if that costs a frame. */
  protected chipNeededAt = 0.6
  protected bloomSettings = { threshold: 1.0, smoothing: 0.12, intensity: 0.7, radius: 0.6 }
  private chipState: 'none' | 'loading' | 'in' = 'none'
  private raf = 0
  private running = false
  private readyFired = false
  private frames = 0
  private dpr: number
  private slow = 0
  private lastNow = 0
  private startTime = performance.now()
  private idleId = 0
  protected disposed = false
  protected textures: Texture[] = []
  readonly soft: boolean
  /** Progress as shown: follows the scroll with a short time constant, so every move eases. */
  private shown = -1
  progress: () => number = () => 0
  private pinned: number | null = null
  private tmp = new Vector3()

  /** The lights, the world and the board frame (with the module in it). */
  protected abstract buildWorld(): void
  /** Camera keys for this screen shape. */
  protected abstract cameraKeys(portrait: boolean): Key[]
  /** The scroll windows the chip animates over. */
  protected abstract readonly chipBeats: ChipBeats
  /** Lays everything out for progress p at time t (seconds); dt is the frame time. */
  protected abstract layout(p: number, t: number, dt: number): void

  static async create<T extends Engine>(
    this: new (canvas: HTMLCanvasElement, opts: StageOptions, context: WebGL2RenderingContext) => T,
    canvas: HTMLCanvasElement,
    opts: StageOptions,
  ): Promise<T> {
    performance.mark('stage:start')
    const context = canvas.getContext('webgl2', {
      alpha: false,
      depth: true,
      stencil: false,
      antialias: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    })
    if (!context) throw new Error('WebGL 2 is not available')
    await nextTask()
    const stage = new this(canvas, opts, context)
    await nextTask()
    if (!stage.soft) stage.buildEnvironment()
    stage.buildWorld()
    performance.mark('stage:scene')
    await nextTask()
    if (!stage.soft) stage.buildPost()
    stage.resize()
    performance.mark('stage:post')
    return stage
  }

  constructor(
    readonly canvas: HTMLCanvasElement,
    readonly opts: StageOptions,
    context: WebGL2RenderingContext,
  ) {
    this.renderer = new WebGLRenderer({ canvas, context, antialias: false, stencil: false, depth: true, powerPreference: 'high-performance' })
    this.soft = isSoftwareRenderer(context)
    this.dpr = this.soft ? 0.5 : Math.min(window.devicePixelRatio || 1, opts.mobile ? 1.5 : 2)
    this.renderer.setPixelRatio(this.dpr)
    this.renderer.toneMapping = this.soft ? ACESFilmicToneMapping : NoToneMapping
    this.renderer.outputColorSpace = SRGBColorSpace
    this.renderer.shadowMap.enabled = !this.soft
    this.renderer.shadowMap.type = PCFShadowMap
  }

  private buildPost() {
    const { mobile } = this.opts
    this.composer = new EffectComposer(this.renderer, { frameBufferType: HalfFloatType, multisampling: mobile || this.dpr >= 2 ? 0 : 4 })
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    if (!mobile) {
      this.dof = new DepthOfFieldEffect(this.camera, { focusDistance: 10, focusRange: 5, bokehScale: 1.2, resolutionScale: 0.5 })
      this.dofPass = new EffectPass(this.camera, this.dof)
      this.composer.addPass(this.dofPass)
    }
    const b = this.bloomSettings
    const bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: b.threshold, luminanceSmoothing: b.smoothing, intensity: b.intensity, radius: b.radius })
    const tone = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC })
    const vignette = new VignetteEffect({ offset: 0.3, darkness: 0.45 })
    const noise = new NoiseEffect({ blendFunction: BlendFunction.OVERLAY, premultiply: false })
    noise.blendMode.opacity.value = mobile ? 0.07 : 0.09
    this.composer.addPass(new EffectPass(this.camera, bloom, tone, vignette, noise))
  }

  /** Adds the board frame (with the module already in it) wherever the story wants it. */
  protected addModule(module: Module, parent: Object3D) {
    this.module = module
    this.board.add(module.group)
    parent.add(this.board)
    this.textures.push(...module.textures)
  }

  /* ---------------- start-up: compile everything off the main thread ---------------- */

  async warm() {
    const r = this.renderer
    this.update(0, 0, 0)
    // upload textures one per task, so the first frame does not pay for all of them at once
    for (const t of this.textures) {
      if (this.disposed) return
      r.initTexture(t)
      await nextTask()
    }
    performance.mark('stage:textures')
    const rt = this.composer ? new WebGLRenderTarget(1, 1, { type: HalfFloatType }) : null
    r.setRenderTarget(rt)
    const jobs: Promise<unknown>[] = [r.compileAsync(this.scene, this.camera).catch(() => {})]
    if (this.composer) {
      const post = this.postScene()
      jobs.push(r.compileAsync(post, this.camera).catch(() => {}))
      r.setRenderTarget(null)
      jobs.push(r.compileAsync(post, this.camera).catch(() => {}))
    }
    r.setRenderTarget(null)
    jobs.push(this.compileShadows(this.scene))
    jobs.push(this.bakeEnvironment())
    await Promise.all(jobs)
    rt?.dispose()
    performance.mark('stage:warm')
  }

  private depthVariants = new Map<string, MeshDepthMaterial>()

  /**
   * The shadow pass draws every caster with a depth material shaped by the caster's own material
   * (side, map, alpha map) and mesh type. Those programs normally compile on the first frame that
   * draws shadows, all at once; this compiles the same variants in the background instead.
   */
  private async compileShadows(root: Object3D) {
    if (!this.renderer.shadowMap.enabled) return
    const flip = { [FrontSide]: BackSide, [BackSide]: FrontSide, [DoubleSide]: DoubleSide } as Record<number, number>
    const variant = (o: Mesh, m: Material) => {
      const mm = m as Material & { map?: Texture | null; alphaMap?: Texture | null }
      const side = m.shadowSide ?? flip[m.side]
      const custom = o.customDepthMaterial as MeshDepthMaterial | undefined
      const inst = o instanceof InstancedMesh
      const key = [custom?.uuid ?? 'd', side, !!mm.map, !!mm.alphaMap, m.alphaTest, inst, inst && !!(o as InstancedMesh).instanceColor].join('|')
      let d = this.depthVariants.get(key)
      if (!d) {
        d = custom ?? new MeshDepthMaterial()
        d.side = side as typeof d.side
        d.map = mm.map ?? null
        d.alphaMap = mm.alphaMap ?? null
        d.alphaTest = m.alphaTest
        this.depthVariants.set(key, d)
      }
      return d
    }
    const swaps: [Mesh, Material | Material[]][] = []
    root.traverse((o) => {
      const m = o as Mesh
      if (!m.isMesh || !m.castShadow || !m.material) return
      swaps.push([m, m.material])
      m.material = Array.isArray(m.material) ? m.material.map((x) => variant(m, x)) : variant(m, m.material)
    })
    const rt = new WebGLRenderTarget(1, 1)
    this.renderer.setRenderTarget(rt)
    const job = this.renderer.compileAsync(root, this.key.shadow.camera, this.scene).catch(() => {})
    this.renderer.setRenderTarget(null)
    swaps.forEach(([m, mat]) => (m.material = mat))
    await job
    rt.dispose()
  }

  /** A throwaway scene with one full-screen triangle per post-processing material, for compiling. */
  private postScene() {
    const found = new Set<Material>()
    const seen = new Set<object>()
    const scan = (o: unknown, depth: number) => {
      if (!o || typeof o !== 'object' || seen.has(o)) return
      seen.add(o)
      if (o instanceof Material) {
        found.add(o)
        return
      }
      if (depth > 4) return
      if (o instanceof Mesh) return scan(o.material, depth + 1)
      if (o instanceof Object3D || o instanceof WebGLRenderer || ArrayBuffer.isView(o)) return
      for (const v of Object.values(o as Record<string, unknown>)) {
        if (Array.isArray(v)) v.forEach((x) => scan(x, depth + 1))
        else scan(v, depth + 1)
      }
    }
    ;(this.composer as unknown as { passes: unknown[] }).passes.forEach((p) => scan(p, 0))
    const geo = new BufferGeometry()
    geo.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
    geo.setAttribute('uv', new Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2))
    const scene = new Scene()
    for (const m of found) {
      const mesh = new Mesh(geo, m)
      mesh.frustumCulled = false
      scene.add(mesh)
    }
    return scene
  }

  private env: { scene: Scene; pm: PMREMGenerator; stub: WebGLRenderTarget } | null = null

  /**
   * Soft studio reflections. The first pass only lets PMREM allocate its target and materials
   * (rendering is stubbed out), so the scene's materials can compile against a texture of the
   * right shape; the real bake happens once PMREM's own shaders have compiled in the background.
   */
  private buildEnvironment() {
    const env = new RoomEnvironment()
    const pm = new PMREMGenerator(this.renderer)
    const r = this.renderer
    const render = r.render
    r.render = () => {}
    let stub: WebGLRenderTarget
    try {
      stub = pm.fromScene(env, 0.04)
    } finally {
      r.render = render
    }
    this.scene.environment = stub.texture
    this.scene.environmentIntensity = 0.45
    this.env = { scene: env, pm, stub }
  }

  private async bakeEnvironment() {
    const e = this.env
    if (!e) return
    const r = this.renderer
    const internals = e.pm as unknown as Record<string, Material | null>
    const box = new BoxGeometry(1, 1, 1)
    const warm = new Scene()
    for (const k of ['_blurMaterial', '_ggxMaterial', '_integrationMaterial']) {
      const m = internals[k]
      if (m) warm.add(new Mesh(box, m))
    }
    const cam = new PerspectiveCamera(90, 1, 0.1, 100)
    r.setRenderTarget(e.stub)
    const jobs = [r.compileAsync(warm, cam).catch(() => {}), r.compileAsync(e.scene, cam).catch(() => {})]
    r.setRenderTarget(null)
    await Promise.all(jobs)
    if (this.disposed || !this.env) return
    this.env = null
    const baked = e.pm.fromScene(e.scene, 0.04)
    this.scene.environment = baked.texture
    e.stub.dispose()
    e.pm.dispose()
    box.dispose()
  }

  private chipLoad: Promise<void> | null = null

  /** The chip (die, cells, gates) joins the board once its shaders have compiled in the background. */
  private loadChip(async: boolean) {
    return (this.chipLoad ??= this.buildAndAddChip(async))
  }

  private async buildAndAddChip(async: boolean) {
    if (this.disposed) return
    this.chipState = 'loading'
    const chip = (this.chip ??= await buildChip(this.opts.mobile, this.chipBeats))
    if (this.disposed) return
    chip.setLayout(this.portrait)
    if (async) await this.compileInto(chip.group, chip.textures)
    if (this.disposed || chip.group.parent) return
    this.board.add(chip.group)
    this.textures.push(...chip.textures)
    this.chipState = 'in'
  }

  /** Uploads textures one per task and compiles a couple of materials per frame. */
  private async compileInto(group: Object3D, textures: Texture[]) {
    for (const t of textures) {
      if (this.disposed) return
      this.renderer.initTexture(t)
      await nextTask()
    }
    const holders: Object3D[] = []
    const seen = new Set<Material>()
    group.traverse((o) => {
      const m = (o as Mesh).material
      if (!m) return
      const list = Array.isArray(m) ? m : [m]
      if (list.every((x) => seen.has(x))) return
      list.forEach((x) => seen.add(x))
      holders.push(o)
    })
    const rt = this.composer ? new WebGLRenderTarget(1, 1, { type: HalfFloatType }) : null
    for (let i = 0; i < holders.length; i += 2) {
      if (this.disposed || this.chipState === 'in') break
      const batch = new Object3D()
      batch.children = holders.slice(i, i + 2)
      this.renderer.setRenderTarget(rt)
      const job = this.renderer.compileAsync(batch, this.camera, this.scene).catch(() => {})
      this.renderer.setRenderTarget(null)
      await job
      await nextFrame()
    }
    rt?.dispose()
    if (!this.disposed && this.chipState !== 'in') await this.compileShadows(group)
    if (!this.disposed && this.chipState !== 'in') await this.predraw(group)
  }

  /**
   * Some drivers (ANGLE on Direct3D among them) finish a program only on its first real draw,
   * which can stall a frame for a few hundred milliseconds. Draw each new object once, one per
   * frame, into the composer's own buffer (overwritten by the next frame), with its shadow.
   */
  private async predraw(group: Object3D) {
    const target = (this.composer as unknown as { inputBuffer?: WebGLRenderTarget } | null)?.inputBuffer
    if (!target) return
    const meshes: Mesh[] = []
    group.traverse((o) => (o as Mesh).isMesh && meshes.push(o as Mesh))
    for (const item of meshes) {
      await nextFrame()
      if (this.disposed || this.chipState === 'in') return
      const others = this.scene.children.filter((c) => c.visible && !(c as DirectionalLight).isLight)
      const saved = meshes.map((m) => [m.visible, m.frustumCulled] as const)
      others.forEach((c) => (c.visible = false))
      meshes.forEach((m) => (m.visible = m === item))
      item.frustumCulled = false
      this.scene.add(group)
      this.renderer.setRenderTarget(target)
      this.renderer.render(this.scene, this.camera)
      this.renderer.setRenderTarget(null)
      this.scene.remove(group)
      meshes.forEach((m, i) => ([m.visible, m.frustumCulled] = saved[i]))
      others.forEach((c) => (c.visible = true))
    }
  }

  private scheduleChip(p: number) {
    if (this.chipState === 'in') return
    // the camera is about to need it: add it now, even if that costs a frame
    if (p > this.chipNeededAt) {
      if (this.chipState === 'none') void this.loadChip(false)
      else this.chipState = 'in' // a background load is running: let it finish adding without waiting
      if (this.chip && !this.chip.group.parent) {
        this.board.add(this.chip.group)
        this.textures.push(...this.chip.textures)
      }
      return
    }
    // otherwise load it in the background as soon as the first frames are up: it is spread over
    // many short tasks, and is ready long before anyone can scroll to it
    if (this.chipState !== 'none' || this.idleId || !this.readyFired) return
    this.idleId = window.setTimeout(() => void this.loadChip(true).finally(() => (this.idleId = 0)), 250)
  }

  /* ---------------- per frame ---------------- */

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth
    const h = this.canvas.clientHeight || window.innerHeight
    this.renderer.setPixelRatio(this.dpr)
    this.renderer.setSize(w, h, false)
    this.composer?.setSize(w, h, false)
    const portrait = w / h < 1
    if (!this.rig || portrait !== this.portrait) {
      this.portrait = portrait
      this.rig = new Rig(this.cameraKeys(portrait))
      this.chip?.setLayout(portrait)
    }
  }

  /** Lays everything out for progress p at time t (seconds). dt is the frame time, for damping. */
  update(target: number, t: number, dt: number) {
    // ease the shown progress toward the scroll: never a jump, even on a fast flick
    if (this.shown < 0 || dt <= 0) this.shown = target
    else this.shown += (target - this.shown) * (1 - Math.exp(-dt / 0.09))
    if (Math.abs(target - this.shown) < 1e-6) this.shown = target
    const p = this.shown
    this.scheduleChip(p)
    this.layout(p, t, dt)
    return p
  }

  /** The key light rides with the focus from `dir`, and its shadow box scales with what is in frame. */
  protected placeKey(dir: Vector3) {
    const o = this.rig.out
    const k = this.key
    k.target.position.copy(o.focus)
    k.position.copy(o.focus).addScaledVector(dir, o.dist * 3)
    const sc = k.shadow.camera
    const half = o.dist * 0.9
    sc.left = -half
    sc.right = half
    sc.top = half
    sc.bottom = -half
    sc.near = o.dist * 0.2
    sc.far = o.dist * 6
    sc.updateProjectionMatrix()
    k.shadow.normalBias = o.dist * 0.0015
    k.target.updateMatrixWorld()
  }

  /** Depth of field follows the rig: focused on the focus point, with the key's blur and range. */
  protected placeFocus() {
    if (!this.dof || !this.dofPass) return
    const o = this.rig.out
    const coc = this.dof.cocMaterial
    coc.adoptCameraSettings(this.camera)
    coc.focusDistance = o.dist
    coc.focusRange = o.dist * o.range
    this.dof.bokehScale = o.bokeh
    this.dofPass.enabled = o.bokeh > 0.05
  }

  /** Board and chip anchors, in world space. */
  protected boardAnchors() {
    this.board.updateMatrixWorld()
    const m = this.board.matrixWorld
    for (const [k, v] of Object.entries(this.module.anchors)) (this.anchors['module.' + k] ??= new Vector3()).copy(v).applyMatrix4(m)
    if (this.chip?.group.parent) for (const [k, v] of Object.entries(this.chip.anchors)) (this.anchors['chip.' + k] ??= new Vector3()).copy(v).applyMatrix4(m)
  }

  private tick = (now: number) => {
    if (!this.running) return
    this.raf = requestAnimationFrame(this.tick)
    const dt = Math.min(0.1, (now - this.lastNow) / 1000)
    const t = (now - this.startTime) / 1000
    const p = this.update(this.pinned ?? this.progress(), t, this.frames === 0 ? 0 : dt)
    this.draw()
    if (this.frames === 0) performance.mark('stage:frame0')
    this.opts.onFrame?.(p, this)
    this.frames++
    if (!this.readyFired && this.frames >= 3) {
      this.readyFired = true
      this.opts.onReady?.()
    }
    this.adapt(now)
  }

  /** Steps the pixel ratio down if frames run long, so the page holds 60fps. */
  private adapt(now: number) {
    const dt = now - this.lastNow
    this.lastNow = now
    if (this.frames < 30 || dt > 100) return
    this.slow = this.slow * 0.95 + (dt > 19.5 ? 1 : 0) * 0.05
    if (this.slow > 0.6 && this.dpr > 1) {
      this.dpr = Math.max(1, this.dpr - 0.25)
      this.slow = 0
      this.resize()
    }
  }

  draw() {
    if (this.composer) this.composer.render()
    else this.renderer.render(this.scene, this.camera)
  }

  start() {
    if (this.running || this.disposed) return
    this.running = true
    this.lastNow = performance.now()
    this.raf = requestAnimationFrame(this.tick)
  }

  stop() {
    this.running = false
    cancelAnimationFrame(this.raf)
  }

  /** Projects a world point to CSS pixels in the canvas. */
  project(v: Vector3, out: { x: number; y: number; behind: boolean }) {
    const q = this.tmp.copy(v).project(this.camera)
    out.x = (q.x * 0.5 + 0.5) * this.canvas.clientWidth
    out.y = (-q.y * 0.5 + 0.5) * this.canvas.clientHeight
    out.behind = q.z > 1
    return out
  }

  /** Renders one frame at progress p and returns it as an image (for the reduced-motion version). */
  async still(p: number, t = 9): Promise<string> {
    await this.bakeEnvironment()
    await this.loadChip(false)
    this.pinned = p
    this.update(p, t, 0)
    await this.renderer.compileAsync(this.scene, this.camera).catch(() => {})
    this.update(p, t, 0)
    this.draw()
    const url = this.canvas.toDataURL('image/jpeg', 0.84)
    this.pinned = null
    return url
  }

  dispose() {
    this.disposed = true
    this.stop()
    if (this.idleId) window.clearTimeout(this.idleId)
    const groups: Object3D[] = [this.scene]
    if (this.chip && !this.chip.group.parent) groups.push(this.chip.group)
    for (const g of groups)
      g.traverse((o) => {
        const m = o as Mesh
        m.geometry?.dispose()
        const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : []
        mats.forEach((mm) => mm.dispose())
      })
    this.textures.forEach((t) => t.dispose())
    this.depthVariants.forEach((d) => d.dispose())
    this.scene.environment?.dispose()
    this.composer?.dispose()
    this.renderer.dispose()
  }
}

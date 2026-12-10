import {
  BoxGeometry,
  Color,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshDepthMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
  type MeshPhysicalMaterialParameters,
  type Texture,
} from 'three'
import {
  CELL_TONES,
  PATTERN,
  ROW,
  TILE,
  WINDOW,
  canvasTexture,
  cellPatternTexture,
  dieCanvas,
  edgeFade,
  railTextures,
  straps,
  tileCanvas,
  tileLayout,
  windowAlpha,
  type Seg,
} from './chipart'
import { COMPARE_AT, DIE, SCHEM, U } from './dims'
import { clamp01, col, lerp, rng, smootherstep, smoothstep } from './math'
import { BAR_BOTTOM, BAR_X, BUS_Y, GATE_BOT, GATE_TOP, drawPanel, drawSchematic, type Pt } from './schematic'
import { softRect } from './textures'

type Win = readonly [number, number]
/** The scroll windows the chip animates over. */
export interface ChipBeats {
  stack: Win
  clear: Win
  explode: Win
  peel: readonly [Win, Win, Win]
  rise: Win
  schematic: Win
  sweep: Win
  compare: Win
}

export interface Chip {
  group: Group
  textures: Texture[]
  anchors: Record<string, Vector3>
  setLayout(portrait: boolean): void
  /** p: progress; t: seconds; dist: camera distance to the die */
  update(p: number, t: number, dist: number): void
}

/** Drawing units (x right, y up on screen, from straight above) -> world, on the die surface. */
const toWorld = (x: number, y: number, h: number, out = new Vector3()) => out.set(x * U, h, -y * U)

const um = 0.000001

const planeVert = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
/**
 * The schematic: line art plus an arrival-time map. It is drawn on in the order the signal will
 * travel (uDraw), with a bright pen at the front; the weights grow up out of the gates last
 * (uWeights). uSweep (scroll-driven) then lights everything the input has reached; uLoop is a
 * second, repeating pulse used in the comparison, which fades in by itself so nothing jumps.
 */
const schematicFrag = /* glsl */ `
  uniform sampler2D uBase;
  uniform sampler2D uArr;
  uniform float uSweep;
  uniform float uLoop;
  uniform float uLoopAmt;
  uniform float uOpacity;
  uniform float uGrid;
  uniform float uDraw;
  uniform float uWeights;
  varying vec2 vUv;
  float head(float behind) { return exp(-pow(behind / 0.02, 2.0)); }
  void main() {
    vec4 b = texture2D(uBase, vUv);
    vec2 a = texture2D(uArr, vUv).rg;
    // drawing units, y up
    vec2 d = vec2((vUv.x - 0.5) * ${SCHEM.w.toFixed(3)}, (vUv.y - 0.5) * ${SCHEM.h.toFixed(3)});

    float cov = a.g;
    float t = a.r / max(a.g, 0.004);
    float isSig = smoothstep(0.02, 0.25, cov);
    // the signal path draws itself on, front first
    float drawn = smoothstep(-0.002, 0.012, uDraw - t);
    float pen = head(max(uDraw - t, 0.0)) * isSig * step(t, uDraw + 0.004) * step(uDraw, 1.02);
    // each weight grows up out of its gate, left to right
    float k = clamp(uWeights * 1.7 - 0.7 * (d.x + 0.66) / 1.4, 0.0, 1.0);
    float edge = ${(GATE_TOP - 0.012).toFixed(3)} + 0.45 * k;
    float grown = 1.0 - smoothstep(edge - 0.004, edge, d.y);
    float vis = mix(grown, drawn, isSig);

    float behind = uSweep - t;
    float reached = smoothstep(-0.004, 0.0, behind) * cov;
    float lead = head(max(behind, 0.0)) * reached;
    float lb = uLoop - t;
    float loopHead = head(abs(lb)) * cov * uLoopAmt;

    vec3 col = b.rgb * b.a * vis;
    col = mix(col, vec3(0.26, 0.2, 0.92) * 1.4, reached * 0.55);
    col += vec3(0.87, 0.9, 0.95) * ((lead + loopHead) * 4.0 + pen * 1.6 * drawn);
    float A = max(b.a, cov) * vis;

    // the sheet's grid, anti-aliased at any distance
    vec2 g = abs(fract(d / 0.05 + 0.5) - 0.5) * 0.05;
    vec2 fw = fwidth(d);
    vec2 gl = 1.0 - smoothstep(fw * 0.5, fw * 1.5, g);
    float grid = max(gl.x, gl.y) * 0.07 * uGrid * (1.0 - A);
    col += vec3(0.069, 0.238, 0.784) * grid;
    gl_FragColor = vec4(col, uOpacity * max(A, grid));
  }
`
const panelFrag = /* glsl */ `
  uniform sampler2D uBase;
  uniform float uTime;
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    vec4 b = texture2D(uBase, vUv);
    vec3 col = b.rgb * b.a;
    // weights shuttling between memory (left) and processor (right), both ways, all the time
    float glow = 0.0;
    float x = vUv.x * 2.2 - 1.1;
    float y = vUv.y * 1.4 - 0.7;
    for (int k = 0; k < 7; k++) {
      float ly = -0.18 + float(k) * 0.06;
      float dir = mod(float(k), 2.0) < 0.5 ? 1.0 : -1.0;
      float dy = abs(y - ly);
      if (dy > 0.02 || x < -0.5 || x > 0.5) continue;
      for (int n = 0; n < 3; n++) {
        float u = fract(uTime * 0.28 * dir + float(k) * 0.37 + float(n) / 3.0);
        float px = -0.5 + u;
        float d = length(vec2((x - px) * 0.8, dy));
        glow += exp(-pow(d / 0.012, 2.0));
      }
    }
    col += vec3(0.87, 0.9, 0.95) * glow * 2.4;
    gl_FragColor = vec4(col, uOpacity * max(b.a, min(glow, 1.0)));
  }
`

/** The die's surface finish: glassy passivation over the metal, with a faint thin-film sheen. */
const silicon = (o: MeshPhysicalMaterialParameters) =>
  new MeshPhysicalMaterial({
    roughness: 1,
    metalness: 1,
    clearcoat: 0.45,
    clearcoatRoughness: 0.14,
    iridescence: 0.32,
    iridescenceIOR: 1.45,
    iridescenceThicknessRange: [280, 520],
    ...o,
  })

/**
 * Where a peel or a rise has got to at a point: a front that sweeps diagonally across the
 * screen, from top left to bottom right (board -x, -z to +x, +z), w wide.
 */
const sweepGlsl = (u: string, at: string) => /* glsl */ `
  float sweepW = clamp((${at}.x / 5e-4 + ${at}.z / 3e-4) * 0.25 + 0.5, 0.0, 1.0);
  float sweepQ = clamp(${u} * 2.2 - sweepW * 1.2, 0.0, 1.0);
`
interface PeelUniforms {
  uPeel: { value: number }
  uSpread: { value: number }
  uLift: { value: number }
}
/**
 * Metal for the 3D wiring. The layer's floor and thickness scale with uSpread (the stack pulled
 * apart); as the peel front passes, each piece is lifted toward the camera and fades. It also
 * fades at the window's edge (per instance) and as a whole (opacity).
 */
function wireMat(color: string, roughness: number, uni: PeelUniforms) {
  const m = new MeshStandardMaterial({ color: col(color), roughness, metalness: 0.9, transparent: true })
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uni)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aEdge;\nvarying float vEdge;\nvarying float vPeel;\nuniform float uPeel;\nuniform float uSpread;\nuniform float uLift;')
      .replace(
        '#include <project_vertex>',
        `vec4 ip = instanceMatrix * vec4(transformed, 1.0);
        ${sweepGlsl('uPeel', 'ip')}
        ip.y = ip.y * uSpread + sweepQ * sweepQ * uLift;
        vPeel = sweepQ;
        vEdge = aEdge;
        vec4 mvPosition = modelViewMatrix * ip;
        gl_Position = projectionMatrix * mvPosition;`,
      )
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vEdge;\nvarying float vPeel;')
      .replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\ndiffuseColor.a *= vEdge * (1.0 - smoothstep(0.12, 0.9, vPeel));')
  }
  m.customProgramCacheKey = () => 'wire-peel'
  return m
}

/** One layer of wiring as boxes: y0 is the layer's floor, th its thickness, both at 1x height. */
function slab(list: Seg[], y0: number, th: number, mat: MeshStandardMaterial, rx: number, rz: number) {
  const geo = new BoxGeometry(1, 1, 1)
  geo.translate(0, 0.5, 0)
  const mesh = new InstancedMesh(geo, mat, Math.max(list.length, 1))
  mesh.count = list.length
  const edge = new Float32Array(list.length)
  const o = new Object3D()
  list.forEach((s, i) => {
    o.position.set(s.x, y0, s.z)
    if (s.along === 'x') o.scale.set(s.l, th, s.w)
    else o.scale.set(s.w, th, s.l)
    o.updateMatrix()
    mesh.setMatrixAt(i, o.matrix)
    edge[i] = edgeFade(s.x, s.z, rx, rz)
  })
  geo.setAttribute('aEdge', new InstancedBufferAttribute(edge, 1))
  mesh.frustumCulled = false
  return mesh
}

/** Lets the page breathe between the heavy steps of building the chip. */
const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

/** Builds the chip in short steps, so painting its textures never holds up a frame for long. */
export async function buildChip(mobile: boolean, B: ChipBeats): Promise<Chip> {
  const group = new Group()
  group.name = 'chip'
  const textures: Texture[] = []

  /* ---- the die, as a die shot: pads, I/O, interface and analog blocks round a 7 x 7 compute array ---- */
  const tileCanvases: HTMLCanvasElement[] = []
  const dieCanvases: HTMLCanvasElement[] = []
  for (const m of [0, 1] as const) {
    await pause()
    tileCanvases.push(tileCanvas(mobile, m))
  }
  for (const m of [0, 1] as const) {
    await pause()
    dieCanvases.push(dieCanvas(mobile, m, tileCanvases[m]))
  }
  await pause()
  const tileTex = { color: canvasTexture(tileCanvases[0], 0), orm: canvasTexture(tileCanvases[1], 1) }
  const dieTex = { color: canvasTexture(dieCanvases[0], 0), orm: canvasTexture(dieCanvases[1], 1) }
  textures.push(dieTex.color, dieTex.orm, tileTex.color, tileTex.orm)
  const dieTop = silicon({ map: dieTex.color, roughnessMap: dieTex.orm, metalnessMap: dieTex.orm })
  const dieSide = new MeshStandardMaterial({ color: col('#17171B'), roughness: 0.4, metalness: 0.5 })
  const die = new Mesh(new BoxGeometry(DIE.w, DIE.t, DIE.d), [dieSide, dieSide, dieTop, dieSide, dieSide, dieSide])
  die.position.y = -DIE.t / 2
  die.receiveShadow = true
  group.add(die)

  /* ---- every tile of the array, in full detail, laid over the die as the camera comes in ---- */
  const tileMat = silicon({
    map: tileTex.color,
    roughnessMap: tileTex.orm,
    metalnessMap: tileTex.orm,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -4,
  })
  const tileGeo = new PlaneGeometry(TILE.size, TILE.size)
  tileGeo.rotateX(-Math.PI / 2)
  const tiles = new InstancedMesh(tileGeo, tileMat, TILE.n * TILE.n)
  {
    const o = new Object3D()
    for (let i = 0; i < TILE.n; i++)
      for (let j = 0; j < TILE.n; j++) {
        o.position.set((i - (TILE.n - 1) / 2) * TILE.pitch, 0, (j - (TILE.n - 1) / 2) * TILE.pitch)
        o.updateMatrix()
        tiles.setMatrixAt(i * TILE.n + j, o.matrix)
      }
  }
  tiles.receiveShadow = true
  tiles.renderOrder = 0
  group.add(tiles)

  /* ---- the window at the centre of the middle tile, where the cells and wiring are built in 3D ---- */
  const rx = mobile ? WINDOW.mobile : WINDOW.desktop
  const rz = WINDOW.z
  const inWin = (x: number, z: number) => Math.abs(x) < rx && Math.abs(z) < rz
  const L = tileLayout()

  // under the cells, once the wiring is lifted: only the gaps and the power rails
  const rail = railTextures()
  const wAlpha = windowAlpha(rx, rz)
  for (const t of [rail.color, rail.orm]) t.repeat.set(1, Math.round((2 * rz) / ROW))
  textures.push(rail.color, rail.orm, wAlpha)
  // plain standard shading from here down: at this scale the glassy sheen is too fine to see,
  // and these layers fill the screen
  const clearMat = new MeshStandardMaterial({
    roughness: 1,
    metalness: 1,
    map: rail.color,
    roughnessMap: rail.orm,
    metalnessMap: rail.orm,
    alphaMap: wAlpha,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -8,
  })
  const clear = new Mesh(new PlaneGeometry(2 * rx, 2 * rz), clearMat)
  clear.rotation.x = -Math.PI / 2
  clear.receiveShadow = true
  clear.renderOrder = 1
  group.add(clear)

  await pause()
  // the standard cells: the same cells the tile texture paints, as blocks that rise out of the surface
  const zones = [[0, 0], COMPARE_AT.landscape, COMPARE_AT.portrait].map(([cx, cy]) => ({
    x: cx * U,
    z: -cy * U,
    hx: (SCHEM.w / 2 + 0.16) * U,
    hz: (SCHEM.h / 2 + 0.16) * U,
  }))
  const cells = L.cells.filter((c) => inWin(c.x, c.z + ROW / 2))
  const cellGeo = new BoxGeometry(1, 1, 1)
  cellGeo.translate(0, 0.5, 0)
  const pattern = cellPatternTexture()
  textures.push(pattern)
  const avg = new Color(CELL_TONES[2])
  const uni = {
    uRise: { value: 0 },
    uSink: { value: 0 },
    uSinkPanel: { value: 0 },
    uPortrait: { value: 0 },
    uPattern: { value: 0 },
    uDim: { value: 1 },
    uPat: { value: pattern },
    uInvAvg: { value: new Vector3(1 / avg.r, 1 / avg.g, 1 / avg.b) },
  }
  // cells under a drawing sink in a wave from its centre out, and only part way at its edge
  const riseGlsl = /* glsl */ `
    vec3 wave = clamp(vec3(uSink, uSinkPanel, uSinkPanel) * 1.7 - aDist * 0.7, 0.0, 1.0);
    wave *= aZone * (1.0 - 0.6 * smoothstep(0.72, 1.0, aDist));
    float sink = max(wave.x, mix(wave.y, wave.z, uPortrait));
    vec3 cellAt = instanceMatrix[3].xyz;
    ${sweepGlsl('uRise', 'cellAt')}
    transformed.y *= max(smoothstep(0.0, 1.0, sweepQ) * aEdge * mix(1.0, 0.06, sink), 0.022);
  `
  const head = '#include <common>\nattribute vec3 aZone;\nattribute vec3 aDist;\nattribute float aEdge;\nattribute float aKind;\nuniform float uRise;\nuniform float uSink;\nuniform float uSinkPanel;\nuniform float uPortrait;'
  const cellMat = new MeshStandardMaterial({ roughness: 0.46, metalness: 0.2 })
  cellMat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uni)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', head + '\nvarying vec2 vXZ;\nvarying float vTop;\nvarying float vSink;\nvarying float vKind;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n' + riseGlsl + '\nvXZ = (instanceMatrix * vec4(position, 1.0)).xz;\nvTop = clamp(normal.y, 0.0, 1.0);\nvSink = sink;\nvKind = aKind;',
      )
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uPat;\nuniform float uPattern;\nuniform float uDim;\nuniform vec3 uInvAvg;\nvarying vec2 vXZ;\nvarying float vTop;\nvarying float vSink;\nvarying float vKind;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 puv = vec2(vXZ.x / ${PATTERN.w.toExponential(6)}, (1.0 - fract(vXZ.y / ${ROW.toExponential(6)} + 0.5)) * 0.5 + (1.0 - vKind) * 0.5);
        vec3 pat = texture2D(uPat, puv, -0.6).rgb;
        diffuseColor.rgb = mix(diffuseColor.rgb, pat * diffuseColor.rgb * uInvAvg, uPattern * vTop);
        diffuseColor.rgb *= mix(1.0, 0.32, vSink) * uDim;`,
      )
  }
  cellMat.customProgramCacheKey = () => 'cells-6'
  // the shadow pass uses the same rise and sink, so flat cells cast no tall shadows
  const cellDepth = new MeshDepthMaterial()
  cellDepth.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uni)
    sh.vertexShader = sh.vertexShader.replace('#include <common>', head).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + riseGlsl)
  }
  cellDepth.customProgramCacheKey = () => 'cells-depth-6'
  const cells3d = new InstancedMesh(cellGeo, cellMat, cells.length)
  {
    const zoneAttr = new Float32Array(cells.length * 3)
    const distAttr = new Float32Array(cells.length * 3)
    const edgeAttr = new Float32Array(cells.length)
    const kindAttr = new Float32Array(cells.length)
    const o = new Object3D()
    const c = new Color()
    const r = rng(21)
    cells.forEach((cl, i) => {
      const cz = cl.z + ROW / 2
      o.position.set(cl.x, 0, cz)
      o.scale.set(cl.w * 0.86, (3.6 + r() * 2.4) * um, ROW * 0.76)
      o.updateMatrix()
      cells3d.setMatrixAt(i, o.matrix)
      cells3d.setColorAt(i, c.set(CELL_TONES[cl.tone]))
      zones.forEach((q, k) => {
        const d = Math.max(Math.abs(cl.x - q.x) / q.hx, Math.abs(cz - q.z) / q.hz)
        zoneAttr[i * 3 + k] = d < 1 ? 1 : 0
        distAttr[i * 3 + k] = Math.min(d, 1)
      })
      edgeAttr[i] = edgeFade(cl.x, cz, rx, rz)
      kindAttr[i] = cl.kind
    })
    cellGeo.setAttribute('aZone', new InstancedBufferAttribute(zoneAttr, 3))
    cellGeo.setAttribute('aDist', new InstancedBufferAttribute(distAttr, 3))
    cellGeo.setAttribute('aEdge', new InstancedBufferAttribute(edgeAttr, 1))
    cellGeo.setAttribute('aKind', new InstancedBufferAttribute(kindAttr, 1))
  }
  cells3d.customDepthMaterial = cellDepth
  cells3d.castShadow = true
  cells3d.receiveShadow = true
  cells3d.frustumCulled = false
  group.add(cells3d)

  // the wiring above the cells, three layers, lifted away one at a time from the top down
  const win = (list: Seg[]) => list.filter((s) => inWin(s.x, s.z))
  const st = straps(-rx, -rz, rx, rz, 32 * um)
  const peelUni = (): PeelUniforms => ({ uPeel: { value: 0 }, uSpread: { value: 1 }, uLift: { value: 0 } })
  const [uS, u3, u2] = [peelUni(), peelUni(), peelUni()]
  const strapMat = wireMat('#8E8C9C', 0.26, uS)
  const m3Mat = wireMat('#7F7C90', 0.3, u3)
  const viaMat = wireMat('#B6AFE2', 0.3, u3)
  const m2Mat = wireMat('#6E6C7E', 0.32, u2)
  const layers = [
    { uni: uS, mats: [strapMat], meshes: [slab([...st.v, ...st.h], 5.6 * um, 1.3 * um, strapMat, rx, rz)] },
    { uni: u3, mats: [m3Mat, viaMat], meshes: [slab(win(L.m3), 3.8 * um, 0.55 * um, m3Mat, rx, rz), slab(win(L.vias), 2.85 * um, 0.95 * um, viaMat, rx, rz)] },
    { uni: u2, mats: [m2Mat], meshes: [slab(win(L.m2), 2.4 * um, 0.45 * um, m2Mat, rx, rz)] },
  ].map((ly, k) => {
    for (const m of ly.meshes) {
      m.renderOrder = 4 - k
      group.add(m)
    }
    return ly
  })

  /* ---- the gates, lying on the die ---- */
  await pause()
  const { baseTex, arrTex, L: S } = drawSchematic(mobile)
  await pause()
  textures.push(baseTex, arrTex)
  // a dark plate under the drawing, soft at the edges, so its lines read cleanly over the cells
  const plate = softRect(0.3)
  textures.push(plate)
  const padMat = new MeshBasicMaterial({ color: col('#1a191f'), alphaMap: plate, transparent: true, depthWrite: false, opacity: 0 })
  const pad = new Mesh(new PlaneGeometry(SCHEM.w * U * 1.3, SCHEM.h * U * 1.4), padMat)
  pad.rotation.x = -Math.PI / 2
  pad.position.y = SCHEM.y * 0.6
  pad.renderOrder = 5
  group.add(pad)
  const schMat = new ShaderMaterial({
    vertexShader: planeVert,
    fragmentShader: schematicFrag,
    uniforms: {
      uBase: { value: baseTex },
      uArr: { value: arrTex },
      uSweep: { value: -0.1 },
      uLoop: { value: -1 },
      uLoopAmt: { value: 0 },
      uOpacity: { value: 0 },
      uGrid: { value: 0 },
      uDraw: { value: -0.1 },
      uWeights: { value: 0 },
    },
    transparent: true,
    depthWrite: false,
  })
  const sch = new Mesh(new PlaneGeometry(SCHEM.w * U, SCHEM.h * U), schMat)
  sch.rotation.x = -Math.PI / 2
  sch.position.y = SCHEM.y
  sch.renderOrder = 6
  group.add(sch)

  // the conventional picture, for comparison: memory and processor with weights shuttling between them
  await pause()
  const panelTex = drawPanel(mobile)
  textures.push(panelTex)
  const panelMat = new ShaderMaterial({
    vertexShader: planeVert,
    fragmentShader: panelFrag,
    uniforms: { uBase: { value: panelTex }, uTime: { value: 0 }, uOpacity: { value: 0 } },
    transparent: true,
    depthWrite: false,
  })
  const panel = new Mesh(new PlaneGeometry(SCHEM.w * U, SCHEM.h * U), panelMat)
  panel.rotation.x = -Math.PI / 2
  panel.position.y = SCHEM.y
  panel.renderOrder = 6
  const panelPad = new Mesh(pad.geometry, padMat.clone())
  panelPad.rotation.x = -Math.PI / 2
  panelPad.position.y = SCHEM.y * 0.6
  panelPad.renderOrder = 5
  group.add(panel, panelPad)

  let at: readonly [number, number] = COMPARE_AT.landscape
  const setLayout = (portrait: boolean) => {
    at = portrait ? COMPARE_AT.portrait : COMPARE_AT.landscape
    uni.uPortrait.value = portrait ? 1 : 0
    toWorld(at[0], at[1], SCHEM.y, panel.position)
    panelPad.position.set(panel.position.x, SCHEM.y * 0.6, panel.position.z)
  }
  setLayout(false)

  const anchorUnits: Record<string, () => Pt> = {
    weight: () => [BAR_X[7] + 0.03, BAR_BOTTOM + 0.2],
    input: () => [-1.0, BUS_Y],
    and: () => [BAR_X[0] - 0.05, (GATE_TOP + GATE_BOT) / 2],
    adder: () => [S.s1[3].x + 0.075, -0.15],
    xor: () => [S.s3[0].x + 0.065, -0.54],
    result: () => [1.02, -0.64],
    memory: () => [at[0] - 0.74, at[1] + 0.36],
    processor: () => [at[0] + 0.74, at[1] + 0.26],
    capLeft: () => [at[0], at[1] - 0.52],
    capRight: () => [0, -0.82],
  }
  const anchors: Record<string, Vector3> = { die: new Vector3(DIE.w * 0.36, 0, DIE.d * 0.5) }
  for (const k of Object.keys(anchorUnits)) anchors[k] = new Vector3()

  const update = (p: number, t: number, dist: number) => {
    // die -> tiles in detail: the tile texture takes over as the die texture runs out of pixels
    const tileOp = smoothstep(0.012, 0.005, dist)
    tileMat.opacity = tileOp
    // once the view sits inside one tile, and then inside the cleared window, the layers under it are hidden
    const clearOp = smoothstep(B.clear[0], B.clear[1], p)
    const inWindow = clearOp > 0.999 && dist < (mobile ? 0.00045 : 0.0008)
    tiles.visible = tileOp > 0.002 && !inWindow
    dieTop.visible = !(tileOp > 0.999 && dist < 0.0015)

    // the wiring arrives in 3D over its painted copy, the painted wiring under it is cleared,
    // the layers separate, and each is lifted off toward the camera, top layer first
    const stackIn = smoothstep(B.stack[0], B.stack[1], p)
    cells3d.visible = p > B.stack[0]
    clearMat.opacity = clearOp
    clear.visible = clearOp > 0.002
    const spread = lerp(0.045, 4, smootherstep(B.explode[0], B.explode[1], p))
    layers.forEach((ly, k) => {
      const q = clamp01((p - B.peel[k][0]) / (B.peel[k][1] - B.peel[k][0]))
      ly.uni.uPeel.value = q
      ly.uni.uSpread.value = spread
      ly.uni.uLift.value = dist * 0.3
      for (const m of ly.mats) m.opacity = stackIn
      for (const m of ly.meshes) m.visible = stackIn > 0.003 && q < 1
    })
    // the cells rise behind the last peel, and their tops show their transistors
    uni.uRise.value = clamp01((p - B.rise[0]) / (B.rise[1] - B.rise[0]))
    uni.uPattern.value = smoothstep(B.peel[2][0], B.rise[1], p)

    // the gates: the cells under them settle, the sheet comes in, the lines draw on, the weights grow
    const s = clamp01((p - B.schematic[0]) / (B.schematic[1] - B.schematic[0]))
    const settle = smootherstep(0, 0.4, s)
    uni.uSink.value = settle
    // the rest of the field steps back, so the drawing and the copy read
    uni.uDim.value = 1 - 0.7 * settle
    padMat.opacity = settle * 0.72
    schMat.uniforms.uOpacity.value = settle
    schMat.uniforms.uGrid.value = settle
    schMat.uniforms.uDraw.value = -0.03 + 1.1 * clamp01((s - 0.16) / 0.62)
    schMat.uniforms.uWeights.value = smootherstep(0.6, 1, s)
    sch.visible = pad.visible = settle > 0.001
    const sweep = clamp01((p - B.sweep[0]) / (B.sweep[1] - B.sweep[0]))
    schMat.uniforms.uSweep.value = -0.05 + 1.12 * sweep
    // in the comparison, a repeating pulse keeps running through the gates
    // after the sweep the signal keeps looping through the gates
    schMat.uniforms.uLoopAmt.value = smootherstep(B.compare[0], B.compare[1], p)
    // the side-by-side memory/processor diagram is not shown on this page
    const cmp = 0
    schMat.uniforms.uLoop.value = ((t * 0.36) % 1.4) - 0.1
    uni.uSinkPanel.value = cmp
    panelMat.uniforms.uOpacity.value = cmp * 0.85
    ;(panelPad.material as MeshBasicMaterial).opacity = cmp * 0.92
    panelMat.uniforms.uTime.value = t
    panel.visible = panelPad.visible = cmp > 0.001

    for (const k of Object.keys(anchorUnits)) {
      const [x, y] = anchorUnits[k]()
      toWorld(x, y, SCHEM.y, anchors[k])
    }
  }

  return { group, textures, anchors, setLayout, update }
}

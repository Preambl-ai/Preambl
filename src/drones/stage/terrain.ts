import {
  AdditiveBlending,
  BufferGeometry,
  CylinderGeometry,
  EdgesGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  LineSegments,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Shape,
  Vector2,
  Vector3,
  type Camera,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { rng } from '@/story/stage/math'
import { ALT, LANE, ROAD, SPAN } from './dims'

/**
 * A holographic landscape: rolling hills drawn as glowing contour lines over a faint grid, a
 * road cut along the valley floor, wireframe trees, and one vehicle on the road that the drone
 * is following. Everything is built in "terrain space" (metres, the road runs toward -z) and a
 * single group transform carries it past the drone, which stays near the world origin.
 * The height field is evaluated on the GPU (in the vertex and fragment shaders), so the
 * contours stay smooth at any distance and the ground can scroll forever.
 */

/* ---------------- the road, shared by the shaders and the CPU ---------------- */

export const roadX = (z: number) => 9 * Math.sin(z * 0.011) + 4 * Math.sin(z * 0.027 + 1.1)
export const roadDX = (z: number) => 9 * 0.011 * Math.cos(z * 0.011) + 4 * 0.027 * Math.cos(z * 0.027 + 1.1)
export const roadH = (z: number) => 0.8 * Math.sin(z * 0.017 + 0.4) + 0.4 * Math.sin(z * 0.041)

const ROAD_GLSL = /* glsl */ `
  float roadX(float z) { return 9.0 * sin(z * 0.011) + 4.0 * sin(z * 0.027 + 1.1); }
  float roadDX(float z) { return 9.0 * 0.011 * cos(z * 0.011) + 4.0 * 0.027 * cos(z * 0.027 + 1.1); }
  float roadH(float z) { return 0.8 * sin(z * 0.017 + 0.4) + 0.4 * sin(z * 0.041); }
  // signed distance across the road, in metres
  float roadD(vec2 q) { float dx = roadDX(q.y); return (q.x - roadX(q.y)) / sqrt(1.0 + dx * dx); }
  float hills(vec2 q) {
    vec2 w = q + 5.0 * vec2(sin(q.y * 0.043 + 1.3), sin(q.x * 0.037 + 0.4));
    float h = 3.2 * sin(w.x * 0.031 + 0.9) * sin(w.y * 0.027 + 2.1);
    h += 1.6 * sin(dot(w, vec2(0.071, 0.052)) + 0.3);
    h += 1.1 * sin(dot(w, vec2(-0.061, 0.094)) + 1.7);
    h += 0.6 * sin(dot(w, vec2(0.17, -0.12)) + 2.9);
    h += 0.32 * sin(dot(w, vec2(-0.23, -0.29)) + 0.5);
    h += 0.16 * sin(dot(w, vec2(0.43, 0.37)) + 4.1);
    return h;
  }
  // ground height: the road runs along a flat valley floor, and the hills and valley walls rise away from it
  float ground(vec2 q, out float d) {
    d = roadD(q);
    float ad = abs(d);
    float bank = smoothstep(${(ROAD.half + 0.9).toFixed(2)}, ${(ROAD.half + 7).toFixed(2)}, ad);
    float valley = smoothstep(7.0, 48.0, ad);
    return roadH(q.y) + bank * 0.7 + valley * (hills(q) * 1.7 + 2.5) + 7.0 * smoothstep(30.0, 160.0, ad);
  }
`

/** The point on the road (terrain space, x and z) at distance s along it, and the road's heading there. */
export function roadAt(s: number, lateral = 0, out = new Vector3()) {
  const z = -s
  const dx = roadDX(z)
  const n = Math.hypot(1, dx)
  // moving forward, the road runs along (-dx, -1)/n; its right-hand side is along (1, -dx)/n
  out.set(roadX(z) + lateral / n, roadH(z), z - (lateral * dx) / n)
  return out
}

/** The turn about y that points the road at distance s along world -z. */
export const roadHeading = (s: number) => -Math.atan(roadDX(-s))

/* ---------------- materials ---------------- */

const VIOLET = 'vec3(0.258, 0.198, 0.922)'
const LAVENDER = 'vec3(0.474, 0.381, 1.0)'

const groundVert = /* glsl */ `
  ${ROAD_GLSL}
  uniform vec2 uCenter;
  varying vec3 vT;
  varying vec3 vN;
  void main() {
    vec2 q = position.xz + uCenter;
    float d;
    float h = ground(q, d);
    float hx = ground(q + vec2(0.7, 0.0), d);
    float hz = ground(q + vec2(0.0, 0.7), d);
    vN = normalize(vec3(h - hx, 0.7, h - hz));
    vT = vec3(q.x, h, q.y);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(vT, 1.0);
  }
`

const groundFrag = /* glsl */ `
  ${ROAD_GLSL}
  uniform vec3 uCam;
  uniform vec2 uDrone;
  uniform float uTime;
  uniform float uAmt;
  uniform float uMarker;
  varying vec3 vT;
  varying vec3 vN;
  // a 1px anti-aliased line on every multiple of 1/k, thickened by w
  float grid1(float v, float k, float w) {
    float g = v * k;
    float fw = max(fwidth(g), 1e-5);
    float a = abs(fract(g - 0.5) - 0.5) / (fw * w);
    // lines closer than a few pixels apart fade out instead of turning to noise
    return (1.0 - min(a, 1.0)) * (1.0 - smoothstep(0.18, 0.42, fw));
  }
  float at(float v, float c, float w) {
    float fw = max(fwidth(v), 1e-5);
    return 1.0 - smoothstep(0.0, fw * w, abs(v - c));
  }
  void main() {
    vec2 q = vT.xz;
    float d;
    float h = ground(q, d);
    float dist = length(vT - uCam);

    float minor = grid1(h, 1.0 / 1.5, 1.0);
    float major = grid1(h, 1.0 / 7.5, 1.3);
    float lat = max(grid1(q.x, 1.0 / 16.0, 1.0), grid1(q.y, 1.0 / 16.0, 1.0));
    float ad = abs(d);
    float onRoad = 1.0 - smoothstep(${ROAD.half.toFixed(2)}, ${(ROAD.half + 0.4).toFixed(2)}, ad);
    float edges = at(ad, ${ROAD.half.toFixed(2)}, 1.6);
    float dash = at(d, 0.0, 1.3) * step(0.5, fract(q.y / 7.0));
    // keep the valley floor clear of contours, so the road reads
    minor *= 1.0 - onRoad;
    major *= 1.0 - onRoad;
    lat *= 1.0 - onRoad * 0.7;

    // a scan pulse leaves the drone's ground point every few seconds and lights what it crosses
    float r = length(q - uDrone);
    float R = fract(uTime / 3.6) * 150.0;
    float fw = max(fwidth(r), 1e-4);
    float ring = (1.0 - smoothstep(0.0, max(0.25, fw * 1.6), abs(r - R))) * (1.0 - R / 150.0);
    float wake = smoothstep(R - 30.0, R, r) * step(r, R) * (1.0 - R / 150.0);
    // the drone's mark on the ground below it
    float mark = (at(r, 3.0, 1.5) + at(r, 4.6, 1.0) * 0.5) * uMarker;
    float tick = step(r, 6.2) * step(3.8, r);
    mark += (at(abs(q.x - uDrone.x), 0.0, 1.2) + at(abs(q.y - uDrone.y), 0.0, 1.2)) * tick * uMarker;

    // a slow wave of brightness runs along the ground toward the drone
    float wave = 0.78 + 0.22 * sin(q.y * 0.12 + uTime * 1.6);

    float lambert = max(dot(vN, normalize(vec3(-0.35, 0.8, -0.45))), 0.0);
    vec3 col = ${VIOLET} * (0.004 + 0.026 * lambert * lambert);
    col += ${VIOLET} * minor * 0.4 * wave;
    col += ${LAVENDER} * major * 1.05 * wave;
    col += ${VIOLET} * lat * 0.1;
    col += ${VIOLET} * onRoad * 0.025;
    col += ${LAVENDER} * edges * 1.1;
    col += vec3(0.85, 0.82, 1.0) * dash * 1.6;
    col += ${LAVENDER} * (ring * 0.9 + wake * 1.2 * max(minor, major));
    col += ${LAVENDER} * mark * 1.6;

    // distance: lines thin out into a faint violet haze at the horizon
    float far = smoothstep(90.0, 320.0, dist);
    col = mix(col, vec3(0.014, 0.012, 0.036), far);
    gl_FragColor = vec4(col * uAmt, 1.0);
  }
`

const lineVert = /* glsl */ `
  ${ROAD_GLSL}
  uniform float uCenterZ;
  uniform float uSpan;
  attribute vec2 aBase;
  varying float vDist;
  varying float vH;
  uniform vec3 uCam;
  void main() {
    // trees repeat every uSpan metres along the road, so the forest never runs out
    vec2 b = aBase;
    b.y += uSpan * floor((uCenterZ - b.y) / uSpan + 0.5);
    b.x += roadX(b.y);
    float d;
    float h = ground(b, d);
    vec3 p = vec3(b.x, h, b.y) + position;
    vDist = length(p - uCam);
    vH = position.y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`
const lineFrag = /* glsl */ `
  uniform float uAmt;
  varying float vDist;
  varying float vH;
  void main() {
    // thin out near the camera, so the drone always has clear air round it
    float fade = smoothstep(26.0, 70.0, vDist) * (1.0 - smoothstep(90.0, 280.0, vDist));
    vec3 col = mix(${VIOLET}, ${LAVENDER}, clamp(vH / 8.0, 0.0, 1.0)) * 0.55;
    gl_FragColor = vec4(col * fade * uAmt, 1.0);
  }
`

/** Hologram faces: bright at grazing angles, with scan lines running up them. */
const holoVert = /* glsl */ `
  varying vec3 vN;
  varying vec3 vV;
  varying float vY;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vN = normalize(mat3(modelMatrix) * normal);
    vV = normalize(cameraPosition - wp.xyz);
    vY = position.y;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`
const holoFrag = /* glsl */ `
  uniform float uAmt;
  uniform float uTime;
  uniform float uHot;
  varying vec3 vN;
  varying vec3 vV;
  varying float vY;
  void main() {
    float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);
    float scan = smoothstep(0.55, 1.0, sin(vY * 40.0 - uTime * 6.0));
    vec3 col = ${LAVENDER} * (0.05 + f * 0.6 + scan * 0.12) * (1.0 + uHot * 1.4);
    gl_FragColor = vec4(col * uAmt, 1.0);
  }
`
const edgeFrag = /* glsl */ `
  uniform float uAmt;
  uniform float uHot;
  void main() { gl_FragColor = vec4(${LAVENDER} * (1.3 + uHot * 1.6) * uAmt, 1.0); }
`
const plainVert = /* glsl */ `
  void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`

const additive = (vertexShader: string, fragmentShader: string, uniforms: Record<string, { value: unknown }>) =>
  new ShaderMaterial({ vertexShader, fragmentShader, uniforms, transparent: true, depthWrite: false, blending: AdditiveBlending })

/* ---------------- geometry ---------------- */

/** A low-poly pine as line segments: a trunk and three stacked cones, base at the origin. */
function pine(h: number, r: number, sides: number, out: number[]) {
  const seg = (a: number[], b: number[]) => out.push(...a, ...b)
  seg([0, 0, 0], [0, h * 0.28, 0])
  for (let k = 0; k < 3; k++) {
    const y0 = h * (0.22 + k * 0.2)
    const rr = r * (1 - k * 0.27)
    const apex = [0, y0 + h * (0.5 - k * 0.06), 0]
    const ring: number[][] = []
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2 + k * 0.4
      ring.push([Math.cos(a) * rr, y0, Math.sin(a) * rr])
    }
    for (let i = 0; i < sides; i++) {
      seg(ring[i], ring[(i + 1) % sides])
      seg(ring[i], apex)
    }
  }
}

/** A car's side profile, extruded across its width, plus four wheels. Length along x, nose at -x. */
function vehicleGeometry() {
  const s = new Shape()
  const pts: [number, number][] = [
    [-2.3, 0.34],
    [-2.32, 0.78],
    [-2.12, 0.96],
    [-0.95, 1.08],
    [-0.3, 1.56],
    [0.95, 1.58],
    [1.72, 1.18],
    [2.22, 1.06],
    [2.32, 0.82],
    [2.3, 0.34],
  ]
  s.moveTo(...pts[0])
  pts.slice(1).forEach((p) => s.lineTo(...p))
  s.closePath()
  const body = new ExtrudeGeometry(s, { depth: 1.84, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 1 })
  body.translate(0, 0, -0.92)
  const wheels: BufferGeometry[] = []
  for (const x of [-1.42, 1.42])
    for (const z of [-0.86, 0.86]) {
      const w = new CylinderGeometry(0.36, 0.36, 0.26, 16)
      w.rotateX(Math.PI / 2)
      w.translate(x, 0.36, z)
      wheels.push(w)
    }
  return { body, wheels: mergeGeometries(wheels) }
}

export interface Terrain {
  /** carries the whole landscape past the drone */
  space: Group
  sky: Mesh
  vehicle: Group
  /** the drone's position along the road, metres */
  s: number
  /** Lays the landscape out: s is the drone's distance along the road, ahead how far the vehicle leads. */
  update(s: number, ahead: number, t: number, camera: Camera, amt: number, hot: number, marker: number): void
}

export function buildTerrain(mobile: boolean): Terrain {
  const space = new Group()
  space.name = 'terrain'

  // the ground: one plane under the drone, re-centred on a grid step as the ground moves
  const SIZE = 680
  const segs = mobile ? 220 : 340
  const step = SIZE / segs
  const plane = new PlaneGeometry(SIZE, SIZE, segs, segs).rotateX(-Math.PI / 2)
  const groundMat = new ShaderMaterial({
    vertexShader: groundVert,
    fragmentShader: groundFrag,
    uniforms: {
      uCenter: { value: new Vector2() },
      uCam: { value: new Vector3() },
      uDrone: { value: new Vector2() },
      uTime: { value: 0 },
      uAmt: { value: 1 },
      uMarker: { value: 1 },
    },
  })
  const ground = new Mesh(plane, groundMat)
  ground.frustumCulled = false
  space.add(ground)

  // the forest: line pines either side of the road, repeating along it
  const rand = rng(41)
  const n = mobile ? 200 : 360
  const pos: number[] = []
  const base: number[] = []
  for (let i = 0; i < n; i++) {
    const side = rand() < 0.5 ? -1 : 1
    const lat = side * (ROAD.half + 12 + Math.pow(rand(), 1.3) * 210)
    const z = -rand() * SPAN
    const before = pos.length
    pine(4 + rand() * 5.5, 1.1 + rand() * 1.4, rand() < 0.5 ? 5 : 6, pos)
    for (let k = before; k < pos.length; k += 3) base.push(lat, z)
  }
  const treeGeo = new BufferGeometry()
  treeGeo.setAttribute('position', new Float32BufferAttribute(pos, 3))
  treeGeo.setAttribute('aBase', new Float32BufferAttribute(base, 2))
  const treeMat = additive(lineVert, lineFrag, { uCenterZ: { value: 0 }, uSpan: { value: SPAN }, uCam: { value: new Vector3() }, uAmt: { value: 1 } })
  const trees = new LineSegments(treeGeo, treeMat)
  trees.frustumCulled = false
  space.add(trees)

  // the vehicle the drone is following: hologram faces with bright edges
  const vehicle = new Group()
  const vg = vehicleGeometry()
  const holo = additive(holoVert, holoFrag, { uAmt: { value: 1 }, uTime: { value: 0 }, uHot: { value: 0 } })
  const edge = additive(plainVert, edgeFrag, { uAmt: { value: 1 }, uHot: { value: 0 } })
  vehicle.add(new Mesh(vg.body, holo), new LineSegments(new EdgesGeometry(vg.body, 28), edge), new Mesh(vg.wheels, holo), new LineSegments(new EdgesGeometry(vg.wheels, 40), edge))
  space.add(vehicle)

  // the sky: a full-screen triangle at the far plane, coloured by view height
  const skyGeo = new BufferGeometry()
  skyGeo.setAttribute('position', new Float32BufferAttribute([-1, -1, 1, 3, -1, 1, -1, 3, 1], 3))
  const skyMat = new ShaderMaterial({
    vertexShader: /* glsl */ `
      uniform mat4 uInvViewProj;
      varying vec3 vDir;
      void main() {
        vec4 w = uInvViewProj * vec4(position.xy, 1.0, 1.0);
        vDir = w.xyz / w.w - cameraPosition;
        gl_Position = vec4(position.xy, 1.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uAmt;
      varying vec3 vDir;
      void main() {
        float y = normalize(vDir).y;
        vec3 haze = vec3(0.016, 0.014, 0.042);
        vec3 top = vec3(0.002, 0.002, 0.004);
        vec3 col = mix(haze, top, smoothstep(-0.02, 0.3, y));
        col += vec3(0.05, 0.04, 0.16) * exp(-pow(y / 0.012, 2.0)) * 0.35;
        gl_FragColor = vec4(col * uAmt, 1.0);
      }
    `,
    uniforms: { uInvViewProj: { value: null }, uAmt: { value: 1 } },
    depthWrite: false,
    depthTest: false,
  })
  const sky = new Mesh(skyGeo, skyMat)
  sky.frustumCulled = false
  sky.renderOrder = -10

  const here = new Vector3()
  const there = new Vector3()
  const camT = new Vector3()

  const terrain: Terrain = {
    space,
    sky,
    vehicle,
    s: 0,
    update(s, ahead, t, camera, amt, hot, marker) {
      terrain.s = s
      // carry terrain space so the drone's point (s along the road, LANE across, ALT above it) sits at the origin
      roadAt(s, LANE, here)
      const heading = roadHeading(s)
      space.rotation.set(0, heading, 0)
      space.position.set(-here.x, 0, -here.z).applyAxisAngle(new Vector3(0, 1, 0), heading)
      space.position.y = -ALT - here.y
      space.updateMatrixWorld()

      const u = groundMat.uniforms
      ;(u.uCenter.value as Vector2).set(Math.round(here.x / step) * step, Math.round(here.z / step) * step)
      ;(u.uDrone.value as Vector2).set(here.x, here.z)
      camT.copy(camera.position)
      space.worldToLocal(camT)
      ;(u.uCam.value as Vector3).copy(camT)
      u.uTime.value = t
      u.uAmt.value = amt
      u.uMarker.value = marker
      treeMat.uniforms.uCenterZ.value = here.z - 120
      ;(treeMat.uniforms.uCam.value as Vector3).copy(camT)
      treeMat.uniforms.uAmt.value = amt

      // the vehicle drives in the right-hand lane, facing along the road
      roadAt(s + ahead, ROAD.half * 0.45, there)
      vehicle.position.copy(there)
      // the model's nose is at -x: turn it to face along the road
      vehicle.rotation.set(0, Math.atan2(-1, roadDX(there.z)), 0)
      holo.uniforms.uAmt.value = edge.uniforms.uAmt.value = amt
      holo.uniforms.uTime.value = t
      holo.uniforms.uHot.value = edge.uniforms.uHot.value = hot

      camera.updateMatrixWorld()
      const inv = (skyMat.uniforms.uInvViewProj.value ??= camera.projectionMatrixInverse.clone())
      inv.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse)
      skyMat.uniforms.uAmt.value = 1
    },
  }
  return terrain
}

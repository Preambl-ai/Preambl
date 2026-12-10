import {
  Box3,
  CylinderGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
  type Texture,
} from 'three'
import { FLOOR_Y, MUG, TABLE } from './dims'
import { col } from '@/story/stage/math'
import { radial } from '@/story/stage/textures'

export interface Studio {
  group: Group
  textures: Texture[]
  /** the mug's bounds in world space, for the recognition bracket */
  mugBox: Box3
  mugTop: Vector3
}

/** A dark studio floor that fades into the backdrop, and a low table with a mug on it. */
export function buildStudio(mobile: boolean): Studio {
  const group = new Group()
  group.name = 'studio'
  const textures: Texture[] = []
  const seg = mobile ? 24 : 48

  // the floor: lit, catches the robot's shadow, and fades out at the edges
  const fade = radial('#ffffff', '#000000')
  textures.push(fade)
  const floor = new Mesh(
    new PlaneGeometry(12, 12),
    new MeshStandardMaterial({ color: col('#24232A'), roughness: 0.5, metalness: 0.15, alphaMap: fade, transparent: true, depthWrite: false }),
  )
  floor.rotation.x = -Math.PI / 2
  floor.position.set(0, FLOOR_Y, 0.2)
  floor.receiveShadow = true
  floor.renderOrder = -1
  group.add(floor)

  // the table: a round top on a single stem
  const steel = new MeshStandardMaterial({ color: col('#2A2931'), roughness: 0.4, metalness: 0.7 })
  const topMat = new MeshStandardMaterial({ color: col('#3A3844'), roughness: 0.32, metalness: 0.35 })
  const add = (m: Mesh, x: number, y: number, z: number) => {
    m.position.set(x, y, z)
    m.castShadow = m.receiveShadow = true
    group.add(m)
    return m
  }
  add(new Mesh(new CylinderGeometry(TABLE.r, TABLE.r, 0.024, seg), topMat), TABLE.x, FLOOR_Y + TABLE.h - 0.012, TABLE.z)
  add(new Mesh(new CylinderGeometry(0.022, 0.026, TABLE.h - 0.03, seg / 2), steel), TABLE.x, FLOOR_Y + (TABLE.h - 0.03) / 2 + 0.012, TABLE.z)
  add(new Mesh(new CylinderGeometry(0.15, 0.16, 0.014, seg), steel), TABLE.x, FLOOR_Y + 0.007, TABLE.z)

  // the mug: a turned ceramic body and a handle
  const ceramic = new MeshPhysicalMaterial({ color: col('#F2F2F4'), roughness: 0.28, clearcoat: 0.7, clearcoatRoughness: 0.12 })
  const r = MUG.r
  const h = MUG.h
  const profile = [
    [0, 0],
    [r - 0.004, 0],
    [r, 0.004],
    [r, h],
    [r - 0.004, h],
    [r - 0.004, 0.008],
    [0, 0.008],
  ].map(([x, y]) => new Vector2(x, y))
  const mugY = FLOOR_Y + TABLE.h
  add(new Mesh(new LatheGeometry(profile, seg), ceramic), TABLE.x, mugY, TABLE.z)
  // the handle, on the side facing the robot
  const handle = add(new Mesh(new TorusGeometry(h * 0.27, 0.0065, 10, seg / 2, Math.PI), ceramic), TABLE.x + r + 0.001, mugY + h * 0.52, TABLE.z)
  handle.rotation.z = -Math.PI / 2

  const mugBox = new Box3(new Vector3(TABLE.x - r, mugY, TABLE.z - r), new Vector3(TABLE.x + r + h * 0.27 + 0.007, mugY + h, TABLE.z + r))
  const mugTop = new Vector3(TABLE.x, mugY + h, TABLE.z)
  return { group, textures, mugBox, mugTop }
}

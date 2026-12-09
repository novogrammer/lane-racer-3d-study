import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshStandardNodeMaterial,
  Vector3,
} from 'three/webgpu'
import { color, float, fwidth, mix, smoothstep, uv } from 'three/tsl'
import { LANE_ANGLES } from './Course.ts'
import type { Course } from './Course.ts'

export type CourseShape = 'half-pipe' | 'tube'

export class CourseView {
  readonly object = new Group()
  private readonly geometries: BufferGeometry[] = []
  private readonly surfaceMaterial = new MeshStandardNodeMaterial({
    color: 0x7398a5,
    roughness: 0.6,
    metalness: 0,
    side: DoubleSide,
  })
  private readonly laneMaterial = new LineBasicMaterial({ color: 0xc9e0e5 })
  private disposed = false

  constructor(course: Course, shape: CourseShape = 'half-pipe') {
    // Fit whole panels around the loop so the pattern joins continuously.
    const panelCount = Math.max(1, Math.round(course.length / 8))
    const panelSpacing = course.length / panelCount
    const seamWidth = 0.18
    const progress = uv().y
    const seamDistance = progress.mul(panelCount).add(0.5).fract().sub(0.5).abs().mul(panelSpacing)
    const pixelWidth = fwidth(progress).mul(course.length).max(0.0001)
    // Soften subpixel seams and fade their coverage at a distance to reduce flicker.
    const seam = smoothstep(float(seamWidth / 2), pixelWidth.add(seamWidth / 2), seamDistance)
      .oneMinus().mul(float(seamWidth).div(pixelWidth).min(1))
    this.surfaceMaterial.colorNode = mix(color(0x7398a5), color(0x6b8d99), seam)
    this.surfaceMaterial.roughnessNode = mix(float(0.6), float(0.9), seam)

    // Include every section boundary, so straight/arc junctions have identical rings.
    const distances: number[] = []
    for (const section of course.sections) {
      const subdivisions = Math.ceil(section.length / 1.5)
      for (let i = 0; i < subdivisions; i++) {
        distances.push(section.startDistance + section.length * i / subdivisions)
      }
    }
    distances.push(course.length)

    const tube = shape === 'tube'
    const radialSegments = tube ? 72 : 36
    const sweep = tube ? 2 * Math.PI : Math.PI
    const positions: number[] = []
    const normals: number[] = []
    const uvs: number[] = []
    const indices: number[] = []
    for (const distance of distances) {
      const frame = course.sample(distance)
      for (let j = 0; j <= radialSegments; j++) {
        const angle = tube && j === radialSegments ? -Math.PI / 2 : -Math.PI / 2 + sweep * j / radialSegments
        const point = course.pointAt(distance, angle)
        positions.push(point.x, point.y, point.z)
        normals.push(-Math.sin(angle) * frame.rightX, Math.cos(angle), -Math.sin(angle) * frame.rightZ)
        uvs.push(j / radialSegments, distance / course.length)
      }
    }
    const stride = radialSegments + 1
    for (let i = 0; i < distances.length - 1; i++) {
      for (let j = 0; j < radialSegments; j++) {
        const a = i * stride + j
        const b = a + stride
        indices.push(a, a + 1, b, a + 1, b + 1, b)
      }
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
    geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3))
    geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
    geometry.setIndex(indices)
    geometry.computeBoundingSphere()
    this.geometries.push(geometry)
    const surface = new Mesh(geometry, this.surfaceMaterial)
    surface.castShadow = true
    surface.receiveShadow = true
    this.object.add(surface)

    for (const angle of LANE_ANGLES) {
      const points = distances.map(distance => {
        const point = course.pointAt(distance, angle, 0.025)
        return new Vector3(point.x, point.y, point.z)
      })
      const laneGeometry = new BufferGeometry().setFromPoints(points)
      this.geometries.push(laneGeometry)
      this.object.add(new Line(laneGeometry, this.laneMaterial))
    }

  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.object.removeFromParent()
    for (const geometry of this.geometries) geometry.dispose()
    this.surfaceMaterial.dispose()
    this.laneMaterial.dispose()
    this.object.clear()
  }
}

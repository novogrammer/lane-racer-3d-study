import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardNodeMaterial,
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
  private disposed = false

  constructor(course: Course, shape: CourseShape = 'half-pipe') {
    const tube = shape === 'tube'
    const sweep = tube ? 2 * Math.PI : Math.PI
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
    const panelColor = mix(color(0x7398a5), color(0x6b8d99), seam)
    // Measure along the cross-section in world units, including the tube's UV seam.
    const angleFromLeftWall = uv().x.mul(sweep)
    const laneDistance = LANE_ANGLES.map(angle => {
      const delta = angleFromLeftWall.sub(angle + Math.PI / 2).abs()
      return tube ? delta.min(float(sweep).sub(delta)) : delta
    }).reduce((nearest, distance) => nearest.min(distance)).mul(course.config.pipeRadius)
    const laneWidth = 0.05
    const lanePixelWidth = fwidth(angleFromLeftWall).mul(course.config.pipeRadius).max(0.0001)
    const laneHalfPixel = lanePixelWidth.mul(0.5)
    const lane = smoothstep(float(laneWidth / 2).sub(laneHalfPixel), laneHalfPixel.add(laneWidth / 2), laneDistance)
      .oneMinus().mul(float(laneWidth).div(lanePixelWidth).min(1))
    this.surfaceMaterial.colorNode = mix(panelColor, color(0xc9e0e5), lane)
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

    const radialSegments = tube ? 72 : 36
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

  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.object.removeFromParent()
    for (const geometry of this.geometries) geometry.dispose()
    this.surfaceMaterial.dispose()
    this.object.clear()
  }
}

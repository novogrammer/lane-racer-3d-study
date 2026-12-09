import { BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, MeshStandardNodeMaterial } from 'three/webgpu'
import { color, mix, uv, vec2 } from 'three/tsl'
import type { Course } from './Course.ts'

export class StartFinishView {
  readonly object: Mesh<BufferGeometry, MeshStandardNodeMaterial>
  private disposed = false

  constructor(course: Course, startDistance: number) {
    const length = 2
    const radialSegments = 36
    const lengthSegments = 4
    const positions: number[] = []
    const normals: number[] = []
    const uvs: number[] = []
    const indices: number[] = []
    for (let i = 0; i <= lengthSegments; i++) {
      const v = i / lengthSegments
      const distance = startDistance + (v - 0.5) * length
      const frame = course.sample(distance)
      for (let j = 0; j <= radialSegments; j++) {
        const u = j / radialSegments
        const angle = -Math.PI / 2 + Math.PI * u
        // Sit inside both the road surface and its lane guides (offset 0.025).
        const point = course.pointAt(distance, angle, 0.05)
        positions.push(point.x, point.y, point.z)
        normals.push(-Math.sin(angle) * frame.rightX, Math.cos(angle), -Math.sin(angle) * frame.rightZ)
        uvs.push(u, v)
      }
    }
    const stride = radialSegments + 1
    for (let i = 0; i < lengthSegments; i++) {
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

    const material = new MeshStandardNodeMaterial({ roughness: 0.6, metalness: 0, side: DoubleSide })
    // Two rows, with roughly square cells at the current tube radius.
    const columns = Math.max(2, Math.round(Math.PI * course.config.pipeRadius / 2) * 2)
    const cells = uv().mul(vec2(columns, 2)).floor()
    const checker = cells.x.add(cells.y).mod(2)
    material.colorNode = mix(color(0x000000), color(0xffffff), checker)
    this.object = new Mesh(geometry, material)
    this.object.name = 'start-finish'
    this.object.receiveShadow = true
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.object.removeFromParent()
    this.object.geometry.dispose()
    this.object.material.dispose()
  }
}

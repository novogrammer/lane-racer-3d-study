import { SphereGeometry, Group, InstancedMesh, Matrix4, MeshStandardMaterial, PointLight } from 'three/webgpu'
import type { Course } from './Course.ts'

export interface CourseLightingSettings {
  spacing: number
  intensity: number
  distance: number
  decay: number
}

export class CourseLighting {
  readonly object = new Group()
  readonly fixtures: InstancedMesh<SphereGeometry, MeshStandardMaterial>
  readonly lights: readonly PointLight[]
  readonly spacing: number
  private readonly course: Course
  private readonly intensity: number
  private readonly geometry = new SphereGeometry(0.5, 16, 12)
  private readonly material = new MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffffff,
    emissiveIntensity: 1,
    roughness: 1,
    metalness: 0,
    toneMapped: false,
  })
  private disposed = false

  constructor(course: Course, settings: CourseLightingSettings = { spacing: 40, intensity: 100, distance: 40, decay: 2 }) {
    if (!Number.isFinite(settings.spacing) || settings.spacing <= 0) throw new Error('Light spacing must be finite and positive.')
    this.course = course
    this.intensity = settings.intensity
    // Spread the fixtures evenly around the entire loop, including its seam.
    const count = Math.max(4, Math.round(course.length / settings.spacing))
    this.spacing = course.length / count
    this.fixtures = new InstancedMesh(this.geometry, this.material, count)
    const matrix = new Matrix4()
    for (let i = 0; i < count; i++) {
      const frame = course.sample(i * this.spacing)
      matrix.setPosition(frame.x, frame.y + course.config.pipeRadius, frame.z)
      this.fixtures.setMatrixAt(i, matrix)
    }
    this.fixtures.instanceMatrix.needsUpdate = true
    this.fixtures.computeBoundingSphere()
    this.lights = Array.from({ length: 4 }, () => {
      const light = new PointLight(0xffffff, settings.intensity, settings.distance, settings.decay)
      light.castShadow = true
      light.shadow.mapSize.set(1024, 1024)
      light.shadow.camera.near = 0.1
      light.shadow.camera.far = settings.distance
      light.shadow.normalBias = 0.02
      return light
    })
    this.object.add(this.fixtures, ...this.lights)
    this.update(0)
  }

  update(distance: number): void {
    const length = this.course.length
    const remainder = distance % length
    const wrapped = remainder < 0 ? remainder + length : remainder
    // A fixture at the exact current position belongs to the rear slot.
    const rear = Math.min(this.fixtures.count - 1, Math.floor(wrapped / this.spacing))
    const progress = Math.max(0, Math.min(1, (wrapped - rear * this.spacing) / this.spacing))
    this.lights.forEach((light, index) => {
      const fixture = (rear + index) % this.fixtures.count
      const frame = this.course.sample(fixture * this.spacing)
      light.position.set(frame.x, frame.y + this.course.config.pipeRadius - 1, frame.z)
      // Only the outgoing rear and incoming far-front lights change strength.
      const weight = index === 0 ? 1 - progress : index === 3 ? progress : 1
      light.intensity = this.intensity * weight
    })
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.object.removeFromParent()
    this.fixtures.dispose()
    this.geometry.dispose()
    this.material.dispose()
    for (const light of this.lights) light.dispose()
    this.object.clear()
  }
}

import { BoxGeometry, Group, Matrix4, Mesh, MeshLambertNodeMaterial, Vector3 } from 'three/webgpu'
import { color, uniform } from 'three/tsl'
import { LANE_ANGLES } from './Course.ts'
import type { Course } from './Course.ts'
import type { ObstacleConfig } from './Obstacle.ts'

export class ObstacleView {
  readonly object = new Group()
  private readonly geometry = new BoxGeometry(1, 1, 1)
  private readonly material = new MeshLambertNodeMaterial({ color: 0xe85d65 })
  private readonly animationTime = uniform(0)
  private disposed = false
  private readonly course: Course
  private readonly size: number

  constructor(course: Course, obstacles: readonly ObstacleConfig[], size: number) {
    this.course = course
    this.size = size
    // One full cycle every 0.5 seconds; keep the Lambert shading intact.
    const strength = this.animationTime.mul(4 * Math.PI).cos().mul(-0.35).add(0.45)
    this.material.emissiveNode = color(0xe85d65).mul(strength)
    this.update(obstacles)
  }

  updateAnimation(elapsed: number): void {
    this.animationTime.value = elapsed
  }

  update(obstacles: readonly ObstacleConfig[]): void {
    const { course, size } = this
    this.object.clear()
    const forward = new Vector3()
    const up = new Vector3()
    const right = new Vector3()
    const orientation = new Matrix4()
    for (const obstacle of obstacles) {
      const angle = LANE_ANGLES[obstacle.lane]
      const frame = course.sample(obstacle.distance)
      const point = course.pointAt(obstacle.distance, angle, size / 2 + 0.03)
      const mesh = new Mesh(this.geometry, this.material)
      mesh.name = obstacle.id
      mesh.position.set(point.x, point.y, point.z)
      mesh.scale.set(size, size, obstacle.length)
      forward.set(frame.tangentX, 0, frame.tangentZ)
      up.set(-Math.sin(angle) * frame.rightX, Math.cos(angle), -Math.sin(angle) * frame.rightZ)
      right.crossVectors(up, forward)
      orientation.makeBasis(right, up, forward)
      mesh.quaternion.setFromRotationMatrix(orientation)
      this.object.add(mesh)
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.object.removeFromParent()
    this.object.clear()
    this.geometry.dispose()
    this.material.dispose()
  }
}

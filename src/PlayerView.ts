import { BoxGeometry, Mesh, MeshLambertMaterial } from 'three/webgpu'
import type { CourseFrame, CoursePoint } from './Course.ts'

export class PlayerView {
  readonly object: Mesh<BoxGeometry, MeshLambertMaterial>
  private disposed = false

  constructor(size: number) {
    this.object = new Mesh(
      new BoxGeometry(size, size, size),
      new MeshLambertMaterial({ color: 0xffb74b }),
    )
  }

  update(position: CoursePoint, frame: CourseFrame): void {
    this.object.position.set(position.x, position.y, position.z)
    // Only yaw is needed while the Cube stays in the bottom (central) lane.
    this.object.rotation.y = Math.atan2(frame.tangentX, frame.tangentZ)
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.object.removeFromParent()
    this.object.geometry.dispose()
    this.object.material.dispose()
  }
}

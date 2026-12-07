import { BoxGeometry, Matrix4, Mesh, MeshLambertMaterial, Vector3 } from 'three/webgpu'
import type { CourseFrame, CoursePoint } from './Course.ts'

export class PlayerView {
  readonly object: Mesh<BoxGeometry, MeshLambertMaterial>
  private disposed = false
  private readonly forward = new Vector3()
  private readonly up = new Vector3()
  private readonly right = new Vector3()
  private readonly orientation = new Matrix4()

  constructor(size: number) {
    this.object = new Mesh(
      new BoxGeometry(size, size, size),
      new MeshLambertMaterial({ color: 0xffb74b }),
    )
  }

  update(position: CoursePoint, frame: CourseFrame, angle: number, hitFlashing = false): void {
    this.object.material.color.setHex(hitFlashing ? 0xffffff : 0xffb74b)
    this.object.position.set(position.x, position.y, position.z)
    this.forward.set(frame.tangentX, 0, frame.tangentZ)
    this.up.set(-Math.sin(angle) * frame.rightX, Math.cos(angle), -Math.sin(angle) * frame.rightZ)
    this.right.crossVectors(this.up, this.forward)
    this.orientation.makeBasis(this.right, this.up, this.forward)
    this.object.quaternion.setFromRotationMatrix(this.orientation)
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.object.removeFromParent()
    this.object.geometry.dispose()
    this.object.material.dispose()
  }
}

import { Group, Matrix4, Mesh, MeshStandardMaterial, TorusGeometry, Vector3 } from 'three/webgpu'
import { LANE_ANGLES } from './Course.ts'
import type { Course } from './Course.ts'
import type { BoostGateConfig } from './BoostGate.ts'

export interface BoostGateViewSettings {
  innerDiameter: number
  tubeDiameter: number
  centerHeight: number
  emissiveIntensity: number
}

export class BoostGateView {
  readonly object = new Group()
  private readonly geometry: TorusGeometry
  private readonly material: MeshStandardMaterial
  private disposed = false

  constructor(course: Course, gates: readonly BoostGateConfig[], settings: BoostGateViewSettings) {
    const tubeRadius = settings.tubeDiameter / 2
    const radius = settings.innerDiameter / 2 + tubeRadius
    this.geometry = new TorusGeometry(radius, tubeRadius, 8, 96)
    this.material = new MeshStandardMaterial({
      color: 0x66ff66,
      emissive: 0x66ff66,
      emissiveIntensity: settings.emissiveIntensity,
      roughness: 0.6,
      metalness: 0,
    })
    const forward = new Vector3()
    const up = new Vector3()
    const right = new Vector3()
    const orientation = new Matrix4()
    for (const gate of gates) {
      const angle = LANE_ANGLES[gate.lane]
      const frame = course.sample(gate.distance)
      const point = course.pointAt(gate.distance, angle, settings.centerHeight)
      const mesh = new Mesh(this.geometry, this.material)
      mesh.name = gate.id
      mesh.position.set(point.x, point.y, point.z)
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

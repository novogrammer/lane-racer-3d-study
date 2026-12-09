import { Box3, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, MeshStandardNodeMaterial, Texture, Vector3 } from 'three/webgpu'
import type { BufferGeometry, Material } from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { materialEmissive, uniform } from 'three/tsl'
import { LANE_ANGLES } from './Course.ts'
import type { Course } from './Course.ts'
import type { ObstacleConfig } from './Obstacle.ts'

export class ObstacleView {
  readonly object = new Group()
  private readonly resources = new Set<BufferGeometry | Material | Texture>()
  private readonly animationTime = uniform(0)
  private model: Group | undefined
  private readonly batches: InstancedMesh[] = []
  private surfaceOffset = 0
  private obstacles: readonly ObstacleConfig[]
  private disposed = false
  private readonly course: Course
  private readonly size: number

  constructor(course: Course, obstacles: readonly ObstacleConfig[], size: number) {
    this.course = course
    this.size = size
    this.obstacles = obstacles
  }

  async load(url: string): Promise<void> {
    const { scene } = await new GLTFLoader().loadAsync(url)
    const materials = new Map<Material, Material>()
    // Modulate only the GLB's emissive parts, preserving their colors and PBR properties.
    const strength = this.animationTime.mul(4 * Math.PI).cos().mul(-2.5).add(3)
    const prepareMaterial = (source: Material): Material => {
      const existing = materials.get(source)
      if (existing) return existing
      this.resources.add(source)
      for (const value of Object.values(source)) if (value instanceof Texture) this.resources.add(value)
      let material = source
      if (source instanceof MeshStandardMaterial && source.emissive.getHex() !== 0) {
        const nodeMaterial = new MeshStandardNodeMaterial().copy(source)
        nodeMaterial.emissiveNode = materialEmissive.mul(strength)
        material = nodeMaterial
        this.resources.add(material)
      }
      materials.set(source, material)
      return material
    }
    scene.traverse(object => {
      const mesh = object as Mesh
      if (!mesh.isMesh) return
      this.resources.add(mesh.geometry)
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(prepareMaterial) : prepareMaterial(mesh.material)
    })
    if (this.disposed) {
      this.releaseResources()
      return
    }
    const bounds = new Box3().setFromObject(scene)
    const dimensions = bounds.getSize(new Vector3())
    const scale = this.size / dimensions.x
    this.model = new Group()
    this.model.name = 'obstacle-model'
    this.model.add(scene)
    this.model.scale.setScalar(scale)
    this.model.position.copy(bounds.getCenter(new Vector3())).multiplyScalar(-scale)
    this.surfaceOffset = dimensions.y * scale / 2 + 0.03
    this.update(this.obstacles)
  }

  updateAnimation(elapsed: number): void {
    this.animationTime.value = elapsed
  }

  update(obstacles: readonly ObstacleConfig[]): void {
    this.obstacles = obstacles
    if (!this.model || this.disposed) return
    this.model.updateMatrixWorld(true)
    const parts: Mesh[] = []
    this.model.traverse(object => {
      const mesh = object as Mesh
      if (mesh.isMesh) parts.push(mesh)
    })
    // Keep render objects and their compiled state when rerolling the same obstacles.
    if (this.batches.length !== parts.length || this.batches.some(batch => batch.instanceMatrix.count < obstacles.length)) {
      for (const batch of this.batches) batch.dispose()
      this.batches.length = 0
      this.object.clear()
      for (const part of parts) {
        const batch = new InstancedMesh(part.geometry, part.material, obstacles.length)
        batch.name = part.name
        batch.castShadow = true
        batch.receiveShadow = true
        this.batches.push(batch)
        this.object.add(batch)
      }
    }
    for (const batch of this.batches) batch.count = obstacles.length
    const forward = new Vector3()
    const up = new Vector3()
    const right = new Vector3()
    const orientation = new Matrix4()
    const pose = new Matrix4()
    const matrix = new Matrix4()
    for (const [index, obstacle] of obstacles.entries()) {
      const angle = LANE_ANGLES[obstacle.lane]
      const frame = this.course.sample(obstacle.distance)
      const point = this.course.pointAt(obstacle.distance, angle, this.surfaceOffset)
      forward.set(frame.tangentX, 0, frame.tangentZ)
      up.set(-Math.sin(angle) * frame.rightX, Math.cos(angle), -Math.sin(angle) * frame.rightZ)
      right.crossVectors(up, forward)
      orientation.makeBasis(right, up, forward)
      pose.copy(orientation).setPosition(point.x, point.y, point.z)
      parts.forEach((part, partIndex) => {
        matrix.multiplyMatrices(pose, part.matrixWorld)
        this.batches[partIndex].setMatrixAt(index, matrix)
      })
    }
    for (const batch of this.batches) {
      batch.instanceMatrix.needsUpdate = true
      batch.computeBoundingSphere()
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.object.removeFromParent()
    for (const batch of this.batches) batch.dispose()
    this.batches.length = 0
    this.object.clear()
    this.model = undefined
    this.releaseResources()
  }

  private releaseResources(): void {
    for (const resource of this.resources) resource.dispose()
    this.resources.clear()
  }
}

import { Box3, DoubleSide, Group, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, Texture, TextureLoader, Vector3 } from 'three/webgpu'
import type { BufferGeometry, Material, WebGPURenderer } from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { CourseFrame, CoursePoint } from './Course.ts'
import type { LaneTransition } from './LaneMovement.ts'

export class PlayerView {
  readonly object = new Group()
  private readonly steering = new Group()
  private readonly size: number
  private readonly resources = new Set<BufferGeometry | Material | Texture>()
  private readonly thrustMaterials = new Map<MeshStandardMaterial, number>()
  private readonly hitFlash: Mesh<PlaneGeometry, MeshBasicMaterial>
  private disposed = false
  private readonly forward = new Vector3()
  private readonly up = new Vector3()
  private readonly right = new Vector3()
  private readonly orientation = new Matrix4()

  constructor(size: number) {
    this.size = size
    this.steering.name = 'player-steering'
    this.object.add(this.steering)
    this.hitFlash = new Mesh(new PlaneGeometry(size * 1.5, size * 1.5), new MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0, depthTest: false, depthWrite: false, side: DoubleSide, toneMapped: false,
    }))
    this.hitFlash.name = 'damage-flash'
    this.hitFlash.renderOrder = 1
    this.hitFlash.visible = false
    this.object.add(this.hitFlash)
    this.resources.add(this.hitFlash.geometry)
    this.resources.add(this.hitFlash.material)
  }

  async loadHitFlash(url: string, renderer: Pick<WebGPURenderer, 'initTexture'>): Promise<void> {
    const texture = await new TextureLoader().loadAsync(url)
    if (this.disposed) {
      texture.dispose()
      return
    }
    texture.colorSpace = SRGBColorSpace
    this.resources.add(texture)
    this.hitFlash.material.map = texture
    this.hitFlash.material.needsUpdate = true
    // Upload while loading, even though the flash stays hidden until a collision.
    renderer.initTexture(texture)
  }

  async load(url: string): Promise<void> {
    const { scene } = await new GLTFLoader().loadAsync(url)
    scene.traverse(object => {
      const mesh = object as Mesh
      if (!mesh.isMesh) return
      mesh.castShadow = true
      mesh.receiveShadow = true
      this.resources.add(mesh.geometry)
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      for (const material of materials) {
        this.resources.add(material)
        if (material instanceof MeshStandardMaterial && material.name === '11 Cyan | thrust core'
          && !this.thrustMaterials.has(material)) {
          this.thrustMaterials.set(material, material.emissiveIntensity)
          material.emissiveIntensity *= 5
        }
        for (const value of Object.values(material)) if (value instanceof Texture) this.resources.add(value)
      }
    })
    if (this.disposed) {
      this.releaseResources()
      return
    }
    const bounds = new Box3().setFromObject(scene)
    const scale = this.size / bounds.getSize(new Vector3()).x
    const model = new Group()
    model.name = 'player-model'
    model.add(scene)
    model.scale.setScalar(scale)
    model.position.copy(bounds.getCenter(new Vector3())).multiplyScalar(-scale)
    this.steering.add(model)
  }

  update(position: CoursePoint, frame: CourseFrame, angle: number, hitFlashSecondsLeft = 0,
    transition?: LaneTransition, boostSecondsLeft = 0): void {
    // Turn the nose locally while preserving the course-aligned root pose.
    this.steering.rotation.y = transition
      ? -transition.direction * (20 * Math.PI / 180) * Math.sin(Math.PI * transition.progress) ** 2 : 0
    this.hitFlash.visible = hitFlashSecondsLeft > 0
    const thrustMultiplier = this.hitFlash.visible ? 1 : boostSecondsLeft > 0 ? 20 : 5
    for (const [material, originalIntensity] of this.thrustMaterials) {
      material.emissiveIntensity = originalIntensity * thrustMultiplier
    }
    const progress = 1 - Math.max(0, Math.min(1, hitFlashSecondsLeft / 0.5))
    this.hitFlash.material.opacity = Math.min(1, (1 - progress) * 2)
    this.hitFlash.scale.setScalar(0.75 + 2.25 * progress)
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
    this.releaseResources()
    this.object.clear()
  }

  private releaseResources(): void {
    for (const resource of this.resources) resource.dispose()
    this.resources.clear()
    this.thrustMaterials.clear()
  }
}

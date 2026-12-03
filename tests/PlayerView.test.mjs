import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Group, Vector3 } from 'three/webgpu'
import { PlayerView } from '../src/PlayerView.ts'

test('player view releases its geometry and material once, and detaches from the scene', () => {
  const parent = new Group()
  const view = new PlayerView(1.2)
  parent.add(view.object)
  const resources = [view.object.geometry, view.object.material]
  const disposeCounts = new Map()
  for (const resource of resources) {
    disposeCounts.set(resource, 0)
    resource.addEventListener('dispose', () => disposeCounts.set(resource, disposeCounts.get(resource) + 1))
  }
  view.dispose()
  view.dispose()
  assert.equal(parent.children.length, 0)
  for (const count of disposeCounts.values()) assert.equal(count, 1)
})

test('player forward follows the tangent and its top follows the inward surface normal', () => {
  const view = new PlayerView(1.2)
  const t = 1 / Math.sqrt(2)
  const frame = { x: 0, y: 7, z: 0, tangentX: t, tangentZ: t, rightX: -t, rightZ: t }
  for (const angle of [-Math.PI / 2, -Math.PI / 6, 0, Math.PI / 4, Math.PI / 2]) {
    view.update({ x: 1, y: 2, z: 3 }, frame, angle)
    const forward = new Vector3(0, 0, 1).applyQuaternion(view.object.quaternion)
    const up = new Vector3(0, 1, 0).applyQuaternion(view.object.quaternion)
    assert.ok(forward.distanceTo(new Vector3(t, 0, t)) < 1e-9)
    assert.ok(up.distanceTo(new Vector3(Math.sin(angle) * t, Math.cos(angle), -Math.sin(angle) * t)) < 1e-9)
    assert.deepEqual(view.object.position.toArray(), [1, 2, 3])
  }
  view.dispose()
})

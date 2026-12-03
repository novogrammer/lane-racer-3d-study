import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Group } from 'three/webgpu'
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

export function createLightingSettings() {
  return {
    spacing: 40, color: 0xffffff, intensity: 30, distance: 40, decay: 2,
    angle: Math.PI / 3, penumbra: 0.3,
    hemisphere: { skyColor: 0xffffff, groundColor: 0x4b6570, intensity: 1.5 },
    shadow: { mapSize: 1024, near: 0.1, normalBias: 0.02 },
    fixture: { color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 1, lightOffset: 1 },
  }
}

/**
 * GPU 리소스 정리 도우미.
 * three 의 geometry / material / texture 는 dispose() 를 직접 불러야 GPU 메모리가 반환된다.
 */
const TEX_KEYS = [
  'map', 'alphaMap', 'aoMap', 'bumpMap', 'displacementMap', 'emissiveMap', 'envMap', 'lightMap',
  'metalnessMap', 'normalMap', 'roughnessMap', 'specularMap', 'clearcoatMap', 'clearcoatNormalMap',
  'clearcoatRoughnessMap', 'sheenColorMap', 'sheenRoughnessMap', 'transmissionMap', 'thicknessMap',
]

export function disposeMaterial(mat, skipTextures = new Set()) {
  if (!mat) return
  for (const k of TEX_KEYS) {
    const t = mat[k]
    if (t && t.isTexture && !skipTextures.has(t)) t.dispose()
  }
  mat.dispose()
}

/** Object3D 트리의 geometry/material/texture 를 모두 dispose (공유 리소스 포함 — 호출 측이 소유권 보장). */
export function disposeTree(root, skipTextures) {
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose()
    if (o.material) {
      if (Array.isArray(o.material)) o.material.forEach((m) => disposeMaterial(m, skipTextures))
      else disposeMaterial(o.material, skipTextures)
    }
    if (o.shadow && o.shadow.map) o.shadow.map.dispose()
  })
}

/** 직접 만든 리소스를 등록해 두었다가 한 번에 정리 */
export class ResourceBag {
  constructor() { this.items = new Set() }
  add(res) { if (res) this.items.add(res); return res }
  delete(res) { this.items.delete(res) }
  disposeAll() {
    for (const r of this.items) { try { r.dispose && r.dispose() } catch { /* ignore */ } }
    this.items.clear()
  }
  get size() { return this.items.size }
}

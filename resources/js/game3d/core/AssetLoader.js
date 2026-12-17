/**
 * AssetLoader — GLB/텍스처/오디오 로더 (캐시 + 타임아웃 + 폴백 + 정리)
 *
 * 현재 저장소에는 3D/오디오 자산 파일이 없다. 이 로더는 "나중에 자산이 생겼을 때" 같은 호출 코드가 그대로 동작하고,
 * 파일이 없거나 실패하면 호출 측이 넘긴 절차적 폴백(fallback)으로 자동 대체되도록 만든 기반이다.
 *  - GLTFLoader 는 필요할 때만 동적 import (사용하지 않는 페이지에는 번들되지 않음)
 *  - Draco/KTX2/Basis(WASM)는 사용하지 않는다: 현재 CSP 가 Report-Only 이고 강제 전환 시 wasm-unsafe-eval 이 필요
 *  - 실패는 failures 에 기록, 예외를 던지지 않고 폴백 값을 반환
 */
import { disposeTree } from './resources.js'

export class AssetLoader {
  constructor(gr, { timeoutMs = 12000, base = '' } = {}) {
    this.gr = gr
    this.THREE = gr.THREE
    this.timeoutMs = timeoutMs
    this.base = base
    this.cache = new Map()      // url → Promise<result>
    this.textures = new Set()
    this.models = new Set()
    this.failures = []
    this.audioBuffers = new Map()
  }

  _url(u) { return /^(https?:|data:|blob:|\/)/.test(u) ? u : this.base + u }

  async _fetchBuffer(url) {
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null
    const t = setTimeout(() => ctl && ctl.abort(), this.timeoutMs)
    try {
      const res = await fetch(url, ctl ? { signal: ctl.signal } : undefined)
      if (!res.ok) throw new Error('HTTP ' + res.status)
      return await res.arrayBuffer()
    } finally { clearTimeout(t) }
  }

  _fail(kind, url, e) { this.failures.push({ kind, url, error: (e && e.message) || String(e) }) }

  /** @returns {Promise<{scene:object, animations:Array, fromFallback:boolean}>} */
  async gltf(url, { fallback = null } = {}) {
    const u = this._url(url)
    const key = 'gltf:' + u
    if (this.cache.has(key)) return this.cache.get(key)
    const p = (async () => {
      try {
        const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js')
        const buf = await this._fetchBuffer(u)
        const gltf = await new Promise((resolve, reject) => new GLTFLoader().parse(buf, '', resolve, reject))
        this.models.add(gltf.scene)
        gltf.scene.traverse((o) => { if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach((m) => { for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap']) if (m[k]) this.gr.track(m[k]) }) } })
        return { scene: gltf.scene, animations: gltf.animations || [], fromFallback: false }
      } catch (e) {
        this._fail('gltf', u, e)
        return { scene: fallback ? fallback() : null, animations: [], fromFallback: true }
      }
    })()
    this.cache.set(key, p)
    return p
  }

  /** 텍스처 로드. 실패 시 fallback()(CanvasTexture 등) 결과 반환 */
  async texture(url, { srgb = true, fallback = null } = {}) {
    const u = this._url(url)
    const key = 'tex:' + u
    if (this.cache.has(key)) return this.cache.get(key)
    const p = (async () => {
      try {
        const buf = await this._fetchBuffer(u)
        const bmp = await createImageBitmap(new Blob([buf]))
        const tex = new this.THREE.Texture(bmp)
        if (srgb) tex.colorSpace = this.THREE.SRGBColorSpace
        tex.needsUpdate = true
        this.gr.track(tex); this.textures.add(tex)
        return tex
      } catch (e) {
        this._fail('texture', u, e)
        const t = fallback ? fallback() : null
        if (t) { this.gr.track(t); this.textures.add(t) }
        return t
      }
    })()
    this.cache.set(key, p)
    return p
  }

  /** 오디오 버퍼 디코드 (AudioContext 필요). 실패 시 null → AudioManager 가 합성음으로 대체 */
  async audio(ctx, url) {
    const u = this._url(url)
    if (this.audioBuffers.has(u)) return this.audioBuffers.get(u)
    try {
      const buf = await this._fetchBuffer(u)
      const ab = await ctx.decodeAudioData(buf)
      this.audioBuffers.set(u, ab)
      return ab
    } catch (e) { this._fail('audio', u, e); return null }
  }

  dispose() {
    this.models.forEach((m) => { try { disposeTree(m) } catch { /* ignore */ } })
    this.textures.forEach((t) => { this.gr.untrack(t); t.dispose() })
    this.models.clear(); this.textures.clear(); this.cache.clear(); this.audioBuffers.clear()
  }
}

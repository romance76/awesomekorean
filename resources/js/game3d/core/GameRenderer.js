/**
 * GameRenderer — Three.js 렌더러 수명주기 관리 (게임 비종속)
 *
 *  - three 는 create() 안에서 동적 import → 이 모듈을 import 하는 페이지 청크에서만 로드된다.
 *  - WebGL 초기화 실패 시 WebGLUnavailableError 를 던진다 (호출 측이 2D 폴백으로 전환).
 *  - webglcontextlost / webglcontextrestored 처리: 손실 중에는 렌더만 건너뛰고 애니메이션 시간은
 *    계속 흘려보내므로 await 중인 게임 흐름이 멈추지 않는다. 복원 시 텍스처 재업로드 후 재렌더.
 *  - on-demand 렌더링: 애니메이션 중이거나 invalidate() 된 프레임만 그린다 (배터리 절약).
 *  - dispose(): 등록된 리소스 + 씬 트리 + 렌더러 + 컨텍스트까지 정리.
 *  - prefers-reduced-motion 이면 Animator 가 instant 모드로 동작.
 */
import { Animator } from './Animator.js'
import { ResourceBag, disposeTree } from './resources.js'
import { detectTier, TIER_SETTINGS, prefersReducedMotion } from './quality.js'

export class WebGLUnavailableError extends Error {
  constructor(msg = 'WebGL unavailable') { super(msg); this.name = 'WebGLUnavailableError' }
}

export class GameRenderer {
  /**
   * @param {HTMLElement} container 캔버스를 넣을 요소 (크기는 CSS 로 결정)
   * @param {object} [opts]
   * @param {(info:{lost:boolean})=>void} [opts.onContextChange]
   * @param {(w:number,h:number)=>void} [opts.onResize]
   * @param {()=>void} [opts.onAfterRender]
   * @param {string} [opts.forceTier]
   */
  static async create(container, opts = {}) {
    if (typeof window === 'undefined') throw new WebGLUnavailableError('no window')
    let THREE
    try {
      THREE = await import('three')
    } catch (e) {
      throw new WebGLUnavailableError('three load failed: ' + (e && e.message))
    }
    const gr = new GameRenderer(THREE, container, opts)
    gr._init()
    return gr
  }

  constructor(THREE, container, opts) {
    this.THREE = THREE
    this.container = container
    this.opts = opts
    this.tier = opts.forceTier || detectTier()
    this.q = { ...TIER_SETTINGS[this.tier] }
    this.reducedMotion = prefersReducedMotion()
    this.frameHooks = new Set()
    this.animator = new Animator({ instant: this.reducedMotion, onActivity: () => this.invalidate() })
    this.bag = new ResourceBag()
    this.textures = new Set()
    this.scene = new THREE.Scene()
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100)
    this.disposed = false
    this.contextLost = false
    this.hidden = typeof document !== 'undefined' && document.hidden
    this._raf = 0
    this._last = null
    this._ema = 16
    this._slowFrames = 0
    this.degraded = false
    this.qualityLevel = 0 // 0=기본, 1=그림자 끔, 2=해상도 1x + 범프 끔
    this.frames = 0
    this.report = null
  }

  _init() {
    const THREE = this.THREE
    let renderer
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: this.q.antialias,
        alpha: true,
        powerPreference: 'high-performance',
        failIfMajorPerformanceCaveat: false,
      })
    } catch (e) {
      throw new WebGLUnavailableError(e && e.message)
    }
    const gl = renderer.getContext && renderer.getContext()
    if (!gl || (gl.isContextLost && gl.isContextLost())) {
      try { renderer.dispose() } catch { /* ignore */ }
      throw new WebGLUnavailableError('context lost at init')
    }
    this.renderer = renderer
    this.canvas = renderer.domElement
    this.canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:manipulation;outline:none'
    this.canvas.setAttribute('role', 'img')
    this.canvas.setAttribute('aria-label', '3D 블랙잭 테이블')
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 0.96
    renderer.shadowMap.enabled = !!this.q.shadows
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    this.maxAniso = Math.min(this.q.anisotropy, renderer.capabilities.getMaxAnisotropy())
    this.container.appendChild(this.canvas)

    this._onLost = (e) => {
      e.preventDefault()
      this.contextLost = true
      this.opts.onContextChange && this.opts.onContextChange({ lost: true })
    }
    this._onRestored = () => {
      this.contextLost = false
      // 모든 텍스처는 새 컨텍스트에 다시 업로드되어야 한다
      this.textures.forEach((t) => { t.needsUpdate = true })
      this.opts.onContextChange && this.opts.onContextChange({ lost: false })
      this.invalidate()
    }
    this.canvas.addEventListener('webglcontextlost', this._onLost, false)
    this.canvas.addEventListener('webglcontextrestored', this._onRestored, false)

    this._ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => this.resize()) : null
    this._ro && this._ro.observe(this.container)
    this._onWinResize = () => this.resize()
    window.addEventListener('resize', this._onWinResize)
    window.addEventListener('orientationchange', this._onWinResize)
    this._onVis = () => {
      this.hidden = document.hidden
      // 숨겨진 탭은 RAF 가 멈추므로 진행 중 연출을 즉시 끝내 await 가 멈추지 않게 한다
      this.animator.instant = this.hidden || this.reducedMotion
      if (this.hidden) this.animator.finishAll()
      else { this._last = null; this.invalidate() }
    }
    document.addEventListener('visibilitychange', this._onVis)

    if (typeof window !== 'undefined' && window.__GAME3D_DEBUG__) {
      ;(window.__game3dInstances = window.__game3dInstances || new Set()).add(this)
    }
    this.resize()
  }

  /** 텍스처 등록: 컨텍스트 복원 시 재업로드 + dispose 보장 */
  track(res) {
    if (!res) return res
    if (res.isTexture) { this.textures.add(res); res.anisotropy = this.maxAniso || 1 }
    this.bag.add(res)
    return res
  }
  untrack(res) {
    if (!res) return
    this.textures.delete(res)
    this.bag.delete(res)
  }

  resize() {
    if (this.disposed || !this.renderer) return
    const w = Math.max(1, Math.floor(this.container.clientWidth))
    const h = Math.max(1, Math.floor(this.container.clientHeight))
    const dpr = Math.min(window.devicePixelRatio || 1, this.q.dprCap)
    this.renderer.setPixelRatio(dpr)
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.size = { w, h }
    this.opts.onResize && this.opts.onResize(w, h)
    this.invalidate()
  }

  invalidate() {
    if (this.disposed || this._raf) return
    if (typeof requestAnimationFrame !== 'function') return
    this._raf = requestAnimationFrame((t) => this._tick(t))
  }

  _tick(t) {
    this._raf = 0
    if (this.disposed) return
    const dt = this._last == null ? 1 / 60 : Math.min(0.05, (t - this._last) / 1000)
    this._last = t
    const animating = this.animator.update(dt)
    for (const f of this.frameHooks) f() // 장면이 렌더 직전에 동기화할 것(예: 카드 접촉 그림자)
    if (!this.contextLost) {
      const t0 = performance.now()
      this.renderer.render(this.scene, this.camera)
      this.frames++
      this.opts.onAfterRender && this.opts.onAfterRender()
      if (animating) this._watchPerf(performance.now() - t0, dt)
    }
    if (animating || this.animator.active) this.invalidate()
    else this._last = null
  }

  /** 연속 느린 프레임이면 품질을 한 번 낮춘다 (그림자 off, DPR 1) */
  _watchPerf(_cpuMs, dt) {
    const ms = dt * 1000
    this._ema = this._ema * 0.9 + ms * 0.1
    if (this.qualityLevel < 2 && this._ema > 34) this._slowFrames++
    else this._slowFrames = 0
    if (this._slowFrames > 20) this.degrade()
  }

  /** 단계적 품질 하향: 1) 그림자 끔 → 2) 해상도 1x + 범프 끔. 한 번 호출 시 한 단계. */
  degrade() {
    if (this.qualityLevel >= 2) return
    this.qualityLevel++
    this.degraded = true
    this._slowFrames = 0
    this._ema = 16
    if (this.qualityLevel === 1) {
      this.q.shadows = false
      this.renderer.shadowMap.enabled = false
    } else {
      this.q.dprCap = 1
      this.q.bump = false
    }
    this.scene.traverse((o) => {
      if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach((m) => { if (this.qualityLevel === 2 && 'bumpMap' in m) m.bumpMap = null; m.needsUpdate = true }) }
    })
    this.resize()
    this.opts.onDegrade && this.opts.onDegrade(this.qualityLevel)
  }

  /** 디버그/테스트용 GPU 리소스 통계 */
  stats() {
    if (!this.renderer) return null
    const i = this.renderer.info
    return { geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs ? i.programs.length : 0, calls: i.render.calls, triangles: i.render.triangles, frames: this.frames }
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    if (this._raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this._raf)
    this._raf = 0
    this.animator.cancelAll()
    try { this._ro && this._ro.disconnect() } catch { /* ignore */ }
    window.removeEventListener('resize', this._onWinResize)
    window.removeEventListener('orientationchange', this._onWinResize)
    document.removeEventListener('visibilitychange', this._onVis)
    if (this.canvas) {
      this.canvas.removeEventListener('webglcontextlost', this._onLost, false)
      this.canvas.removeEventListener('webglcontextrestored', this._onRestored, false)
    }
    try { disposeTree(this.scene, this.textures) } catch { /* ignore */ }
    this.scene.environment && this.scene.environment.dispose && this.scene.environment.dispose()
    this.scene.clear()
    this.bag.disposeAll()
    this.textures.clear()
    if (this.renderer) {
      this.report = this.stats() // dispose 직후 GPU 리소스 잔량 (0 이어야 정상)
      if (window.__GAME3D_DEBUG__) (window.__game3dReports = window.__game3dReports || []).push(this.report)
      this.renderer.dispose()
      try { this.renderer.forceContextLoss() } catch { /* ignore */ }
      if (this.canvas && this.canvas.parentNode) this.canvas.parentNode.removeChild(this.canvas)
    }
    if (window.__game3dInstances) window.__game3dInstances.delete(this)
    this.renderer = null
  }
}

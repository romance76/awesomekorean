/**
 * CameraRig — 관심영역(ROI) 기반 카메라 매니저
 *
 *  - ROI(좌석 카드/베팅/스택/정보 앵커 + 팟 등 "가려지면 안 되는 점")의 모든 점이 화면 여백(margin) 안에 들어오는
 *    가장 가까운 거리를 이분탐색으로 찾아 카메라를 배치한다 (화면 비율이 바뀌어도 동일 보장).
 *  - 사용자 조작: 줌(zoomInMin~zoomOutMax)만 제스처로 연결(한 손가락 드래그 회전은 기본 꺼짐). orbit() API 는 제한값(±yaw/±pitch) 안에서만 동작.
 *    어떤 조작 후에도 ROI 가 화면 밖으로 나가면 거리를 자동으로 늘려 "좌석/핵심 정보를 가리지 않는다"를 유지한다.
 *  - 프리셋: overview(전체), focus(subset ROI) — focus 는 일부 좌석/팟에 가까이 가는 명시적 모드.
 *  - 규칙/네트워크/씬 객체를 모른다. three 의 PerspectiveCamera 하나만 다룬다.
 */
import { isPortraitAspect } from './viewport.js'

export class CameraRig {
  /**
   * @param {object} THREE three 네임스페이스(동적 import 결과)
   * @param {import('three').PerspectiveCamera} camera
   * @param {object} [o]
   */
  constructor(THREE, camera, o = {}) {
    this.THREE = THREE
    this.camera = camera
    this.margin = o.margin ?? 0.93           // NDC 여백 (1.0 = 화면 끝)
    // 시점: 수직(90°)에서 약 13° 기울인 거의 탑다운(고각 77°). 긴 초점거리(좁은 FOV)로 원근 왜곡을 줄인다.
    this.fovDeg = o.fovDeg ?? 24
    this.landscapePitchDeg = o.landscapePitchDeg ?? 77
    this.portraitPitchDeg = o.portraitPitchDeg ?? 80
    // 사용자 조작은 작게: 좌우 ±yaw, 상하 ±pitch, 줌인 최대 1/zoomInMin 배, 줌아웃 최대 zoomOutMax 배
    this.limits = { yawDeg: o.yawDeg ?? 10, pitchDeg: o.pitchDeg ?? 5, zoomOutMax: o.zoomOutMax ?? 1.25, zoomInMin: o.zoomInMin ?? 0.6 }
    camera.fov = this.fovDeg
    camera.near = 1
    camera.far = 400
    camera.updateProjectionMatrix()
    this.insetBottomPx = o.insetBottomPx ?? 0
    this.roi = []                            // [{x,y,z}]
    this.aspect = 1
    this.user = { yaw: 0, pitch: 0, zoom: 1 } // 라디안/배율
    this.mode = { name: 'overview', points: null }
    this._base = null
    this._dom = null
    this._handlers = null
  }

  /** ROI 점 목록 지정. 점마다 padPx/padPy(화면 픽셀 여백)를 줄 수 있다 — HUD 라벨처럼 "화면 크기와 무관하게 픽셀 폭이 고정"인 요소용 */
  setRoi(points) { this.roi = points.map((p) => this._vec(p)); this._base = null }
  _vec(p) { const v = new this.THREE.Vector3(p.x, p.y ?? 0, p.z); v.padPx = p.padPx || 0; v.padPy = p.padPy || 0; return v }

  isPortrait(aspect = this.aspect) { return isPortraitAspect(aspect) }

  /* ───────── 핵심 계산 ───────── */
  _place(d, target, yaw, pitch) {
    const c = this.camera
    const cp = Math.cos(pitch), sp = Math.sin(pitch)
    c.position.set(target.x + d * cp * Math.sin(yaw), target.y + d * sp, target.z + d * cp * Math.cos(yaw))
    c.lookAt(target.x, target.y, target.z)
    c.updateProjectionMatrix()
    c.updateMatrixWorld(true)
  }

  /** NDC 경계: 점들을 투영해 최소/최대를 반환 */
  bounds(points = this.roi) {
    let minX = 9, maxX = -9, minY = 9, maxY = -9
    const v = new this.THREE.Vector3()
    const kx = 2 / (this._w || 800), ky = 2 / (this._h || 600)
    for (const p of points) {
      v.copy(p).project(this.camera)
      const px = (p.padPx || 0) * kx, py = (p.padPy || 0) * ky
      minX = Math.min(minX, v.x - px); maxX = Math.max(maxX, v.x + px); minY = Math.min(minY, v.y - py); maxY = Math.max(maxY, v.y + py)
    }
    return { minX, maxX, minY, maxY, maxAbsX: Math.max(Math.abs(minX), Math.abs(maxX)) }
  }

  _fits(points, margin = this.margin) {
    const b = this.bounds(points)
    // 화면 아래쪽 오버레이(카메라 컨트롤)가 가리는 만큼 아래 여백을 더 둔다 (insetBottomPx)
    const inset = this._h ? (2 * this.insetBottomPx) / this._h : 0
    return b.maxAbsX <= margin && b.minY >= -margin + inset && b.maxY <= margin
  }

  /** points 가 모두 들어오는 최소 거리 d (target 고정) */
  _solveDistance(points, target, yaw, pitch) {
    let lo = 6, hi = 160
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2
      this._place(mid, target, yaw, pitch)
      if (this._fits(points)) hi = mid; else lo = mid
    }
    return hi
  }

  /** ROI 를 화면 세로 중앙에 오게 target.z 를 보정하며 거리 계산 */
  _fit(points, yaw, pitch, startTarget) {
    const t = this.THREE.Vector3 ? new this.THREE.Vector3(startTarget.x, 0, startTarget.z) : { x: startTarget.x, y: 0, z: startTarget.z }
    let d = 20
    for (let iter = 0; iter < 3; iter++) {
      d = this._solveDistance(points, t, yaw, pitch)
      this._place(d, t, yaw, pitch)
      const b = this.bounds(points)
      const inset = this._h ? (2 * this.insetBottomPx) / this._h : 0
      t.z += ((b.minY + b.maxY) * 0.5 - inset * 0.5) * -1.3
      t.z = Math.max(-2.5, Math.min(2.5, t.z))
    }
    this._place(d, t, yaw, pitch)
    return { d, target: { x: t.x, y: 0, z: t.z } }
  }

  /** 화면 크기 변경/ROI 변경 시 호출. overview 기준 기본 배치를 다시 계산하고 사용자 조작을 반영한다. */
  frame(w, h) {
    this._w = w; this._h = h
    this.aspect = w / Math.max(1, h)
    this.camera.aspect = this.aspect
    const portrait = this.isPortrait()
    const pitch = ((portrait ? this.portraitPitchDeg : this.landscapePitchDeg) * Math.PI) / 180
    const pts = this.mode.points ? this.mode.points : this.roi
    if (!pts.length) return null
    // 기본(사용자 조작 0) 배치
    const base = this._fit(pts, 0, pitch, this._centerOf(pts))
    this._base = { ...base, pitch }
    this._applyUser()
    return this._base
  }

  _centerOf(pts) {
    let x = 0, z = 0
    for (const p of pts) { x += p.x; z += p.z }
    return { x: x / pts.length * 0, z: z / pts.length } // x 는 0 고정(좌우 대칭 테이블), z 는 ROI 중심
  }

  /** 기본 배치 + 사용자 조작 → 최종 배치. ROI 가 벗어나면 거리를 늘려 복구 */
  _applyUser() {
    if (!this._base) return
    const { target, pitch } = this._base
    const u = this.user
    const pts = this.mode.points ? this.mode.points : this.roi
    const yaw = u.yaw, pit = Math.max(0.35, pitch + u.pitch)
    let d = this._base.d * u.zoom
    this._place(d, target, yaw, pit)
    let guard = 0
    // 사용자가 일부러 확대(zoom<1)한 경우는 존중한다. 그 외(전체 보기/줌아웃/회전)는 ROI 가 가려지지 않도록 거리를 늘린다.
    if (u.zoom >= 1) while (!this._fits(pts) && guard++ < 60) { d *= 1.03; this._place(d, target, yaw, pit) }
    this._final = { d, target, yaw, pitch: pit }
  }

  /* ───────── 사용자 조작 (제한) ───────── */
  orbit(dyaw, dpitch) {
    const L = this.limits
    const ymax = (L.yawDeg * Math.PI) / 180, pmax = (L.pitchDeg * Math.PI) / 180
    this.user.yaw = Math.max(-ymax, Math.min(ymax, this.user.yaw + dyaw))
    this.user.pitch = Math.max(-pmax, Math.min(pmax, this.user.pitch + dpitch))
    this._applyUser()
  }
  zoomBy(factor) { // factor>1 = 멀어짐, <1 = 가까워짐 (한계 안에서만)
    this.user.zoom = Math.max(this.limits.zoomInMin, Math.min(this.limits.zoomOutMax, this.user.zoom * factor))
    // 1.0 근처에서 "전체 보기"로 스냅 (미세 오차로 확대 상태가 남지 않게)
    if (Math.abs(this.user.zoom - 1) < 0.04) this.user.zoom = 1
    this._applyUser()
  }
  /** 사용자 조작을 모두 버리고 기본 프레이밍(현재 모드: 전체 또는 포커스)으로 */
  reset() { this.resetUser() }
  get zoomed() { return this.user.zoom !== 1 || this.user.yaw !== 0 || this.user.pitch !== 0 }
  resetUser() { this.user = { yaw: 0, pitch: 0, zoom: 1 }; this._applyUser() }

  /* ───────── 프리셋 ───────── */
  /** 전체 보기 */
  overview() { this.mode = { name: 'overview', points: null }; this.user = { yaw: 0, pitch: 0, zoom: 1 }; return this.frame(this._w || 800, this._h || 600) }
  /** 일부 점(예: 한 좌석 + 팟)에 가까이 — 해당 점들이 반드시 화면에 들어오도록 보장 */
  focus(points, name = 'focus') {
    this.mode = { name, points: points.map((p) => this._vec(p)) }
    this.user = { yaw: 0, pitch: 0, zoom: 1 }
    return this.frame(this._w || 800, this._h || 600)
  }
  resize(w, h) { this._w = w; this._h = h; return this.frame(w, h) }

  /** 현재 화면에서 ROI 가 모두 여백 안에 있는가 (수용 기준 검증용) */
  coverage() { const b = this.bounds(this.mode.points || this.roi); return { ...b, ok: this._fits(this.mode.points || this.roi) } }
  /** 월드 점의 화면(px) 좌표 */
  project(p, w, h) { const v = new this.THREE.Vector3(p.x, p.y ?? 0, p.z).project(this.camera); return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h } }

  /* ───────── 포인터/휠/핀치 연결 (선택) ───────── */
  attach(dom, { onChange, orbit = false } = {}) {
    this.detach()
    const pts = new Map()
    let lastPinch = 0
    const emit = () => { onChange && onChange() }
    const down = (e) => { pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { dom.setPointerCapture(e.pointerId) } catch { /* ignore */ } }
    const move = (e) => {
      const p = pts.get(e.pointerId); if (!p) return
      const dx = e.clientX - p.x, dy = e.clientY - p.y
      p.x = e.clientX; p.y = e.clientY
      if (pts.size === 1) { if (orbit) { this.orbit(-dx * 0.004, dy * 0.003); emit() } }
      else if (pts.size === 2) {
        const [a, b] = [...pts.values()]
        const dist = Math.hypot(a.x - b.x, a.y - b.y)
        if (lastPinch) { this.zoomBy(lastPinch / dist); emit() }
        lastPinch = dist
      }
    }
    const up = (e) => { pts.delete(e.pointerId); lastPinch = 0 }
    const wheel = (e) => { e.preventDefault(); this.zoomBy(e.deltaY > 0 ? 1.06 : 0.94); emit() }
    const dbl = () => { this.resetUser(); emit() }
    dom.addEventListener('pointerdown', down); dom.addEventListener('pointermove', move)
    dom.addEventListener('pointerup', up); dom.addEventListener('pointercancel', up)
    dom.addEventListener('wheel', wheel, { passive: false }); dom.addEventListener('dblclick', dbl)
    this._dom = dom
    this._handlers = { down, move, up, wheel, dbl }
  }
  detach() {
    if (!this._dom || !this._handlers) return
    const d = this._dom, h = this._handlers
    d.removeEventListener('pointerdown', h.down); d.removeEventListener('pointermove', h.move)
    d.removeEventListener('pointerup', h.up); d.removeEventListener('pointercancel', h.up)
    d.removeEventListener('wheel', h.wheel); d.removeEventListener('dblclick', h.dbl)
    this._dom = null; this._handlers = null
  }
  dispose() { this.detach() }
}

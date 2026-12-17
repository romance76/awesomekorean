/**
 * 경량 애니메이션 시스템 (외부 라이브러리 없음).
 *
 * 규칙: 이 파일의 어떤 값도 게임 결과에 관여하지 않는다. 엔진이 확정한 이벤트를
 * 화면에서 재생하는 데에만 쓰인다.
 *   - run(duration, fn)  : fn(t) 를 0→1 로 호출 (이징 적용)
 *   - to(target, props)  : 숫자 속성 보간 (Vector3/Euler 등의 x,y,z 도 가능)
 *   - wait(sec)          : 지연
 *   - finishAll()        : 모든 진행 중 애니메이션을 최종값으로 즉시 완료
 *   - cancelAll()        : 최종값 적용 없이 정리 (Promise 는 resolve → await 가 멈추지 않음)
 *   - instant            : true 이면 모든 애니메이션이 즉시 완료 (prefers-reduced-motion)
 */
export const ease = {
  linear: (t) => t,
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outBack: (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2) },
  inOutSine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
  outBounce: (t) => {
    const n1 = 7.5625, d1 = 2.75
    if (t < 1 / d1) return n1 * t * t
    if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75
    if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375
    return n1 * (t -= 2.625 / d1) * t + 0.984375
  },
}

export class Animator {
  constructor({ instant = false, onActivity = null } = {}) {
    this.instant = instant
    this.onActivity = onActivity // 새 애니메이션이 시작될 때(렌더 루프 깨우기)
    this.list = []
  }

  get active() { return this.list.length > 0 }

  run(duration, fn, { delay = 0, ease: easing = ease.inOutCubic } = {}) {
    if (this.instant || duration <= 0) {
      try { fn(1) } catch { /* ignore */ }
      this.onActivity && this.onActivity()
      return Promise.resolve()
    }
    return new Promise((resolve) => {
      this.list.push({ t: -delay, duration, fn, easing, resolve, started: false })
      this.onActivity && this.onActivity()
    })
  }

  to(target, props, duration, opts = {}) {
    const from = {}
    const keys = Object.keys(props)
    // 시작값은 "시작 시점"에 읽어야 delay/체이닝에서 정확하다
    return this.run(duration, (k) => {
      for (const key of keys) {
        if (from[key] === undefined) from[key] = target[key]
        target[key] = from[key] + (props[key] - from[key]) * k
      }
    }, opts).then(() => {
      // 부동소수 오차 방지: 최종값 정확히 고정
      for (const key of keys) target[key] = props[key]
    })
  }

  wait(sec) {
    if (this.instant || sec <= 0) return Promise.resolve()
    return this.run(sec, () => {}, { ease: ease.linear })
  }

  /** @returns {boolean} 아직 진행 중인 애니메이션이 있는가 */
  update(dt) {
    if (!this.list.length) return false
    const items = this.list
    this.list = []
    const keep = []
    for (const a of items) {
      a.t += dt
      if (a.t < 0) { keep.push(a); continue }
      const p = Math.min(1, a.t / a.duration)
      try { a.fn(a.easing(p)) } catch { /* 연출 오류가 게임을 멈추지 않도록 */ }
      if (p >= 1) a.resolve(); else keep.push(a)
    }
    // update 도중 새로 추가된 항목(this.list)과 합친다
    this.list = keep.concat(this.list)
    return this.list.length > 0
  }

  finishAll() {
    // 최종값 적용 → resolve. 체이닝으로 새 애니메이션이 생겨도 수렴할 때까지 반복
    let guard = 0
    while (this.list.length && guard++ < 50) {
      const items = this.list
      this.list = []
      for (const a of items) {
        try { a.fn(1) } catch { /* ignore */ }
        a.resolve()
      }
    }
  }

  cancelAll() {
    const items = this.list
    this.list = []
    for (const a of items) a.resolve()
  }
}

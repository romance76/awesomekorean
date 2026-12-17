/**
 * ChipStackSet — InstancedMesh 기반 칩 스택 렌더러 (게임 비종속)
 *
 * 좌석 8개 × (베팅 + 보관 스택 + 팟) 에서 칩 메시 수백 개가 되는 것을 면값(6종)별 InstancedMesh 6개로 줄인다.
 * (멀티 머티리얼 칩 메시 1개 = 드로우콜 3개 → 인스턴싱 시 면값당 3개로 고정)
 *
 * 사용법:
 *   const set = new ChipStackSet(gr, chipKit)
 *   set.setAmount('seat3.bet', { x, z }, 1500)         // 금액 → 그리디 분해
 *   set.setCounts('pot', { x, z }, [{value:500,count:4}])
 *   set.commit()                                         // 변경 반영(매 프레임 불필요, 변경 시만)
 *
 * 연출(이동/날아가기)은 호출 측이 position 을 tween 하고 move(id,pos)+commit() 한다.
 */
import { CHIP, decompose } from './chips.js'
import { CHIP_VALUES } from './canvasArt.js'

const SLOT = [[0, 0], [-0.52, 0.12], [0.52, 0.12], [0, -0.5], [-0.3, 0.55], [0.3, 0.55]]

export class ChipStackSet {
  constructor(gr, chipKit, { capacity = 600 } = {}) {
    this.gr = gr
    this.THREE = gr.THREE
    this.kit = chipKit
    this.entries = new Map() // id → { pos:{x,y,z}, stacks:[{value,count,dx,dz}], scale }
    this.capacity = capacity
    this.meshes = new Map()
    const shadows = !!gr.q.shadows
    for (const v of CHIP_VALUES) {
      const m = new this.THREE.InstancedMesh(chipKit.geometry, chipKit.materialsFor(v), capacity)
      m.count = 0
      m.frustumCulled = false
      m.castShadow = shadows
      m.receiveShadow = shadows
      m.instanceMatrix.setUsage(this.THREE.DynamicDrawUsage)
      gr.scene.add(m)
      this.meshes.set(v, m)
    }
    this._m = new this.THREE.Matrix4()
    this._q = new this.THREE.Quaternion()
    this._e = new this.THREE.Euler()
    this._p = new this.THREE.Vector3()
    this._s = new this.THREE.Vector3(1, 1, 1)
    this.overflow = 0
  }

  /** 금액을 면값별로 분해해 스택으로 표시 */
  setAmount(id, pos, amount, { cap = 10 } = {}) {
    const stacks = decompose(amount, cap).map((s, i) => {
      const o = SLOT[i] || [0, 0]
      return { value: s.value, count: s.count, dx: o[0], dz: o[1] }
    })
    this.entries.set(id, { pos: { x: pos.x, y: pos.y || 0, z: pos.z }, stacks, scale: 1 })
  }

  /** 면값별 개수를 직접 지정 */
  setCounts(id, pos, counts) {
    const stacks = counts.map((c, i) => { const o = SLOT[i] || [0, 0]; return { value: c.value, count: c.count, dx: o[0], dz: o[1] } })
    this.entries.set(id, { pos: { x: pos.x, y: pos.y || 0, z: pos.z }, stacks, scale: 1 })
  }

  move(id, pos, scale) {
    const e = this.entries.get(id); if (!e) return
    e.pos.x = pos.x; e.pos.z = pos.z; if (pos.y !== undefined) e.pos.y = pos.y
    if (scale !== undefined) e.scale = scale
  }
  remove(id) { this.entries.delete(id) }
  clear() { this.entries.clear() }
  has(id) { return this.entries.has(id) }
  get(id) { return this.entries.get(id) }

  /** 인스턴스 행렬을 다시 쓴다 (변경이 있을 때만 호출) */
  commit() {
    const used = new Map(CHIP_VALUES.map((v) => [v, 0]))
    this.overflow = 0
    for (const e of this.entries.values()) {
      for (const st of e.stacks) {
        const mesh = this.meshes.get(st.value); if (!mesh) continue
        for (let i = 0; i < st.count; i++) {
          const idx = used.get(st.value)
          if (idx >= this.capacity) { this.overflow++; continue }
          this._p.set(e.pos.x + st.dx * e.scale, e.pos.y + (CHIP.h / 2 + i * (CHIP.h + 0.004)) * e.scale, e.pos.z + st.dz * e.scale)
          this._e.set(0, ((i * 37 + idx * 13) % 11) * 0.3, 0)
          this._q.setFromEuler(this._e)
          this._s.set(e.scale, e.scale, e.scale)
          this._m.compose(this._p, this._q, this._s)
          mesh.setMatrixAt(idx, this._m)
          used.set(st.value, idx + 1)
        }
      }
    }
    for (const [v, mesh] of this.meshes) { mesh.count = used.get(v); mesh.instanceMatrix.needsUpdate = true }
    this.gr.invalidate()
  }

  stats() {
    let chips = 0
    for (const m of this.meshes.values()) chips += m.count
    return { chips, drawCallsEstimate: [...this.meshes.values()].filter((m) => m.count > 0).length * 3, overflow: this.overflow }
  }

  dispose() {
    for (const m of this.meshes.values()) { this.gr.scene.remove(m); m.dispose && m.dispose() }
    this.meshes.clear(); this.entries.clear()
  }
}

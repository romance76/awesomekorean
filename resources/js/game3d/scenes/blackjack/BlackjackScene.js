/**
 * BlackjackScene — 블랙잭 3D 장면 (렌더링/연출 전용)
 *
 * 이 클래스는 "규칙을 모른다". 엔진(BlackjackEngine)이 확정해 넘기는 이벤트(deal/reveal/double/settle)를
 * 화면에서 재생(play)할 뿐이며, 연출 시간·성공 여부가 게임 결과에 영향을 주지 않는다.
 *
 * 좌표계: 테이블 윗면 y=0, 플레이어 카메라는 +z 쪽, 딜러는 -z 쪽, +x 는 오른쪽.
 */
import { createCardKit, CARD } from '../../primitives/cards.js'
import { createChipKit, decompose, CHIP } from '../../primitives/chips.js'
import { isPortraitAspect } from '../../core/viewport.js'
import * as art from '../../primitives/canvasArt.js'
import { ease } from '../../core/Animator.js'
import { disposeTree } from '../../core/resources.js'
import { attachZoomGestures } from '../../core/zoomGestures.js'
import { FELT, buildEnvironment, buildLights, buildTable, fitCamera } from '../common/tableKit.js'

// 카드 한 장 = 1.4 x 1.96 (이전 대비 +40%). 위→아래: 딜러 칩 트레이 / 딜러 카드 / 내 카드 / 베팅 서클 / 내 칩 보관 줄.
// 카드 영역과 베팅 서클·칩이 겹치지 않도록 z 를 재배치했다(딜러 -3.08..-1.12, 내 카드 -0.73..1.23, 베팅 서클 2.05..3.85).
const L = {
  dealerZ: -2.1,
  playerZ: 0.25,
  bet: { x: 0, z: 2.95 },
  rackZ: -3.78,
  bankZ: 3.5,
}
const HAND_SPACING_MAX = 1.2
/** 면값별 은행(내 칩 보관) 슬롯 x 좌표 — 베팅 서클을 비워 두고 좌우 3개씩 */
const BANK_X = { 100: -3.9, 500: -3.1, 1000: -2.3, 5000: 2.3, 25000: 3.1, 100000: 3.9 }
const BET_OFFSETS = [[0, 0], [-0.52, 0.12], [0.52, 0.12], [0, -0.5], [-0.3, 0.55], [0.3, 0.55]]
const PAY_OFFSET = { x: 1.9, z: -0.2 }

export class BlackjackScene {
  /**
   * @param {import('../../core/GameRenderer.js').GameRenderer} gr
   * @param {{sound?:object, onAnchors?:(a:object)=>void}} [o]
   */
  constructor(gr, { sound = null, onAnchors = null } = {}) {
    this.gr = gr
    this.THREE = gr.THREE
    this.sound = sound
    this.onAnchors = onAnchors
    this.anim = gr.animator
    this.dead = false
    this.hands = { player: [], dealer: [] }
    this.betAmount = 0
    this.bankAmount = 0
    this._anchorKey = ''
    this.hw = 7 // 화면에 보이는 테이블 평면의 반폭
    this.holder = {} // 환경맵 렌더 타깃 보관(tableKit.buildEnvironment)
    this.shoe = { x: 5.0, z: -3.3 }
  }

  /* ───────────────────────── 구성 ───────────────────────── */
  async build() {
    const { THREE, gr } = this
    const scene = gr.scene
    this.cards = createCardKit(gr)
    this.chips = createChipKit(gr)

    await this._buildEnvironment()

    this._buildLights()
    this._buildTable()
    this._buildProps()
    this._buildFx()
    this.group = new THREE.Group() // 카드/칩 루트
    scene.add(this.group)
    this.betGroup = new THREE.Group(); this.betGroup.position.set(L.bet.x, 0, L.bet.z); scene.add(this.betGroup)
    this.payGroup = new THREE.Group(); scene.add(this.payGroup)
    this.bankGroup = new THREE.Group(); scene.add(this.bankGroup)
    this.frame(gr.size ? gr.size.w : 800, gr.size ? gr.size.h : 600)
    this._detachGestures = attachZoomGestures(gr.canvas, { zoomBy: (f) => this.zoomBy(f), reset: () => this.resetCamera() })
    gr.invalidate()
  }

  /** 환경광/조명/테이블 본체는 공용 tableKit 사용 (홀덤·향후 멀티 테이블과 중복 제거) */
  async _buildEnvironment() { await buildEnvironment(this.gr, this.holder) }

  /** WebGL 컨텍스트 복원 후: 렌더 타깃(PMREM 환경맵) 내용은 사라지므로 다시 만든다 */
  async onContextRestored() {
    await this._buildEnvironment()
    this.gr.invalidate()
  }

  _buildLights() { this.key = buildLights(this.gr) }

  _buildTable() {
    const feltCanvas = art.makeFeltTexture(2048, 1100, FELT.w, FELT.d, { x: L.bet.x, z: L.bet.z, r: 0.95 }, FELT.zMin)
    this.goldMat = buildTable(this.gr, feltCanvas)
  }

  _buildProps() {
    const { THREE, gr } = this
    const scene = gr.scene
    const shadows = !!gr.q.shadows
    const dark = gr.track(new THREE.MeshStandardMaterial({ color: 0x120c0a, roughness: 0.5, metalness: 0.2 }))

    // 딜러 칩 트레이 (지급 칩의 출발점)
    const tray = new THREE.Mesh(gr.track(new THREE.BoxGeometry(6.6, 0.16, 1.2)), dark)
    tray.position.set(0, 0.08, L.rackZ); tray.receiveShadow = shadows; scene.add(tray)
    const lip = new THREE.Mesh(gr.track(new THREE.BoxGeometry(6.7, 0.05, 0.06)), this.goldMat)
    lip.position.set(0, 0.17, L.rackZ + 0.6); scene.add(lip)
    const values = [100, 500, 1000, 5000, 25000, 100000]
    values.forEach((v, i) => {
      const st = this.chips.makeStack(v, 6 + ((i * 3) % 5))
      st.position.set(-2.5 + i, 0.16, L.rackZ)
      scene.add(st)
    })

    // 카드 슈(오른쪽)와 폐기 트레이(왼쪽)
    const shoe = new THREE.Group()
    const body = new THREE.Mesh(gr.track(new THREE.BoxGeometry(1.5, 0.7, 2.0)), dark)
    body.castShadow = shadows; shoe.add(body)
    const top = new THREE.Mesh(gr.track(new THREE.BoxGeometry(1.2, 0.05, 1.6)), this.goldMat); top.position.y = 0.38; shoe.add(top)
    const deckMat = gr.track(new THREE.MeshStandardMaterial({ color: 0xf4eedc, roughness: 0.7 }))
    const deck = new THREE.Mesh(gr.track(new THREE.BoxGeometry(1.0, 0.34, 1.4)), deckMat); deck.position.set(0, 0.22, 0); shoe.add(deck)
    shoe.position.set(this.shoe.x, 0.35, this.shoe.z)
    shoe.rotation.y = -0.15
    scene.add(shoe)
    this.shoeMesh = shoe

    const discard = new THREE.Mesh(gr.track(new THREE.BoxGeometry(1.5, 0.2, 2.0)), dark)
    discard.position.set(-this.shoe.x, 0.1, this.shoe.z); discard.receiveShadow = shadows
    scene.add(discard)
    this.discardMesh = discard
  }

  _buildFx() {
    const { THREE, gr } = this
    const ringGeo = gr.track(new THREE.RingGeometry(0.98, 1.08, 56))
    ringGeo.rotateX(-Math.PI / 2)
    this.ringMat = gr.track(new THREE.MeshBasicMaterial({ color: 0xffd36a, transparent: true, opacity: 0, depthWrite: false }))
    this.ring = new THREE.Mesh(ringGeo, this.ringMat)
    this.ring.position.set(L.bet.x, 0.03, L.bet.z)
    gr.scene.add(this.ring)
    this.sparkTex = gr.track(new THREE.CanvasTexture(art.makeSparkTexture(64)))
    this.sparkTex.colorSpace = THREE.SRGBColorSpace
  }

  /* ───────────────────────── 카메라/레이아웃 ───────────────────────── */
  /** 카메라 맞춤은 공용 tableKit.fitCamera (ROI 모서리 투영 이분탐색). 사용자 조작(줌/리셋/내 카드 보기)만 반영, 자동 이동 없음 */
  frame(w, h) {
    const c = this.camOpts || (this.camOpts = { zoom: 1, view: 'table' })
    const portrait = isPortraitAspect(w / Math.max(1, h))
    const hx = portrait ? 4.0 : 5.2
    const focus = c.view === 'hand' ? [{ x: -hx, z: L.playerZ - 1.4 }, { x: hx, z: L.playerZ - 1.4 }, { x: -hx, z: L.bankZ + 0.7 }, { x: hx, z: L.bankZ + 0.7 }, { x: hx, y: 0.9, z: L.bankZ + 0.7 }] : null
    const { hw, handW } = fitCamera(this.gr, w, h, { zoom: c.zoom, focus, insetBottomPx: h < 360 ? 46 : 56 })
    this.hw = hw
    this.handW = handW
    this._anchorKey = ''
    this.gr.invalidate()
  }
  zoomBy(f) { const c = this.camOpts || (this.camOpts = { zoom: 1, view: 'table' }); c.zoom = Math.max(0.6, Math.min(1.25, c.zoom * f)); if (Math.abs(c.zoom - 1) < 0.04) c.zoom = 1; this.frame(this.gr.size.w, this.gr.size.h) }
  resetCamera() { this.camOpts = { zoom: 1, view: 'table' }; this.frame(this.gr.size.w, this.gr.size.h) }
  setView(view) { this.camOpts = { zoom: 1, view: view === 'hand' ? 'hand' : 'table' }; this.frame(this.gr.size.w, this.gr.size.h) }
  cameraState() { const c = this.camOpts || { zoom: 1, view: 'table' }; return { view: c.view, zoom: c.zoom, zoomed: c.zoom !== 1 || c.view !== 'table' } }

  /** GameRenderer.opts.onResize 에서 호출 */
  onResize(w, h) { if (this.cards) this.frame(w, h) }

  /* ───────────────────────── 카드 ───────────────────────── */
  _handLayout(who) {
    const n = this.hands[who].length
    const z = who === 'dealer' ? L.dealerZ : L.playerZ
    const spacing = n <= 1 ? 0 : Math.min(HAND_SPACING_MAX, (this.handW - CARD.w) / (n - 1))
    return Array.from({ length: n }, (_, i) => ({
      x: (i - (n - 1) / 2) * spacing,
      y: 0.012 + CARD.d / 2 + i * (CARD.d + 0.006),
      z,
    }))
  }

  _relayout(who, exceptIndex = -1, dur = 0.28) {
    const lay = this._handLayout(who)
    this.hands[who].forEach((c, i) => {
      if (!c) return
      c.rest = lay[i]
      // 날아오는 중인 카드는 비행 애니메이션이 entry.rest 를 매 프레임 읽어 목적지를 따라간다
      if (i === exceptIndex || c.flying) return
      this.anim.to(c.mesh.position, { x: lay[i].x, y: lay[i].y, z: lay[i].z }, dur, { ease: ease.outCubic })
    })
    return lay
  }

  async dealCard({ who, card, index, faceUp }, delay = 0) {
    const { THREE } = this
    const mesh = this.cards.makeCard(card)
    const start = new THREE.Vector3(this.shoe.x - 0.2, 0.9, this.shoe.z + 0.1)
    mesh.position.copy(start)
    mesh.rotation.set(0, -0.15, Math.PI)
    this.group.add(mesh)
    const entry = { mesh, card, rest: null, faceUp, flying: true }
    this.hands[who][index] = entry
    const lay = this._relayout(who, index)
    entry.rest = lay[index]
    const jitter = ((index * 53 + (who === 'dealer' ? 17 : 5)) % 7 - 3) * 0.012
    await this.anim.wait(delay)
    if (this.dead) return
    this.sound && this.sound.deal()
    await this.anim.run(0.42, (k) => {
      const to = entry.rest
      mesh.position.x = start.x + (to.x - start.x) * k
      mesh.position.z = start.z + (to.z - start.z) * k
      mesh.position.y = start.y + (to.y - start.y) * k + Math.sin(Math.PI * k) * 0.9
      mesh.rotation.y = -0.15 * (1 - k) + jitter * k
    }, { ease: ease.outCubic })
    entry.flying = false
    if (this.dead) return
    if (faceUp) await this.flip(entry)
    this.gr.invalidate()
  }

  async flip(entry) {
    const { mesh, rest } = entry
    this.sound && this.sound.flip()
    const y0 = rest.y
    await this.anim.run(0.34, (k) => {
      mesh.rotation.z = Math.PI * (1 - k)
      mesh.position.y = y0 + Math.sin(Math.PI * k) * 0.75
    }, { ease: ease.inOutCubic })
    mesh.rotation.z = 0
    mesh.position.y = y0
    entry.faceUp = true
  }

  /** 모든 카드를 폐기 트레이로 치운다 */
  async clearCards(animated = true) {
    const all = [...this.hands.player, ...this.hands.dealer].filter(Boolean)
    this.hands = { player: [], dealer: [] }
    if (!all.length) return
    const tx = -this.shoe.x, tz = this.shoe.z
    if (animated) {
      await Promise.all(all.map((c, i) => this.anim.run(0.38, (k) => {
        c.mesh.position.x += (tx - c.mesh.position.x) * k * 0.35
        c.mesh.position.z += (tz - c.mesh.position.z) * k * 0.35
        c.mesh.position.y = Math.max(0.2, c.mesh.position.y) + Math.sin(Math.PI * k) * 0.02
        c.mesh.scale.setScalar(1 - 0.4 * k)
      }, { delay: i * 0.04, ease: ease.inOutCubic })))
    }
    all.forEach((c) => this.cards.disposeCard(c.mesh))
    this._anchorKey = ''
    this.gr.invalidate()
  }

  /* ───────────────────────── 칩 ───────────────────────── */
  _clearGroup(g) {
    for (let i = g.children.length - 1; i >= 0; i--) g.remove(g.children[i])
  }

  /** 내 칩 보관 영역을 amount 로 다시 그린다 */
  renderBank(amount) {
    this.bankAmount = amount
    this._clearGroup(this.bankGroup)
    for (const { value, count } of decompose(amount, 12)) {
      const st = this.chips.makeStack(value, count)
      st.position.set(BANK_X[value] ?? 0, 0, L.bankZ + (value === 100 || value === 5000 ? 0.35 : 0))
      this.bankGroup.add(st)
    }
    this.gr.invalidate()
  }

  /** 베팅 서클의 칩 스택을 total 에 맞게 다시 쌓는다 (애니메이션 없음) */
  renderBet(total) {
    this.betAmount = total
    this._clearGroup(this.betGroup)
    this.betGroup.position.set(L.bet.x, 0, L.bet.z)
    this.betGroup.scale.setScalar(1)
    decompose(total, 10).forEach(({ value, count }, i) => {
      const st = this.chips.makeStack(value, count)
      const o = BET_OFFSETS[i] || [0, 0]
      st.position.set(o[0], 0, o[1])
      this.betGroup.add(st)
    })
    this.gr.invalidate()
  }

  /** 칩 하나가 보관 영역에서 베팅 서클로 날아가 쌓인다 */
  async addBetChip(value, newTotal, available) {
    const { THREE } = this
    this.sound && this.sound.chip()
    this.renderBank(available)
    const chip = this.chips.makeChip(value)
    const sx = BANK_X[value] ?? 0, sz = L.bankZ
    chip.position.set(sx, 0.4, sz)
    this.group.add(chip)
    const ex = L.bet.x, ez = L.bet.z
    await this.anim.run(0.32, (k) => {
      chip.position.x = sx + (ex - sx) * k
      chip.position.z = sz + (ez - sz) * k
      chip.position.y = 0.4 + Math.sin(Math.PI * k) * 0.9 + 0.3 * k
      chip.rotation.x = 0.5 * Math.sin(Math.PI * k)
    }, { ease: ease.outCubic })
    this.group.remove(chip)
    if (this.dead) return
    this.renderBet(newTotal)
    await this.anim.run(0.12, (k) => { this.betGroup.position.y = Math.sin(Math.PI * k) * 0.08 }, { ease: ease.linear })
    this.betGroup.position.y = 0
    void THREE
  }

  /** 베팅 칩을 보관 영역으로 되돌린다 */
  async returnBet(available) {
    this.sound && this.sound.chip()
    const g = this.betGroup
    const tx = (L.bet.x + (-3)) * 0.5, tz = L.bankZ - 0.2
    await this.anim.run(0.34, (k) => {
      g.position.x = L.bet.x + (tx - L.bet.x) * k
      g.position.z = L.bet.z + (tz - L.bet.z) * k
      g.scale.setScalar(1 - 0.5 * k)
    }, { ease: ease.inOutCubic })
    if (this.dead) return
    this.renderBet(0)
    this.renderBank(available)
  }

  /** 더블 다운: 같은 금액의 칩을 서클에 추가로 놓는다 */
  async doubleBet(newTotal) {
    this.sound && this.sound.chip()
    this.renderBet(newTotal)
    await this.anim.run(0.28, (k) => { this.betGroup.position.y = Math.sin(Math.PI * k) * 0.35 }, { ease: ease.outCubic })
    this.betGroup.position.y = 0
  }

  /* ───────────────────────── 이벤트 재생 ───────────────────────── */
  /**
   * 엔진 이벤트를 순서대로 재생. 절대 throw 하지 않는다(연출 오류가 게임 상태를 건드리지 않도록).
   * @param {Array} events BlackjackEngine 이벤트
   * @param {{onEvent?:(ev:object)=>void}} [hooks] 이벤트 연출이 끝날 때마다 호출 (HUD 갱신용)
   */
  async play(events, hooks = {}) {
    const notify = (ev) => { try { hooks.onEvent && hooks.onEvent(ev) } catch { /* ignore */ } }
    try {
      let i = 0
      while (i < events.length && !this.dead) {
        const ev = events[i]
        if (ev.type === 'deal' && ev.step !== undefined) {
          // 초기 4장은 0.2초 간격으로 겹쳐서 던진다
          const batch = []
          while (i < events.length && events[i].type === 'deal' && events[i].step !== undefined) { batch.push(events[i]); i++ }
          await Promise.all(batch.map((e, k) => this.dealCard(e, k * 0.2).then(() => notify(e))))
          continue
        }
        await this._playOne(ev)
        notify(ev)
        i++
      }
    } catch (e) {
      // 연출 실패는 무시 (상태는 이미 엔진에 확정되어 있음)
      if (typeof console !== 'undefined') console.warn('[bj3d] play error', e)
    }
  }

  async _playOne(ev) {
    switch (ev.type) {
      case 'roundStart': this.sound && this.sound.chip(); break
      case 'deal': await this.dealCard(ev); break
      case 'reveal': {
        const entry = this.hands.dealer[ev.index]
        if (entry) await this.flip(entry)
        break
      }
      case 'double': await this.doubleBet(ev.bet); break
      case 'settle': await this._settle(ev); break
      default: break
    }
  }

  async _settle(ev) {
    const { THREE } = this
    const win = ev.result === 'win' || ev.result === 'blackjack'
    const bankAfter = ev.chipsAfter
    await this.anim.wait(0.15)
    if (this.dead) return
    if (win) {
      this.sound && this.sound.win()
      // 딜러 트레이에서 지급 칩이 날아온다
      this._clearGroup(this.payGroup)
      this.payGroup.position.set(0, 0, 0)
      decompose(ev.delta, 8).forEach(({ value, count }, i) => {
        const st = this.chips.makeStack(value, count)
        const o = BET_OFFSETS[i] || [0, 0]
        st.position.set(o[0], 0, o[1])
        this.payGroup.add(st)
      })
      const fx = 0, fz = L.rackZ + 0.1
      const tx = L.bet.x + PAY_OFFSET.x, tz = L.bet.z + PAY_OFFSET.z
      await this.anim.run(0.5, (k) => {
        this.payGroup.position.x = fx + (tx - fx) * k
        this.payGroup.position.z = fz + (tz - fz) * k
        this.payGroup.position.y = Math.sin(Math.PI * k) * 0.8
      }, { ease: ease.outCubic })
      this.payGroup.position.y = 0
      this._burst()
      await this.anim.wait(0.35)
      // 베팅 + 지급 칩을 내 보관 영역으로 가져온다
      this.sound && this.sound.chip()
      const sx = L.bet.x, sz = L.bet.z, ex = -2.2, ez = L.bankZ
      await this.anim.run(0.5, (k) => {
        const ox = sx + (ex - sx) * k, oz = sz + (ez - sz) * k
        this.betGroup.position.set(ox, 0, oz)
        this.payGroup.position.set(ox + PAY_OFFSET.x * (1 - k), 0, oz + PAY_OFFSET.z * (1 - k))
        this.betGroup.scale.setScalar(1 - 0.4 * k); this.payGroup.scale.setScalar(1 - 0.4 * k)
      }, { ease: ease.inOutCubic })
      this._clearGroup(this.payGroup); this.payGroup.scale.setScalar(1)
    } else if (ev.result === 'push') {
      this.sound && this.sound.chip()
      await this.anim.run(0.45, (k) => {
        this.betGroup.position.set(L.bet.x + (-2.2 - L.bet.x) * k, 0, L.bet.z + (L.bankZ - L.bet.z) * k)
        this.betGroup.scale.setScalar(1 - 0.4 * k)
      }, { ease: ease.inOutCubic })
    } else {
      this.sound && this.sound.lose()
      // 딜러가 베팅을 가져간다
      await this.anim.run(0.55, (k) => {
        this.betGroup.position.set(L.bet.x * (1 - k), Math.sin(Math.PI * k) * 0.5, L.bet.z + (L.rackZ + 0.2 - L.bet.z) * k)
        this.betGroup.scale.setScalar(1 - 0.5 * k)
      }, { ease: ease.inOutCubic })
    }
    if (this.dead) return
    this.renderBet(0)
    this.renderBank(bankAfter)
    void THREE
  }

  /** 금빛 스파클 + 링 펄스 */
  _burst() {
    const { THREE, gr } = this
    const N = gr.q === undefined ? 40 : (gr.tier === 'low' ? 24 : 64)
    const pos = new Float32Array(N * 3)
    const vel = []
    for (let i = 0; i < N; i++) {
      pos[i * 3] = L.bet.x; pos[i * 3 + 1] = 0.25; pos[i * 3 + 2] = L.bet.z
      const a = Math.random() * Math.PI * 2, s = 1.2 + Math.random() * 2.4
      vel.push([Math.cos(a) * s, 1.6 + Math.random() * 2.2, Math.sin(a) * s * 0.7])
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    const mat = new THREE.PointsMaterial({ map: this.sparkTex, size: 0.42, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffd36a, opacity: 1 })
    const pts = new THREE.Points(geo, mat)
    pts.frustumCulled = false
    gr.scene.add(pts)
    this.anim.run(1.1, (k) => {
      const t = k * 1.1
      for (let i = 0; i < N; i++) {
        pos[i * 3] = L.bet.x + vel[i][0] * t
        pos[i * 3 + 1] = 0.25 + vel[i][1] * t - 4.2 * t * t
        pos[i * 3 + 2] = L.bet.z + vel[i][2] * t
      }
      geo.attributes.position.needsUpdate = true
      mat.opacity = 1 - k
      if (k >= 1) { gr.scene.remove(pts); geo.dispose(); mat.dispose() }
    }, { ease: ease.linear })
    this.ringMat.opacity = 0.9
    this.anim.run(0.8, (k) => {
      this.ring.scale.setScalar(1 + k * 0.9)
      this.ringMat.opacity = 0.9 * (1 - k)
    }, { ease: ease.outCubic }).then(() => { this.ring.scale.setScalar(1); this.ringMat.opacity = 0 })
  }

  /* ───────────────────────── DOM 오버레이용 앵커 ───────────────────────── */
  /** 렌더 직후 호출: 점수 배지를 붙일 화면 좌표(px)를 계산해 변경 시에만 통지 */
  updateAnchors() {
    if (!this.onAnchors || !this.gr.size) return
    const { THREE, gr } = this
    const { w, h } = gr.size
    const proj = (x, y, z) => {
      const v = new THREE.Vector3(x, y, z).project(gr.camera)
      return { x: Math.round(((v.x + 1) / 2) * w), y: Math.round(((1 - v.y) / 2) * h) }
    }
    const edge = (who) => {
      const n = this.hands[who].length
      const spacing = n <= 1 ? 0 : Math.min(HAND_SPACING_MAX, (this.handW - CARD.w) / (n - 1))
      return ((n - 1) * spacing + CARD.w) / 2 + 0.75
    }
    const d = proj(-edge('dealer'), 0.1, L.dealerZ)
    const p = proj(-edge('player'), 0.1, L.playerZ)
    const key = `${d.x},${d.y},${p.x},${p.y},${w},${h}`
    if (key === this._anchorKey) return
    this._anchorKey = key
    this.onAnchors({ dealer: d, player: p, w, h })
  }

  /* ───────────────────────── 상태 초기화 / 정리 ───────────────────────── */
  /** 표시 상태를 엔진 스냅샷에 맞게 처음부터 다시 구성 (애니메이션 없음) */
  async resetTo({ chips, bet }) {
    await this.clearCards(false)
    this.renderBet(bet)
    this.renderBank(chips - bet)
  }

  dispose() {
    this.dead = true
    this._detachGestures && this._detachGestures()
    // 카드별 텍스처 정리 (나머지는 GameRenderer.dispose 가 씬 트리/레지스트리로 정리)
    ;[...this.hands.player, ...this.hands.dealer].filter(Boolean).forEach((c) => this.cards && this.cards.disposeCard(c.mesh))
    this.hands = { player: [], dealer: [] }
    ;[this.betGroup, this.payGroup, this.bankGroup].forEach((g) => g && this._clearGroup(g))
    void disposeTree
  }
}

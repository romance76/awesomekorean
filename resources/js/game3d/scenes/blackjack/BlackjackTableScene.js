/**
 * BlackjackTableScene — 블랙잭 6좌석 테이블 3D 장면 (렌더링/연출 전용)
 *
 * 규칙을 모른다. BlackjackTableEngine 이 확정한 이벤트(roundStart/deal/turn/action/reveal/seatResult/roundEnd)를
 * 재생할 뿐이며 연출 시간·실패가 결과에 영향을 주지 않는다.
 * 공용 부품: seats/SeatLayout(좌석 배치), core/CameraRig(카메라), primitives/ChipStack(인스턴싱 칩),
 *           scenes/common/tableKit(조명·테이블·딜러 소품), primitives/cards(카드).
 * 좌표계: +z = 카메라 쪽, -z = 딜러 쪽.
 */
import { createCardKit, CARD } from '../../primitives/cards.js'
import { createChipKit } from '../../primitives/chips.js'
import { ChipStackSet } from '../../primitives/ChipStack.js'
import { isPortraitAspect } from '../../core/viewport.js'
import * as art from '../../primitives/canvasArt.js'
import { ease } from '../../core/Animator.js'
import { CameraRig } from '../../core/CameraRig.js'
import { createSeatLayout } from '../../seats/SeatLayout.js'
import { buildEnvironment, buildLights, buildTable, buildDealerProps, projectTo } from '../common/tableKit.js'

const DEALER_Z = -2.2
const DEALER_HAND_W = 4.6

export class BlackjackTableScene {
  /**
   * @param {object} gr GameRenderer
   * @param {{sound?:object, onAnchors?:(a:object)=>void, mySeat?:number}} [o]
   */
  constructor(gr, { sound = null, onAnchors = null, mySeat = 3 } = {}) {
    this.gr = gr; this.THREE = gr.THREE; this.sound = sound; this.onAnchors = onAnchors; this.anim = gr.animator
    this.mySeat = mySeat
    this.dead = false
    this.holder = {}
    this.hands = Array.from({ length: 6 }, () => [])   // seat → entries
    this.dealerHand = []
    this.stack = Array(6).fill(0)                      // 좌석별 보관 칩
    this.bet = Array(6).fill(0)                        // 좌석별 베팅 표시
    this.controllers = Array(6).fill('empty')
    this.active = null
    this._anchorKey = ''
    this.layout = createSeatLayout('blackjack6')
  }

  /* ───────── 구성 ───────── */
  async build() {
    const { THREE, gr } = this
    this.cards = createCardKit(gr)
    this.chips = createChipKit(gr)
    await buildEnvironment(gr, this.holder)
    buildLights(gr)
    this.goldMat = buildTable(gr, art.makeBlackjackTableFelt())
    this.props = buildDealerProps(gr, this.chips, this.goldMat, { rackZ: -3.85 })
    this.shoe = this.props.shoe
    this.group = new THREE.Group(); gr.scene.add(this.group)
    this.stacks = new ChipStackSet(gr, this.chips, { capacity: 700 })
    this._buildRings()
    this.rig = new CameraRig(THREE, gr.camera, { insetBottomPx: 0 })
    this._applyLayout(gr.size ? gr.size.w : 800, gr.size ? gr.size.h : 600)
    this.rig.attach(gr.canvas, { onChange: () => { this.viewChosen = true; this._anchorKey = ''; gr.invalidate() } })
    this.ready = true
    gr.invalidate()
  }

  _buildRings() {
    const { THREE, gr } = this
    const geo = gr.track(new THREE.RingGeometry(0.62, 0.7, 40)); geo.rotateX(-Math.PI / 2)
    this.ringMat = gr.track(new THREE.MeshBasicMaterial({ color: 0xe9c46a, transparent: true, opacity: 0.55, depthWrite: false }))
    this.ringActiveMat = gr.track(new THREE.MeshBasicMaterial({ color: 0xfff1a8, transparent: true, opacity: 0.95, depthWrite: false }))
    this.rings = Array.from({ length: 6 }, () => { const m = new THREE.Mesh(geo, this.ringMat); m.position.y = 0.02; gr.scene.add(m); return m })
    // 내 차례 표시: 카드 영역 아래 큰 링
    const g2 = gr.track(new THREE.RingGeometry(1.15, 1.25, 48)); g2.rotateX(-Math.PI / 2)
    this.turnRing = new THREE.Mesh(g2, this.ringActiveMat); this.turnRing.position.y = 0.025; this.turnRing.visible = false
    gr.scene.add(this.turnRing)
  }

  /** 화면 비율(가로/세로)에 맞는 좌석 레이아웃으로 교체하고 카메라를 맞춘다 */
  _applyLayout(w, h) {
    const portrait = isPortraitAspect(w / Math.max(1, h))
    if (!this.layout || this.layout.portrait !== portrait) {
      this.layout = createSeatLayout('blackjack6', { portrait })
      this._relayoutAll()
    }
    // HUD 라벨 폭(px): 가로/데스크톱은 132px, 세로 폰은 76px — 좌석 정보가 화면 밖으로 잘리지 않게 ROI 여백으로 반영
    const roi = this.layout.roiPoints({ y: 0.4, hudPadPx: portrait ? 40 : 68, hudPadPy: portrait ? 22 : 26 })
    // 딜러 쪽: 칩 트레이·딜러 카드는 항상, 카드 슈/폐기 트레이는 가로 화면에서만 필수 영역으로 본다
    if (portrait) roi.push({ x: -2.6, y: 0.4, z: -3.9 }, { x: 2.6, y: 0.4, z: -3.9 })
    else roi.push({ x: -3.2, y: 0.4, z: -3.9 }, { x: 3.2, y: 0.4, z: -3.9 }, { x: this.shoe.x, y: 0.6, z: this.shoe.z }, { x: -this.shoe.x, y: 0.2, z: this.shoe.z })
    this.rig.insetBottomPx = w / Math.max(1, h) < 1.8 ? (h < 360 ? 46 : 56) : 0 // 아래 카메라 컨트롤 높이
    this.rig.setRoi(roi)
    this.rig.resize(w, h)
    // 작은 화면(폰 세로/가로)은 6좌석 전체 보기에서 카드가 너무 작아지므로, 사용자가 직접 고르기 전까지는 "내 카드" 보기로 시작한다.
    const small = portrait || h < 440 // 폰 가로(낮은 스테이지)도 6좌석 전체 보기에서는 카드가 너무 작다
    if (!this.viewChosen && this.focused !== small) this.setFocus(small)
    else if (this.focused) this.setFocus(true)
    this._anchorKey = ''
    this.gr.invalidate()
  }

  onResize(w, h) { if (this.ready) this._applyLayout(w, h) }

  /* ───────── 카메라 사용자 조작 API (공통 CameraControls 와 같은 이름) ───────── */
  zoomBy(f) { if (!this.rig) return; this.viewChosen = true; this.rig.zoomBy(f); this._anchorKey = ''; this.gr.invalidate() }
  resetCamera() { this.viewChosen = true; this.focused = false; this.rig.overview(); this._anchorKey = ''; this.gr.invalidate() }
  setView(view) { this.viewChosen = true; this.setFocus(view === 'hand') }
  cameraState() { if (!this.rig) return { view: 'table', zoom: 1, zoomed: false }; return { view: this.focused ? 'hand' : 'table', zoom: this.rig.user.zoom, zoomed: !!this.focused || this.rig.zoomed } }

  /** 내 자리 확대(focus): 내 좌석 + 딜러 영역만 화면에 맞춘다. 끄면 전체 보기(모든 좌석 보장)로 복귀. */
  setFocus(on) {
    this.focused = !!on
    if (this.focused) {
      const s = this._slot(this.mySeat), a = s.anchors
      this.rig.focus([
        { x: a.cards.x, y: 0.4, z: a.cards.z }, { x: a.bet.x, y: 0.4, z: a.bet.z }, { x: a.stack.x, y: 0.4, z: a.stack.z },
        { x: a.info.x, y: 0.3, z: a.info.z, padPx: 44, padPy: 22 },
        // 딜러 손패 윗변(카드 높이 1.96 의 절반)까지 포함
        { x: -2.2, y: 0.4, z: DEALER_Z - 1.05 }, { x: 2.2, y: 0.4, z: DEALER_Z - 1.05 },
      ], 'hero')
    } else this.rig.overview()
    this._anchorKey = ''; this.gr.invalidate()
  }
  async onContextRestored() { await buildEnvironment(this.gr, this.holder); this.gr.invalidate() }

  /* ───────── 좌석/카드 위치 ───────── */
  _slot(seat) { return this.layout.seat(seat, this.mySeat) }

  _handPos(seat, i, n) {
    const L = this.layout, s = this._slot(seat)
    const sc = s.scale
    // 한 줄 배치: 3장까지는 기본 간격, 4장 이상은 "3장 폭 + 0.6" 안에서 더 촘촘히(인접 좌석·베팅 링을 침범하지 않도록 한 줄 유지)
    const base = L.spec.hand.spacing * sc
    const maxW = (CARD.w + 2 * L.spec.hand.spacing) * sc + 0.6
    const sp = n <= 3 ? base : Math.max(0.3 * sc, Math.min(base, (maxW - CARD.w * sc) / (n - 1)))
    const c = s.anchors.cards, ca = Math.cos(s.facing), sa = Math.sin(s.facing)
    const lx = (i - (n - 1) / 2) * sp, lz = 0
    return { x: c.x + lx * ca + lz * sa, y: 0.012 + CARD.d / 2 + i * (CARD.d + 0.006), z: c.z - lx * sa + lz * ca, rotY: s.facing, scale: sc }
  }
  _dealerPos(i, n) {
    const sp = Math.min(1.2, (DEALER_HAND_W - CARD.w) / Math.max(1, n - 1))
    return { x: (i - (n - 1) / 2) * (n <= 1 ? 0 : sp), y: 0.012 + CARD.d / 2 + i * (CARD.d + 0.006), z: DEALER_Z, rotY: 0, scale: 1 }
  }

  _relayoutAll() {
    // 레이아웃(세로/가로)이 바뀌면 이미 놓인 카드/칩/링을 즉시 새 위치로
    this.hands.forEach((list, seat) => list.forEach((e, i) => { if (!e) return; const p = this._handPos(seat, i, list.length); e.mesh.position.set(p.x, p.y, p.z); e.mesh.rotation.y = p.rotY; e.mesh.scale.setScalar(p.scale); e.rest = p }))
    for (let seat = 0; seat < 6; seat++) {
      const s = this._slot(seat)
      this.rings[seat].position.set(s.anchors.bet.x, 0.02, s.anchors.bet.z)
      this._renderSeatChips(seat)
    }
    this._moveTurnRing()
  }

  _renderSeatChips(seat) {
    const s = this._slot(seat)
    const cap = this.gr.q.chipsCap || 10
    if (this.controllers[seat] === 'empty') { this.stacks.remove('bank' + seat); this.stacks.remove('bet' + seat); this.stacks.commit(); return }
    this.stacks.setAmount('bank' + seat, s.anchors.stack, this.stack[seat], { cap })
    if (this.bet[seat] > 0) this.stacks.setAmount('bet' + seat, s.anchors.bet, this.bet[seat], { cap: 8 }); else this.stacks.remove('bet' + seat)
    this.stacks.commit()
  }

  _moveTurnRing() {
    if (this.active == null) { this.turnRing.visible = false; return }
    const s = this._slot(this.active)
    this.turnRing.visible = true
    this.turnRing.position.set(s.anchors.cards.x, 0.025, s.anchors.cards.z)
    this.turnRing.scale.setScalar(s.scale * 1.4) // 손패 전체를 감싸는 크기(내 손패 > 다른 좌석)
    this.gr.invalidate()
  }

  /* ───────── 상태 초기화 ───────── */
  /** seats: [{index, controller, chips}] — 좌석 종류와 보관 칩을 설정하고 테이블을 비운다 */
  async resetTo(seats) {
    await this.clearCards(false)
    seats.forEach((s) => { this.controllers[s.index] = s.controller; this.stack[s.index] = s.chips; this.bet[s.index] = 0 })
    this.active = null
    for (let i = 0; i < 6; i++) {
      this.rings[i].visible = this.controllers[i] !== 'empty'; this.rings[i].material = this.ringMat
      // (버그 수정) 가로 화면에서는 _relayoutAll 이 불리지 않아 베팅 링이 전부 원점(테이블 중앙)에 겹쳐 있었다 → 좌석 베팅 자리에 배치
      const b = this._slot(i).anchors.bet; this.rings[i].position.set(b.x, 0.02, b.z)
      this._renderSeatChips(i)
    }
    this._moveTurnRing()
  }

  async clearCards(animated = true) {
    const all = [...this.hands.flat(), ...this.dealerHand].filter(Boolean)
    this.hands = Array.from({ length: 6 }, () => []); this.dealerHand = []
    if (animated && all.length) {
      const tx = -this.shoe.x, tz = this.shoe.z
      await Promise.all(all.map((c, i) => this.anim.run(0.38, (k) => {
        c.mesh.position.x += (tx - c.mesh.position.x) * k * 0.35; c.mesh.position.z += (tz - c.mesh.position.z) * k * 0.35
        c.mesh.scale.setScalar(Math.max(0.3, c.mesh.scale.x * (1 - 0.02 * k)))
      }, { delay: i * 0.02, ease: ease.inOutCubic })))
    }
    all.forEach((c) => this.cards.disposeCard(c.mesh))
    this._anchorKey = ''; this.gr.invalidate()
  }

  /* ───────── 카드 연출 ───────── */
  async _dealCard({ who, seat, index, card, faceUp }, delay = 0) {
    const { THREE } = this
    const mesh = this.cards.makeCard(card)
    const start = new THREE.Vector3(this.shoe.x - 0.2, 0.9, this.shoe.z + 0.1)
    mesh.position.copy(start); mesh.rotation.set(0, -0.15, Math.PI)
    this.group.add(mesh)
    const list = who === 'dealer' ? this.dealerHand : this.hands[seat]
    const entry = { mesh, card, faceUp, flying: true, rest: null }
    list[index] = entry
    // 새 카드 포함 전체 재배치 (이미 놓인 카드는 이동, 날아오는 카드는 rest 를 따라간다)
    const n = list.length
    list.forEach((e, i) => {
      if (!e) return
      const p = who === 'dealer' ? this._dealerPos(i, n) : this._handPos(seat, i, n)
      e.rest = p
      if (e !== entry && !e.flying) this.anim.to(e.mesh.position, { x: p.x, y: p.y, z: p.z }, 0.28, { ease: ease.outCubic })
    })
    await this.anim.wait(delay)
    if (this.dead) return
    this.sound && this.sound.deal()
    mesh.scale.setScalar(entry.rest.scale)
    await this.anim.run(0.42, (k) => {
      const to = entry.rest
      mesh.position.x = start.x + (to.x - start.x) * k; mesh.position.z = start.z + (to.z - start.z) * k
      mesh.position.y = start.y + (to.y - start.y) * k + Math.sin(Math.PI * k) * 0.9
      mesh.rotation.y = -0.15 + (to.rotY + 0.15) * k
    }, { ease: ease.outCubic })
    entry.flying = false
    if (this.dead) return
    if (faceUp) await this._flip(entry)
    this._anchorKey = ''
  }

  async _flip(entry) {
    const { mesh, rest } = entry
    this.sound && this.sound.flip()
    await this.anim.run(0.34, (k) => { mesh.rotation.z = Math.PI * (1 - k); mesh.position.y = rest.y + Math.sin(Math.PI * k) * 0.75 }, { ease: ease.inOutCubic })
    mesh.rotation.z = 0; mesh.position.y = rest.y; entry.faceUp = true
  }

  /* ───────── 칩 연출 ───────── */
  /** 좌석의 베팅 표시를 amount 로 맞춘다. fromStack: 보관 칩에서 날아오는 연출 */
  async setSeatBet(seat, amount, stackChips, { animate = true } = {}) {
    const s = this._slot(seat)
    this.stack[seat] = stackChips; this.bet[seat] = amount
    if (animate && amount > 0) {
      this.sound && this.sound.chip()
      const chip = this.chips.makeChip(500); this.group.add(chip)
      const a = s.anchors.stack, b = s.anchors.bet
      await this.anim.run(0.3, (k) => {
        chip.position.set(a.x + (b.x - a.x) * k, 0.4 + Math.sin(Math.PI * k) * 0.9, a.z + (b.z - a.z) * k)
      }, { ease: ease.outCubic })
      this.group.remove(chip)
    }
    if (this.dead) return
    this._renderSeatChips(seat)
  }

  async _payout(ev) {
    const seat = ev.seat, s = this._slot(seat), cap = this.gr.q.chipsCap || 10
    const bet = s.anchors.bet, stk = s.anchors.stack, rack = { x: 0, z: this.props.rackZ + 0.1 }
    const move = (id, from, to, k, lift = 0.5) => this.stacks.move(id, { x: from.x + (to.x - from.x) * k, y: Math.sin(Math.PI * k) * lift, z: from.z + (to.z - from.z) * k })
    const win = ev.result === 'win' || ev.result === 'blackjack'
    if (win) {
      this.sound && this.sound.win()
      this.stacks.setAmount('pay' + seat, rack, ev.delta, { cap: 6 })
      await this.anim.run(0.5, (k) => { move('pay' + seat, rack, { x: bet.x + 0.9, z: bet.z }, k); this.stacks.commit() }, { ease: ease.outCubic })
      await this.anim.wait(0.25)
      await this.anim.run(0.45, (k) => { move('bet' + seat, bet, stk, k, 0.3); move('pay' + seat, { x: bet.x + 0.9, z: bet.z }, stk, k, 0.3); this.stacks.commit() }, { ease: ease.inOutCubic })
      this.stacks.remove('pay' + seat)
    } else if (ev.result === 'push') {
      this.sound && this.sound.chip()
      await this.anim.run(0.45, (k) => { move('bet' + seat, bet, stk, k, 0.3); this.stacks.commit() }, { ease: ease.inOutCubic })
    } else {
      if (seat === this.mySeat) this.sound && this.sound.lose()
      await this.anim.run(0.55, (k) => { move('bet' + seat, bet, rack, k, 0.5); this.stacks.commit() }, { ease: ease.inOutCubic })
    }
    if (this.dead) return
    this.bet[seat] = 0; this.stack[seat] = ev.chipsAfter
    this._renderSeatChips(seat); void cap
  }

  /* ───────── 이벤트 재생 ───────── */
  async play(events, hooks = {}) {
    const before = (ev) => { try { hooks.onBefore && hooks.onBefore(ev) } catch { /* ignore */ } }
    const after = (ev) => { try { hooks.onEvent && hooks.onEvent(ev) } catch { /* ignore */ } }
    try {
      let i = 0
      while (i < events.length && !this.dead) {
        const ev = events[i]
        if (ev.type === 'deal') {
          // 연속 딜 이벤트는 0.16초 간격으로 겹쳐 던진다
          const batch = []
          while (i < events.length && events[i].type === 'deal') { batch.push(events[i]); i++ }
          batch.forEach(before)
          await Promise.all(batch.map((e, k) => this._dealCard(e, k * 0.16).then(() => after(e))))
          continue
        }
        if (ev.type === 'seatResult') {
          // 같은 정산 묶음의 좌석들은 병렬로 (살짝 시차)
          const batch = []
          while (i < events.length && events[i].type === 'seatResult') { batch.push(events[i]); i++ }
          batch.forEach(before)
          await Promise.all(batch.map((e, k) => this.anim.wait(k * 0.12).then(() => this._payout(e)).then(() => after(e))))
          continue
        }
        before(ev)
        await this._one(ev)
        after(ev); i++
      }
    } catch (e) {
      if (typeof console !== 'undefined') console.warn('[bj6] play error', e)
    }
  }

  async _one(ev) {
    switch (ev.type) {
      case 'roundStart': {
        // 아직 표시되지 않은 베팅(AI 등)을 보정
        for (const [k, v] of Object.entries(ev.bets)) { const seat = Number(k); if (this.bet[seat] !== v) { this.bet[seat] = v; this._renderSeatChips(seat) } }
        this.sound && this.sound.chip(); break
      }
      case 'turn': this.active = ev.seat; this._moveTurnRing(); await this.anim.wait(0.15); break
      case 'action': {
        if (ev.action === 'double') {
          // 추가 베팅: 같은 금액을 한 번 더 (보관 → 베팅)
          this.sound && this.sound.chip()
          const extra = ev.bet / 2
          this.stack[ev.seat] = Math.max(0, this.stack[ev.seat] - extra); this.bet[ev.seat] = ev.bet; this._renderSeatChips(ev.seat)
          await this.anim.wait(0.25)
        } else await this.anim.wait(0.18)
        break
      }
      case 'reveal': { const e = this.dealerHand[ev.index]; if (e) await this._flip(e); break }
      case 'roundEnd': this.active = null; this._moveTurnRing(); await this.anim.wait(0.3); break
      default: break
    }
  }

  /* ───────── DOM 앵커 ───────── */
  updateAnchors() {
    if (!this.onAnchors || !this.gr.size) return
    const { gr } = this
    const seats = []
    for (let i = 0; i < 6; i++) { const s = this._slot(i); const p = projectTo(gr, s.anchors.info.x, 0.3, s.anchors.info.z); seats.push({ seat: i, x: p.x, y: p.y, visible: p.x >= -10 && p.x <= gr.size.w + 10 && p.y >= -10 && p.y <= gr.size.h + 10 }) }
    const dealer = projectTo(gr, -DEALER_HAND_W / 2 - 0.9, 0.1, DEALER_Z)
    const key = seats.map((s) => s.x + ',' + s.y + (s.visible ? 'v' : 'h')).join(';') + dealer.x + ',' + dealer.y + gr.size.w + 'x' + gr.size.h
    if (key === this._anchorKey) return
    this._anchorKey = key
    this.onAnchors({ seats, dealer, w: gr.size.w, h: gr.size.h })
  }

  dispose() {
    this.dead = true
    try { this.rig && this.rig.dispose() } catch { /* ignore */ }
    try { this.stacks && this.stacks.dispose() } catch { /* ignore */ }
    ;[...this.hands.flat(), ...this.dealerHand].filter(Boolean).forEach((c) => this.cards && this.cards.disposeCard(c.mesh))
    this.hands = Array.from({ length: 6 }, () => []); this.dealerHand = []
  }
}

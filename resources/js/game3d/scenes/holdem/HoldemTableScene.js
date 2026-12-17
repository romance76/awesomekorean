/**
 * HoldemTableScene — 텍사스 홀덤 9인 타원 테이블 3D 장면 (렌더링/연출 전용, Phase D)
 *
 * 규칙을 모른다. HoldemTableEngine 이 확정한 이벤트(handStart/blind/deal/turn/thinking/action/roundEnd/community/showdown/payout/end)를
 * 재생할 뿐이며 연출 시간·실패가 결과에 영향을 주지 않는다.
 * 공용 부품: seats/SeatLayout(holdem9), core/CameraRig(카메라, 줌/내 카드 보기), primitives/ChipStack(인스턴싱 칩),
 *           scenes/common/tableKit(조명·타원 테이블), primitives/cards(카드 +40%, 접촉 그림자).
 * 좌표계: +z = 카메라 쪽(화면 아래, 내 자리), -z = 딜러 쪽, +x = 오른쪽. 내 좌석 = 0(화면 아래 중앙), 시계 방향으로 증가.
 */
import { createCardKit, CARD } from '../../primitives/cards.js'
import { createChipKit } from '../../primitives/chips.js'
import { ChipStackSet } from '../../primitives/ChipStack.js'
import * as art from '../../primitives/canvasArt.js'
import { ease } from '../../core/Animator.js'
import { CameraRig } from '../../core/CameraRig.js'
import { isPortraitAspect } from '../../core/viewport.js'
import { createSeatLayout } from '../../seats/SeatLayout.js'
import { buildEnvironment, buildLights, buildOvalTable, projectTo } from '../common/tableKit.js'

export const OVAL = { a: 8.2, b: 4.8, n: 2.6 }
const COM = { spacing: 1.65, z: -0.3 }
const POT = { x: 0, z: -3.0 }
const DECK = { x: 0, z: -4.45 }
const DEALER_ROOM = 2.2
// 테이블 나무 받침의 뒤쪽 바깥 가장자리(buildOvalTable: 받침 a*1.14 × b*1.22, 윗면 y≈-0.14)
export const DEALER_EDGE = { sa: 1.14, sb: 1.22, y: -0.14 }
const HERO_HOLE_SPACING = 1.62 // 카드 폭(1.4)보다 넓게: 내 두 장이 겹치지 않아 숫자가 모두 보인다

export class HoldemTableScene {
  /** @param {object} gr GameRenderer @param {{sound?:object, onAnchors?:(a:object)=>void}} [o] */
  constructor(gr, { sound = null, onAnchors = null } = {}) {
    this.gr = gr; this.THREE = gr.THREE; this.sound = sound; this.onAnchors = onAnchors; this.anim = gr.animator
    this.dead = false
    this.holder = {}
    this.hands = Array.from({ length: 9 }, () => [])
    this.community = []
    this.bet = Array(9).fill(0)
    this.potAmount = 0
    this.kinds = Array(9).fill('empty')
    this.folded = Array(9).fill(false)
    this.active = null
    this.button = null
    this._anchorKey = ''
    this.layout = createSeatLayout('holdem9')
    this.viewChosen = false
    this.focused = false
  }

  /* ───────── 구성 ───────── */
  async build() {
    const { THREE, gr } = this
    this.cards = createCardKit(gr)
    this.chips = createChipKit(gr)
    await buildEnvironment(gr, this.holder)
    buildLights(gr)
    const feltCanvas = art.makeHoldemOvalFelt({
      ...OVAL, card: { w: CARD.w, h: CARD.h }, com: COM, pot: POT,
      bets: this.layout.slots.map((s) => s.anchors.bet),
    })
    this.goldMat = buildOvalTable(gr, feltCanvas, { ...OVAL, floor: 'navy' }).goldMat
    this._buildProps()
    this.group = new THREE.Group(); gr.scene.add(this.group)
    this.stacks = new ChipStackSet(gr, this.chips, { capacity: 800 })
    this._buildMarkers()
    // 거의 탑다운(수직에서 ~18°): 타원이 찌그러지지 않고 안정적으로 보이되 레일 두께로 최소한의 깊이감만 남긴다. 사용자가 확대/리셋 가능.
    this.rig = new CameraRig(THREE, gr.camera, { landscapePitchDeg: 72, portraitPitchDeg: 78 })
    this._applyLayout(gr.size ? gr.size.w : 800, gr.size ? gr.size.h : 600)
    this.rig.attach(gr.canvas, { onChange: () => { this.viewChosen = true; this._anchorKey = ''; gr.invalidate() } })
    this.ready = true
    gr.invalidate()
  }

  _buildProps() {
    const { THREE, gr } = this
    // 카드는 DECK 지점(딜러 손 앞)에서 날아온다. 딜러 그림은 DOM(페이지)에서 앵커로 올린다.
    // 딜러 버튼
    const bt = new THREE.CanvasTexture(this._buttonCanvas()); bt.colorSpace = THREE.SRGBColorSpace; gr.track(bt)
    const side = gr.track(new THREE.MeshStandardMaterial({ color: 0xe9e2cf, roughness: 0.55 }))
    this.buttonMesh = new THREE.Mesh(gr.track(new THREE.CylinderGeometry(0.4, 0.4, 0.07, 40)), [side, gr.track(new THREE.MeshStandardMaterial({ map: bt, roughness: 0.55 })), side])
    this.buttonMesh.position.set(0, 0.04, 0); this.buttonMesh.visible = false
    gr.scene.add(this.buttonMesh)
  }

  _buttonCanvas() {
    const c = document.createElement('canvas'); c.width = c.height = 128
    const x = c.getContext('2d')
    x.fillStyle = '#f4efe0'; x.fillRect(0, 0, 128, 128)
    x.strokeStyle = '#b3122b'; x.lineWidth = 6; x.beginPath(); x.arc(64, 64, 52, 0, Math.PI * 2); x.stroke()
    x.fillStyle = '#b3122b'; x.font = '700 64px Georgia,serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('D', 64, 68)
    return c
  }

  /** 차례 링(내/AI 공통 1개) + 승자 강조 링(재사용) */
  _buildMarkers() {
    const { THREE, gr } = this
    const g = gr.track(new THREE.RingGeometry(1.05, 1.16, 56)); g.rotateX(-Math.PI / 2)
    this.turnMat = gr.track(new THREE.MeshBasicMaterial({ color: 0xfff1a8, transparent: true, opacity: 0.9, depthWrite: false }))
    this.turnRing = new THREE.Mesh(g, this.turnMat); this.turnRing.position.y = 0.025; this.turnRing.visible = false
    this.winMat = gr.track(new THREE.MeshBasicMaterial({ color: 0x7dffb0, transparent: true, opacity: 0.9, depthWrite: false }))
    this.winRings = Array.from({ length: 9 }, () => { const m = new THREE.Mesh(g, this.winMat); m.position.y = 0.026; m.visible = false; gr.scene.add(m); return m })
    gr.scene.add(this.turnRing)
  }

  /* ───────── 카메라/레이아웃 ───────── */
  _applyLayout(w, h) {
    const portrait = isPortraitAspect(w / Math.max(1, h))
    if (!this.layout || this.layout.portrait !== portrait) {
      this.layout = createSeatLayout('holdem9', { portrait })
      this._relayoutAll()
    }
    const roi = this.layout.roiPoints({ y: 0.4, hudPadPx: portrait ? 40 : 62, hudPadPy: portrait ? 36 : 54 })
    roi.push({ x: -COM.spacing * 2 - 0.7, y: 0.4, z: COM.z }, { x: COM.spacing * 2 + 0.7, y: 0.4, z: COM.z }, { x: 0, y: 0.4, z: POT.z - 1.0 })
    // 딜러(화면 위쪽 그림)가 들어갈 여유: 뒤쪽 레일 너머를 시야에 포함
    if (!portrait && w / Math.max(1, h) >= 1.2) roi.push({ x: 0, y: 0.4, z: -OVAL.b * DEALER_EDGE.sb - DEALER_ROOM })
    this.rig.insetBottomPx = w / Math.max(1, h) < 1.8 ? (h < 360 ? 46 : 56) : 0
    this.rig.setRoi(roi)
    this.rig.resize(w, h)
    const small = portrait || h < 440
    if (!this.viewChosen && this.focused !== small) this.setFocus(small)
    else if (this.focused) this.setFocus(true)
    this._anchorKey = ''
    this.gr.invalidate()
  }
  onResize(w, h) { if (this.ready) this._applyLayout(w, h) }
  async onContextRestored() { await buildEnvironment(this.gr, this.holder); this.gr.invalidate() }

  zoomBy(f) { if (!this.rig) return; this.viewChosen = true; this.rig.zoomBy(f); this._anchorKey = ''; this.gr.invalidate() }
  resetCamera() { this.viewChosen = true; this.focused = false; this.rig.overview(); this._anchorKey = ''; this.gr.invalidate() }
  setView(view) { this.viewChosen = true; this.setFocus(view === 'hand') }
  cameraState() { if (!this.rig) return { view: 'table', zoom: 1, zoomed: false }; return { view: this.focused ? 'hand' : 'table', zoom: this.rig.user.zoom, zoomed: !!this.focused || this.rig.zoomed } }
  /** 내 카드 보기: 내 좌석 + 커뮤니티 카드 + 팟이 화면에 맞게 들어온다 */
  setFocus(on) {
    this.focused = !!on
    if (this.focused) {
      const a = this.layout.slots[0].anchors
      this.rig.focus([
        { x: a.cards.x - 1.6, y: 0.4, z: a.cards.z }, { x: a.cards.x + 1.6, y: 0.4, z: a.cards.z },
        { x: a.bet.x, y: 0.4, z: a.bet.z }, { x: a.info.x, y: 0.3, z: a.info.z, padPx: 62, padPy: 40 },
        { x: -COM.spacing * 2 - 0.8, y: 0.4, z: COM.z - 1.1 }, { x: COM.spacing * 2 + 0.8, y: 0.4, z: COM.z - 1.1 },
      ], 'hero')
    } else this.rig.overview()
    this._anchorKey = ''; this.gr.invalidate()
  }

  /* ───────── 좌석/카드 위치 ───────── */
  _slot(seat) { return this.layout.slots[seat] }
  _handPos(seat, i) {
    const s = this._slot(seat), sc = s.scale
    const sp = seat === 0 ? HERO_HOLE_SPACING * sc : this.layout.spec.hand.spacing * sc
    const c = s.anchors.cards, ca = Math.cos(s.facing), sa = Math.sin(s.facing)
    const lx = (i - 0.5) * sp
    const fan = (i - 0.5) * 0.1
    return { x: c.x + lx * ca, y: 0.012 + CARD.d / 2 + i * (CARD.d + 0.006), z: c.z - lx * sa, rotY: s.facing + fan, scale: sc }
  }
  _comPos(i) { return { x: (i - 2) * COM.spacing, y: 0.012 + CARD.d / 2, z: COM.z, rotY: 0, scale: 1 } }
  _buttonPos(seat) {
    const s = this._slot(seat)
    const ca = Math.cos(s.facing), sa = Math.sin(s.facing)
    const c = s.anchors.cards
    const off = seat === 0 ? 2.1 : 1.15 * s.scale + 0.5
    return { x: c.x + off * ca, z: c.z - off * sa }
  }

  _relayoutAll() {
    this.hands.forEach((list, seat) => list.forEach((e, i) => { if (!e) return; const p = this._handPos(seat, i); e.mesh.position.set(p.x, p.y, p.z); e.mesh.rotation.y = p.rotY; e.mesh.scale.setScalar(p.scale); e.rest = p }))
    this._renderBets()
    this._moveButton(); this._moveTurnRing()
  }

  _renderBets() {
    for (let seat = 0; seat < 9; seat++) {
      const a = this._slot(seat).anchors.bet
      if (this.bet[seat] > 0) this.stacks.setAmount('bet' + seat, a, this.bet[seat], { cap: 8 }); else this.stacks.remove('bet' + seat)
    }
    if (this.potAmount > 0) this.stacks.setAmount('pot', POT, this.potAmount, { cap: 12 }); else this.stacks.remove('pot')
    this.stacks.commit()
  }

  _moveButton() {
    if (this.button == null) { this.buttonMesh.visible = false; return }
    const p = this._buttonPos(this.button)
    this.buttonMesh.visible = true; this.buttonMesh.position.set(p.x, 0.04, p.z)
    this.gr.invalidate()
  }
  _moveTurnRing() {
    if (this.active == null) { this.turnRing.visible = false; return }
    const s = this._slot(this.active)
    this.turnRing.visible = true
    this.turnRing.position.set(s.anchors.cards.x, 0.025, s.anchors.cards.z)
    this.turnRing.scale.setScalar(Math.max(0.8, s.scale * 1.35))
    this.gr.invalidate()
  }

  /* ───────── 상태 초기화/정리 ───────── */
  /** 표시 상태를 처음부터 구성 (애니메이션 없음). kinds[i]: 'human'|'ai'|'empty' */
  async resetTo({ kinds }) {
    await this.clearTable(false)
    this.kinds = kinds.slice()
    this.button = null; this.active = null
    this._moveButton(); this._moveTurnRing()
  }

  async clearTable(animated = true) {
    const all = [...this.hands.flat(), ...this.community].filter(Boolean)
    this.hands = Array.from({ length: 9 }, () => []); this.community = []
    this.folded = Array(9).fill(false)
    this.winRings.forEach((r) => { r.visible = false })
    if (animated && all.length) {
      await Promise.all(all.map((c, i) => this.anim.run(0.34, (k) => {
        c.mesh.position.x += (DECK.x - c.mesh.position.x) * k * 0.4; c.mesh.position.z += (DECK.z - c.mesh.position.z) * k * 0.4
        c.mesh.scale.setScalar(Math.max(0.25, c.mesh.scale.x * (1 - 0.03 * k)))
      }, { delay: i * 0.012, ease: ease.inOutCubic })))
    }
    all.forEach((c) => this.cards.disposeCard(c.mesh))
    this.bet = Array(9).fill(0); this.potAmount = 0
    this.stacks.clear(); this.stacks.commit()
    this._anchorKey = ''; this.gr.invalidate()
  }

  /* ───────── 카드 연출 ───────── */
  async _dealCard({ seat, index, card, faceUp, board }, delay = 0) {
    const { THREE } = this
    const mesh = this.cards.makeCard(card)
    const start = new THREE.Vector3(DECK.x, 0.9, DECK.z)
    mesh.position.copy(start); mesh.rotation.set(0, 0, Math.PI)
    this.group.add(mesh)
    const list = board ? this.community : this.hands[seat]
    const entry = { mesh, card, faceUp, flying: true, rest: board ? this._comPos(index) : this._handPos(seat, index), seat }
    list[index] = entry
    mesh.scale.setScalar(entry.rest.scale)
    await this.anim.wait(delay)
    if (this.dead) return
    this.sound && this.sound.deal()
    await this.anim.run(0.42, (k) => {
      const to = entry.rest
      mesh.position.x = start.x + (to.x - start.x) * k; mesh.position.z = start.z + (to.z - start.z) * k
      mesh.position.y = start.y + (to.y - start.y) * k + Math.sin(Math.PI * k) * 0.9
      mesh.rotation.y = to.rotY * k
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

  /** 폴드: 카드를 딜러 쪽으로 밀어 넣고 흐리게 */
  async _muck(seat) {
    const list = this.hands[seat].filter(Boolean)
    this.folded[seat] = true
    await Promise.all(list.map((e, i) => this.anim.run(0.32, (k) => {
      e.mesh.position.x += (POT.x - e.mesh.position.x) * k * 0.25; e.mesh.position.z += (POT.z - e.mesh.position.z) * k * 0.25
      e.mesh.scale.setScalar(Math.max(0.2, e.mesh.scale.x * (1 - 0.05 * k)))
    }, { delay: i * 0.04, ease: ease.inOutCubic })))
    list.forEach((e) => { e.mesh.visible = false })
    this.gr.invalidate()
  }

  /* ───────── 칩 연출 ───────── */
  async _setBet(seat, amount, { animate = true } = {}) {
    const s = this._slot(seat)
    const prev = this.bet[seat]
    this.bet[seat] = amount
    if (animate && amount > prev) {
      this.sound && this.sound.chip()
      const chip = this.chips.makeChip(500); this.group.add(chip)
      const a = s.anchors.stack, b = s.anchors.bet
      await this.anim.run(0.28, (k) => { chip.position.set(a.x + (b.x - a.x) * k, 0.4 + Math.sin(Math.PI * k) * 0.9, a.z + (b.z - a.z) * k) }, { ease: ease.outCubic })
      this.group.remove(chip)
    }
    if (this.dead) return
    this._renderBets()
  }

  /** 라운드 종료: 모든 베팅 칩이 팟으로 모인다 */
  async _sweep(potTotal) {
    const moving = []
    for (let seat = 0; seat < 9; seat++) if (this.bet[seat] > 0) moving.push(seat)
    if (moving.length) {
      this.sound && this.sound.chip()
      await this.anim.run(0.42, (k) => {
        for (const seat of moving) {
          const from = this._slot(seat).anchors.bet
          this.stacks.move('bet' + seat, { x: from.x + (POT.x - from.x) * k, y: Math.sin(Math.PI * k) * 0.4, z: from.z + (POT.z - from.z) * k })
        }
        this.stacks.commit()
      }, { ease: ease.inOutCubic })
    }
    if (this.dead) return
    this.bet = Array(9).fill(0); this.potAmount = potTotal
    this._renderBets()
  }

  async _payout(ev) {
    const winners = new Set()
    for (const p of ev.pots) p.winners.forEach((w) => winners.add(w))
    for (const w of winners) { const r = this.winRings[w]; const s = this._slot(w); r.position.set(s.anchors.cards.x, 0.026, s.anchors.cards.z); r.scale.setScalar(Math.max(0.8, s.scale * 1.35)); r.visible = true }
    const heroWon = winners.has(0)
    if (heroWon) this.sound && this.sound.win(); else this.sound && this.sound.lose()
    const wl = [...winners]
    // 팟 칩 → 승자들의 칩 위치로 (여러 명이면 같은 칩 묶음이 각각 날아간다)
    wl.forEach((w) => this.stacks.setAmount('win' + w, POT, Math.max(100, Math.floor(this.potAmount / wl.length)), { cap: 8 }))
    this.stacks.remove('pot'); this.potAmount = 0; this.stacks.commit()
    await this.anim.run(0.6, (k) => {
      for (const w of wl) { const to = this._slot(w).anchors.stack; this.stacks.move('win' + w, { x: POT.x + (to.x - POT.x) * k, y: Math.sin(Math.PI * k) * 0.5, z: POT.z + (to.z - POT.z) * k }) }
      this.stacks.commit()
    }, { ease: ease.inOutCubic })
    wl.forEach((w) => this.stacks.remove('win' + w)); this.stacks.commit()
    this._anchorKey = ''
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
          const batch = []
          while (i < events.length && events[i].type === 'deal') { batch.push(events[i]); i++ }
          batch.forEach(before)
          await Promise.all(batch.map((e, k) => this._dealCard({ seat: e.seat, index: e.index, card: e.card, faceUp: !e.hidden }, k * 0.11).then(() => after(e))))
          continue
        }
        if (ev.type === 'community') {
          before(ev)
          await Promise.all(ev.cards.map((c, k) => this._dealCard({ board: true, index: ev.from + k, card: c, faceUp: true }, k * 0.16)))
          after(ev); i++
          continue
        }
        before(ev)
        await this._one(ev)
        after(ev); i++
      }
    } catch (e) {
      if (typeof console !== 'undefined') console.warn('[hd9] play error', e)
    }
  }

  async _one(ev) {
    switch (ev.type) {
      case 'handStart':
        await this.clearTable(true)
        this.button = ev.button; this._moveButton(); this.active = null; this._moveTurnRing()
        break
      case 'blind': await this._setBet(ev.seat, ev.bet); break
      case 'turn': this.active = ev.seat; this._moveTurnRing(); await this.anim.wait(0.1); break
      case 'thinking': this.active = ev.seat; this._moveTurnRing(); await this.anim.wait(0.45); break
      case 'action':
        if (ev.action === 'fold') { this.sound && this.sound.flip(); await this._muck(ev.seat) }
        else if (ev.amount > 0) await this._setBet(ev.seat, ev.bet)
        else await this.anim.wait(0.15)
        break
      case 'roundEnd': this.active = null; this._moveTurnRing(); await this._sweep(ev.pot); break
      case 'showdown':
        for (const r of ev.reveals) {
          if (r.seat === 0) continue
          const list = this.hands[r.seat].filter(Boolean)
          await Promise.all(list.map((e, k) => this.anim.wait(k * 0.08).then(() => (e.faceUp ? null : this._flip(e)))))
        }
        break
      case 'payout': await this._payout(ev); break
      case 'end': this.active = null; this._moveTurnRing(); await this.anim.wait(0.2); break
      default: break
    }
  }

  /* ───────── DOM 앵커 ───────── */
  updateAnchors() {
    if (!this.onAnchors || !this.gr.size) return
    const { gr } = this
    const { w, h } = gr.size
    const seats = []
    for (let i = 0; i < 9; i++) {
      const s = this._slot(i)
      const p = projectTo(gr, s.anchors.info.x, 0.3, s.anchors.info.z)
      seats.push({ seat: i, x: p.x, y: p.y, visible: p.x >= -10 && p.x <= w + 10 && p.y >= -10 && p.y <= h + 10 })
    }
    const pot = projectTo(gr, POT.x, 0.5, POT.z + 1.25) // 팟 링과 커뮤니티 카드 줄 사이
    // 딜러: 테이블 전체(나무 받침까지) 뒤쪽 바깥 가장자리 위에 서 있다. 그림 하단 = 이 가장자리라서 확대/축소해도 테이블 위로 나오지 않는다.
    const back = projectTo(gr, 0, DEALER_EDGE.y, -OVAL.b * DEALER_EDGE.sb)
    const l = projectTo(gr, -OVAL.a * DEALER_EDGE.sa, DEALER_EDGE.y, 0), r = projectTo(gr, OVAL.a * DEALER_EDGE.sa, DEALER_EDGE.y, 0)
    const dealer = { x: back.x, y: back.y, tw: Math.abs(r.x - l.x) }
    const key = seats.map((s) => s.x + ',' + s.y + (s.visible ? 'v' : 'h')).join(';') + pot.x + ',' + pot.y + ';' + dealer.x + ',' + dealer.y + ',' + dealer.tw + ';' + w + 'x' + h
    if (key === this._anchorKey) return
    this._anchorKey = key
    this.onAnchors({ seats, pot, dealer, w, h })
  }

  dispose() {
    this.dead = true
    try { this.rig && this.rig.dispose() } catch { /* ignore */ }
    try { this.stacks && this.stacks.dispose() } catch { /* ignore */ }
    ;[...this.hands.flat(), ...this.community].filter(Boolean).forEach((c) => this.cards && this.cards.disposeCard(c.mesh))
    this.hands = Array.from({ length: 9 }, () => []); this.community = []
  }
}

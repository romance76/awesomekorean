/**
 * HoldemScene — 텍사스 홀덤(헤즈업 vs AI) 3D 장면 (렌더링/연출 전용)
 *
 * 규칙을 모른다. HoldemEngine 이 확정한 이벤트(handStart/deal/blind/bet/aiAction/roundEnd/community/end)를
 * 재생할 뿐이며, 연출 시간·실패가 결과에 영향을 주지 않는다. 좌표계: +z = 플레이어(카메라) 쪽, -z = AI 쪽.
 */
import { createCardKit, CARD } from '../../primitives/cards.js'
import { createChipKit, decompose } from '../../primitives/chips.js'
import { isPortraitAspect } from '../../core/viewport.js'
import * as art from '../../primitives/canvasArt.js'
import { ease } from '../../core/Animator.js'
import { attachZoomGestures } from '../../core/zoomGestures.js'
import { BANK_X, buildEnvironment, buildLights, buildTable, fitCamera, projectTo } from '../common/tableKit.js'

// 카드 한 장 = 1.4 x 1.96 (이전 1.0 x 1.4 대비 +40%). 세로 배치: AI 카드 / 커뮤니티 5장 / 내 카드가 겹치지 않고,
// 팟은 가로 화면에서 커뮤니티 줄 오른쪽 옆(칩 줄과 분리), 세로 화면에서는 커뮤니티와 내 카드 사이에 둔다.
const L = {
  aiZ: -2.95, comZ: -0.5, myZ: 2.55,
  pot: { x: 5.7, z: -0.5 }, potPortrait: { x: 0, z: 1.05 },
  aiBet: { x: 3.5, z: -2.55 }, myBet: { x: 3.5, z: 1.95 },
  aiBankZ: -3.7, myBankZ: 3.5,
  deck: { x: -5.6, z: -0.5 },
  button: { x: -2.8, z: 2.2 },
}
const COM_SPACING = 1.65, HOLE_SPACING = 1.65
const SLOT = [[0, 0], [-0.52, 0.12], [0.52, 0.12], [0, -0.5], [-0.3, 0.55], [0.3, 0.55]]

export class HoldemScene {
  constructor(gr, { sound = null, onAnchors = null } = {}) {
    this.gr = gr; this.THREE = gr.THREE; this.sound = sound; this.onAnchors = onAnchors; this.anim = gr.animator
    this.dead = false
    this.camOpts = { zoom: 1, view: 'table' }
    this.my = []; this.ai = []; this.com = []
    this.stacks = { my: 0, ai: 0 }
    this._anchorKey = ''
    this.holder = {}
  }

  async build() {
    const { THREE, gr } = this
    this.cards = createCardKit(gr)
    this.chips = createChipKit(gr)
    await buildEnvironment(gr, this.holder)
    buildLights(gr)
    this.goldMat = buildTable(gr, art.makeHoldemFelt({ card: { w: CARD.w, h: CARD.h }, com: { spacing: COM_SPACING, z: L.comZ }, pot: L.pot, bets: [L.aiBet, L.myBet], title: { z: 1.05 } }))
    this._buildProps()
    this.group = new THREE.Group(); gr.scene.add(this.group)
    const mk = (x, z) => { const g = new THREE.Group(); g.position.set(x, 0, z); gr.scene.add(g); return g }
    this.myBetG = mk(L.myBet.x, L.myBet.z)
    this.aiBetG = mk(L.aiBet.x, L.aiBet.z)
    this.potG = mk(this._pot().x, this._pot().z)
    this.myBankG = mk(0, 0); this.aiBankG = mk(0, 0)
    const sparkTex = gr.track(new THREE.CanvasTexture(art.makeSparkTexture(64))); sparkTex.colorSpace = THREE.SRGBColorSpace
    this.sparkTex = sparkTex
    this._frame(gr.size ? gr.size.w : 800, gr.size ? gr.size.h : 600)
    this._detachGestures = attachZoomGestures(gr.canvas, { zoomBy: (f) => this.zoomBy(f), reset: () => this.resetCamera() })
    gr.invalidate()
  }

  /* ───────── 카메라 (사용자 조작: 줌/리셋/내 카드 보기. 자동 이동·회전 없음, 즉시 전환) ───────── */
  _focusPoints() {
    // 내 카드 + 내 베팅 + 커뮤니티 카드 줄이 함께 보이는 영역
    const z0 = L.comZ - 1.3, z1 = L.myZ + 1.5
    const hx = this.portrait ? 4.0 : 5.2
    return [{ x: -hx, z: z0 }, { x: hx, z: z0 }, { x: -hx, z: z1 }, { x: hx, z: z1 }, { x: hx, y: 0.9, z: z1 }]
  }
  _frame(w, h) {
    const c = this.camOpts
    const portrait = isPortraitAspect(w / Math.max(1, h))
    this.portrait = portrait
    this.layout = fitCamera(this.gr, w, h, { zoom: c.zoom, focus: c.view === 'hand' ? this._focusPoints() : null, insetBottomPx: h < 360 ? 46 : 56 })
    this._anchorKey = ''
    this.gr.invalidate()
  }
  zoomBy(f) { this.camOpts.zoom = Math.max(0.6, Math.min(1.25, this.camOpts.zoom * f)); if (Math.abs(this.camOpts.zoom - 1) < 0.04) this.camOpts.zoom = 1; this._frame(this.gr.size.w, this.gr.size.h) }
  resetCamera() { this.camOpts = { zoom: 1, view: 'table' }; this._frame(this.gr.size.w, this.gr.size.h) }
  setView(view) { this.camOpts = { zoom: 1, view: view === 'hand' ? 'hand' : 'table' }; this._frame(this.gr.size.w, this.gr.size.h) }
  cameraState() { return { view: this.camOpts.view, zoom: this.camOpts.zoom, zoomed: this.camOpts.zoom !== 1 || this.camOpts.view !== 'table' } }

  _buildProps() {
    const { THREE, gr } = this
    const dark = gr.track(new THREE.MeshStandardMaterial({ color: 0x120c0a, roughness: 0.5, metalness: 0.2 }))
    // 덱
    const deck = new THREE.Group()
    const body = new THREE.Mesh(gr.track(new THREE.BoxGeometry(1.1, 0.5, 1.5)), dark)
    body.position.y = 0.25
    const top = new THREE.Mesh(gr.track(new THREE.BoxGeometry(0.98, 0.03, 1.38)), gr.track(new THREE.MeshStandardMaterial({ color: 0xf4eedc, roughness: 0.7 })))
    top.position.y = 0.515
    deck.add(body, top); deck.position.set(L.deck.x, 0, L.deck.z)
    gr.scene.add(deck)
    // 딜러 버튼 (내가 버튼/스몰블라인드)
    const bt = new THREE.CanvasTexture(this._buttonCanvas()); bt.colorSpace = THREE.SRGBColorSpace; gr.track(bt)
    const btn = new THREE.Mesh(gr.track(new THREE.CylinderGeometry(0.38, 0.38, 0.07, 36)), [
      gr.track(new THREE.MeshStandardMaterial({ color: 0xe9e2cf, roughness: 0.4 })),
      gr.track(new THREE.MeshStandardMaterial({ map: bt, roughness: 0.4 })),
      gr.track(new THREE.MeshStandardMaterial({ color: 0xe9e2cf, roughness: 0.4 })),
    ])
    btn.position.set(L.button.x, 0.04, L.button.z)
    gr.scene.add(btn)
  }

  _buttonCanvas() {
    const c = document.createElement('canvas'); c.width = c.height = 128
    const x = c.getContext('2d')
    x.fillStyle = '#f4efe0'; x.fillRect(0, 0, 128, 128)
    x.strokeStyle = '#b3122b'; x.lineWidth = 6; x.beginPath(); x.arc(64, 64, 52, 0, Math.PI * 2); x.stroke()
    x.fillStyle = '#b3122b'; x.font = '700 64px Georgia,serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('D', 64, 68)
    return c
  }

  onResize(w, h) { if (this.cards) this._frame(w, h) }
  async onContextRestored() { await buildEnvironment(this.gr, this.holder); this.gr.invalidate() }

  /* ───────── 칩 ───────── */
  _clear(g) { for (let i = g.children.length - 1; i >= 0; i--) g.remove(g.children[i]) }
  _stacksInto(g, amount, cap = 10) {
    this._clear(g)
    decompose(amount, cap).forEach(({ value, count }, i) => {
      const st = this.chips.makeStack(value, count); const o = SLOT[i] || [0, 0]
      st.position.set(o[0], 0, o[1]); g.add(st)
    })
  }
  renderBank(who, amount) {
    this.stacks[who] = amount
    const g = who === 'my' ? this.myBankG : this.aiBankG
    this._clear(g)
    const z = who === 'my' ? L.myBankZ : L.aiBankZ
    for (const { value, count } of decompose(amount, 12)) {
      const st = this.chips.makeStack(value, count)
      st.position.set(BANK_X[value] ?? 0, 0, z + (value === 100 || value === 5000 ? (who === 'my' ? 0.35 : -0.1) : 0))
      g.add(st)
    }
    this.gr.invalidate()
  }
  renderBet(who, amount) {
    const g = who === 'my' ? this.myBetG : this.aiBetG
    const p = who === 'my' ? L.myBet : L.aiBet
    g.position.set(p.x, 0, p.z); g.scale.setScalar(1)
    this._stacksInto(g, amount, 8)
    this.gr.invalidate()
  }
  renderPot(amount) { this.potG.position.set(this._pot().x, 0, this._pot().z); this.potG.scale.setScalar(1); this._stacksInto(this.potG, amount, 12); this.gr.invalidate() }

  async _slide(g, to, dur = 0.45, lift = 0.5, shrink = 0) {
    const f = { x: g.position.x, z: g.position.z }
    await this.anim.run(dur, (k) => {
      g.position.x = f.x + (to.x - f.x) * k; g.position.z = f.z + (to.z - f.z) * k
      g.position.y = Math.sin(Math.PI * k) * lift
      if (shrink) g.scale.setScalar(1 - shrink * k)
    }, { ease: ease.inOutCubic })
    g.position.y = 0
  }

  /** 블라인드/베팅: 보관 영역에서 베팅 자리로 칩이 날아가 쌓인다 */
  async _bet(who, ev) {
    this.sound && this.sound.chip()
    const bank = who === 'my' ? this.myBankG : this.aiBankG
    const total = who === 'my' ? ev.myRoundBet : ev.aiRoundBet
    const chips = who === 'my' ? ev.myChips : ev.aiChips
    this.renderBank(who, chips)
    // 보관 영역 중앙 → 베팅 자리 (날아가는 칩 하나)
    const chip = this.chips.makeChip(500); this.group.add(chip)
    const z0 = who === 'my' ? L.myBankZ : L.aiBankZ, p = who === 'my' ? L.myBet : L.aiBet
    chip.position.set(who === 'my' ? 2.3 : 2.3, 0.4, z0)
    await this.anim.run(0.3, (k) => {
      chip.position.x = 2.3 + (p.x - 2.3) * k; chip.position.z = z0 + (p.z - z0) * k
      chip.position.y = 0.4 + Math.sin(Math.PI * k) * 0.8
    }, { ease: ease.outCubic })
    this.group.remove(chip)
    if (this.dead) return
    this.renderBet(who, total)
    void bank
  }

  /* ───────── 카드 ───────── */
  _holeX(i) { return (i - 0.5) * HOLE_SPACING }
  _comPos(i) { return { x: (i - 2) * COM_SPACING, y: 0.012 + CARD.d / 2, z: L.comZ } }
  _pot() { return this.portrait ? L.potPortrait : L.pot }

  async _dealTo(list, index, card, to, faceUp, delay = 0) {
    const { THREE } = this
    const mesh = this.cards.makeCard(card)
    const start = new THREE.Vector3(L.deck.x, 0.9, L.deck.z)
    mesh.position.copy(start); mesh.rotation.set(0, 0.1, Math.PI)
    this.group.add(mesh)
    const entry = { mesh, card, faceUp, rest: to }
    list[index] = entry
    await this.anim.wait(delay)
    if (this.dead) return
    this.sound && this.sound.deal()
    await this.anim.run(0.42, (k) => {
      mesh.position.x = start.x + (to.x - start.x) * k
      mesh.position.z = start.z + (to.z - start.z) * k
      mesh.position.y = start.y + (to.y - start.y) * k + Math.sin(Math.PI * k) * 0.9
      mesh.rotation.y = 0.1 * (1 - k)
    }, { ease: ease.outCubic })
    if (faceUp && !this.dead) await this._flip(entry)
  }

  async _flip(entry) {
    const { mesh, rest } = entry
    this.sound && this.sound.flip()
    await this.anim.run(0.34, (k) => { mesh.rotation.z = Math.PI * (1 - k); mesh.position.y = rest.y + Math.sin(Math.PI * k) * 0.75 }, { ease: ease.inOutCubic })
    mesh.rotation.z = 0; mesh.position.y = rest.y; entry.faceUp = true
  }

  async clearTable(animated = true) {
    const all = [...this.my, ...this.ai, ...this.com].filter(Boolean)
    this.my = []; this.ai = []; this.com = []
    if (animated && all.length) {
      const tx = L.deck.x, tz = L.deck.z
      await Promise.all(all.map((c, i) => this.anim.run(0.38, (k) => {
        c.mesh.position.x += (tx - c.mesh.position.x) * k * 0.35
        c.mesh.position.z += (tz - c.mesh.position.z) * k * 0.35
        c.mesh.scale.setScalar(1 - 0.4 * k)
      }, { delay: i * 0.03, ease: ease.inOutCubic })))
    }
    all.forEach((c) => this.cards.disposeCard(c.mesh))
    ;[this.myBetG, this.aiBetG, this.potG].forEach((g) => this._clear(g))
    this._anchorKey = ''
    this.gr.invalidate()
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
          await Promise.all(batch.map((e, k) => {
            const list = e.to === 'my' ? this.my : this.ai
            const z = e.to === 'my' ? L.myZ : L.aiZ
            return this._dealTo(list, e.index, e.card, { x: this._holeX(e.index), y: 0.012 + CARD.d / 2, z }, e.to === 'my', k * 0.2).then(() => after(e))
          }))
          continue
        }
        if (ev.type === 'community') {
          before(ev)
          await Promise.all(ev.cards.map((c, k) => this._dealTo(this.com, ev.from + k, c, this._comPos(ev.from + k), true, k * 0.18)))
          after(ev); i++; continue
        }
        before(ev)
        await this._one(ev)
        after(ev)
        i++
      }
    } catch (e) {
      if (typeof console !== 'undefined') console.warn('[hd3d] play error', e)
    }
  }

  async _one(ev) {
    switch (ev.type) {
      case 'handStart': await this.clearTable(true); this.renderBank('my', ev.myChips); this.renderBank('ai', ev.aiChips); break
      case 'blind': if (ev.who === 'my') await this._bet('my', ev); else await this._bet('ai', ev); break
      case 'bet': if (ev.amount > 0) await this._bet(ev.who, ev); break
      case 'aiThinking': await this.anim.wait(0.7); break
      case 'aiAction': await this.anim.wait(ev.action === 'raise' ? 0.1 : 0.2); break
      case 'roundEnd': await this._sweep(ev); break
      case 'end': await this._end(ev); break
      default: break
    }
  }

  /** 베팅 칩을 팟으로 모은다 */
  async _sweep(ev) {
    const hasMy = this.myBetG.children.length > 0, hasAi = this.aiBetG.children.length > 0
    if (hasMy || hasAi) this.sound && this.sound.chip()
    await Promise.all([
      hasMy ? this._slide(this.myBetG, { x: this._pot().x + 0.5, z: this._pot().z }, 0.4, 0.4, 0.3) : null,
      hasAi ? this._slide(this.aiBetG, { x: this._pot().x - 0.5, z: this._pot().z }, 0.4, 0.4, 0.3) : null,
    ])
    if (this.dead) return
    this._clear(this.myBetG); this._clear(this.aiBetG)
    this.renderBet('my', 0); this.renderBet('ai', 0)
    this.renderPot(ev.pot)
  }

  async _end(ev) {
    // AI 카드 공개
    for (const [i, c] of this.ai.entries()) { if (c && !c.faceUp) await this._flip(c); void i }
    await this.anim.wait(0.25)
    if (this.dead) return
    // 베팅+팟 → 승자 보관 영역
    const all = [this.myBetG, this.aiBetG, this.potG]
    const merge = new this.THREE.Group()
    this.gr.scene.add(merge)
    const potChips = ev.pot
    this._clear(this.potG); this._clear(this.myBetG); this._clear(this.aiBetG)
    this._stacksInto(merge, potChips, 12)
    merge.position.set(this._pot().x, 0, this._pot().z)
    if (ev.winner === 'ai') this.sound && this.sound.lose()
    else if (ev.winner === 'my') { this.sound && this.sound.win(); this._burst() }
    else this.sound && this.sound.chip()
    const dest = ev.winner === 'ai' ? { x: -2.2, z: L.aiBankZ + 0.2 } : ev.winner === 'my' ? { x: -2.2, z: L.myBankZ - 0.2 } : { x: 0, z: L.myBankZ - 0.6 }
    await this._slide(merge, dest, 0.6, 0.6, 0.4)
    this.gr.scene.remove(merge); this._clear(merge)
    void all
    if (this.dead) return
    this.renderBank('my', ev.myChipsAfter); this.renderBank('ai', ev.aiChipsAfter)
    this._anchorKey = ''
  }

  _burst() {
    const { THREE, gr } = this
    const N = gr.tier === 'low' ? 24 : 64
    const pos = new Float32Array(N * 3), vel = []
    for (let i = 0; i < N; i++) {
      pos[i * 3] = this._pot().x; pos[i * 3 + 1] = 0.3; pos[i * 3 + 2] = this._pot().z
      const a = Math.random() * Math.PI * 2, s = 1.2 + Math.random() * 2.4
      vel.push([Math.cos(a) * s, 1.6 + Math.random() * 2.2, Math.sin(a) * s * 0.7])
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    const mat = new THREE.PointsMaterial({ map: this.sparkTex, size: 0.42, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffd36a })
    const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; gr.scene.add(pts)
    this.anim.run(1.1, (k) => {
      const t = k * 1.1
      for (let i = 0; i < N; i++) { pos[i * 3] = this._pot().x + vel[i][0] * t; pos[i * 3 + 1] = 0.3 + vel[i][1] * t - 4.2 * t * t; pos[i * 3 + 2] = this._pot().z + vel[i][2] * t }
      geo.attributes.position.needsUpdate = true; mat.opacity = 1 - k
      if (k >= 1) { gr.scene.remove(pts); geo.dispose(); mat.dispose() }
    }, { ease: ease.linear })
  }

  /* ───────── DOM 앵커 ───────── */
  updateAnchors() {
    if (!this.onAnchors || !this.gr.size) return
    const { gr } = this
    const ai = projectTo(gr, 0, 0.1, L.aiZ - 1.45), me = projectTo(gr, 0, 0.1, L.myZ + 1.4), pot = this.portrait ? projectTo(gr, this._pot().x + 1.9, 0.4, this._pot().z) : projectTo(gr, this._pot().x, 0.4, this._pot().z - 0.95)
    const key = `${ai.x},${ai.y},${me.x},${me.y},${pot.x},${pot.y},${gr.size.w},${gr.size.h}`
    if (key === this._anchorKey) return
    this._anchorKey = key
    this.onAnchors({ ai, me, pot, w: gr.size.w, h: gr.size.h })
  }

  /* ───────── 초기화/정리 ───────── */
  async resetTo({ myChips, aiChips }) {
    await this.clearTable(false)
    this.renderBank('my', myChips); this.renderBank('ai', aiChips)
  }

  dispose() {
    this.dead = true
    this._detachGestures && this._detachGestures()
    ;[...this.my, ...this.ai, ...this.com].filter(Boolean).forEach((c) => this.cards && this.cards.disposeCard(c.mesh))
    this.my = []; this.ai = []; this.com = []
    ;[this.myBetG, this.aiBetG, this.potG, this.myBankG, this.aiBankG].forEach((g) => g && this._clear(g))
  }
}

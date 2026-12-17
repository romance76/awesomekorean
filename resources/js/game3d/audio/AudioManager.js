/**
 * AudioManager — WebAudio 믹서 (버스/볼륨/음소거 영속, 자산 우선 + 합성음 폴백)
 *
 *  - 버스: master → sfx / ambience. 설정은 localStorage('ak_audio_v1')에 저장(실패해도 동작).
 *  - 사운드 등록: register(name, { url?, synth? }). 버퍼가 로드돼 있으면 버퍼 재생, 아니면 synth() 폴백.
 *  - 기본 합성음은 기존 composables/usePokerSound.js 를 재사용한다 (카드/칩/승/패).
 *  - 자산 파일이 아직 없으므로 지금은 전부 합성음으로 동작한다 [확인됨: 저장소에 오디오 자산 없음].
 */
import { usePokerSound } from '../../composables/usePokerSound.js'

const KEY = 'ak_audio_v1'

export class AudioManager {
  constructor() {
    this.ctx = null
    this.sounds = new Map()    // name → { url, synth, buffer }
    this.settings = { muted: false, master: 0.9, sfx: 1, ambience: 0.5 }
    try { const raw = window.localStorage.getItem(KEY); if (raw) Object.assign(this.settings, JSON.parse(raw)) } catch { /* ignore */ }
    this.buses = null
    this._registerDefaults()
  }

  _registerDefaults() {
    const p = usePokerSound()
    this.register('cardDeal', { synth: () => p.soundDeal() })
    this.register('cardFlip', { synth: () => p.soundCheck() })
    this.register('chip', { synth: () => p.soundBet() })
    this.register('win', { synth: () => p.soundWin() })
    this.register('lose', { synth: () => p.soundLose() })
    this.register('turn', { synth: () => p.soundMyTurn() })
  }

  register(name, { url = null, synth = null } = {}) { this.sounds.set(name, { url, synth, buffer: null }) }

  _ensureCtx() {
    if (this.ctx) return this.ctx
    try {
      const AC = window.AudioContext || window.webkitAudioContext
      if (!AC) return null
      this.ctx = new AC()
      const master = this.ctx.createGain(); master.connect(this.ctx.destination)
      const sfx = this.ctx.createGain(); sfx.connect(master)
      const amb = this.ctx.createGain(); amb.connect(master)
      this.buses = { master, sfx, ambience: amb }
      this._applyGains()
    } catch { this.ctx = null }
    return this.ctx
  }

  _applyGains() {
    if (!this.buses) return
    const s = this.settings
    this.buses.master.gain.value = s.muted ? 0 : s.master
    this.buses.sfx.gain.value = s.sfx
    this.buses.ambience.gain.value = s.ambience
  }

  _save() { try { window.localStorage.setItem(KEY, JSON.stringify(this.settings)) } catch { /* ignore */ } }

  /** 모바일 자동재생 정책: 첫 사용자 제스처에서 호출 */
  resume() { const c = this._ensureCtx(); if (c && c.state === 'suspended') { try { c.resume() } catch { /* ignore */ } } }

  isMuted() { return this.settings.muted }
  setMuted(v) { this.settings.muted = !!v; this._applyGains(); this._save() }
  setVolume(bus, v) { if (bus in this.settings) { this.settings[bus] = Math.max(0, Math.min(1, v)); this._applyGains(); this._save() } }

  /** 등록된 사운드의 파일 자산을 미리 디코드 (실패하면 합성음 유지) */
  async preload(loader, names = [...this.sounds.keys()]) {
    const ctx = this._ensureCtx(); if (!ctx) return { loaded: 0, failed: names.length }
    let loaded = 0, failed = 0
    await Promise.all(names.map(async (n) => {
      const s = this.sounds.get(n)
      if (!s || !s.url) return
      const buf = await loader.audio(ctx, s.url)
      if (buf) { s.buffer = buf; loaded++ } else failed++
    }))
    return { loaded, failed }
  }

  play(name, { bus = 'sfx', volume = 1, rate = 1, delay = 0 } = {}) {
    if (this.settings.muted) return false
    const s = this.sounds.get(name); if (!s) return false
    const ctx = this._ensureCtx(); if (!ctx) return false
    try {
      if (s.buffer) {
        const src = ctx.createBufferSource(); src.buffer = s.buffer; src.playbackRate.value = rate
        const g = ctx.createGain(); g.gain.value = volume
        src.connect(g); g.connect(this.buses[bus] || this.buses.sfx)
        src.start(ctx.currentTime + delay)
        return true
      }
      if (s.synth) { if (delay > 0) setTimeout(() => s.synth(), delay * 1000); else s.synth(); return true }
    } catch { /* ignore */ }
    return false
  }

  dispose() { try { this.ctx && this.ctx.close() } catch { /* ignore */ } this.ctx = null; this.buses = null; this.sounds.clear() }
}

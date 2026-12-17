<template>
  <div class="h9-root" data-testid="hd9-root">
    <header class="h9-head">
      <button class="hbtn" @click="$router.push('/games/casino')" aria-label="뒤로">← 뒤로</button>
      <div class="title">텍사스 홀덤 <span class="tag">9인 테이블</span></div>
      <div class="hright">
        <label class="sel" aria-label="AI 인원">
          <select :value="view.aiCount" :disabled="busy" @change="onAiCount($event.target.value)" data-testid="hd9-ai-count">
            <option v-for="n in 8" :key="n" :value="n">AI {{ n }}명</option>
          </select>
        </label>
        <button class="hbtn icon" :aria-pressed="muted" :aria-label="muted ? '소리 켜기' : '소리 끄기'" @click="toggleMute" data-testid="hd9-mute">{{ muted ? '🔇' : '🔊' }}</button>
        <button class="hbtn" @click="toggleMode" :disabled="mode === 'loading'" data-testid="hd9-mode">{{ mode === '3d' ? '2D' : '3D' }}</button>
      </div>
    </header>

    <main class="h9-stage">
      <div ref="glHost" class="gl" v-show="mode === '3d'" data-testid="hd9-gl"></div>
      <HoldemTable2D v-if="mode === '2d'" :view="view" />
      <HoldemSeatHud v-if="mode === '3d'" :seats="view.seats" :anchors="anchors" :current="view.current" :thinking="view.thinking" :button="view.button"
        :pot="view.pot" :phase="view.phase" :compact="compact" />

      <transition name="pop">
        <div v-if="view.result && view.phase === 'showdown'" class="result" :class="resultClass" role="status" data-testid="hd9-result">
          <span class="r-title">{{ title }}</span>
          <span class="r-sub">{{ sub }}</span>
          <div v-if="names" class="r-names">{{ names }}</div>
        </div>
      </transition>

      <div v-if="mode === 'loading'" class="overlay" data-testid="hd9-loading">9인 테이블을 준비하고 있어요…</div>
      <div v-if="notice" class="notice" role="alert" data-testid="hd9-notice">
        {{ notice }}
        <button v-if="ctxLost && lostTooLong" class="nbtn" @click="switchTo2D('graphics-lost')">2D로 계속하기</button>
      </div>
      <CameraControls v-if="mode === '3d'" :view="camState.view" :dirty="camState.zoomed" :can-zoom-in="camState.zoom > 0.61" :can-zoom-out="camState.zoom < 1.24"
        @zoom="onCamZoom" @view="onCamView" @reset="onCamReset" />
    </main>

    <HoldemTableControls class="h9-controls" :view="view" :busy="busy" :can-start="canStart" :can-act="canAct" :bankrupt="bankrupt"
      @start="onStart" @fold="table.fold()" @call="table.call()" @raise="onRaise" @reset="table.resetAll()" />
    <div class="sr-only" aria-live="polite">{{ liveText }}</div>
  </div>
</template>

<script setup>
/**
 * 텍사스 홀덤 9인 타원 테이블 (연습 모드): 사람 1 + AI 1~8. 실제 포인트·게임포인트·포커 지갑과 무관(지갑/서버 API 호출 없음).
 * three 는 이 페이지에서만 동적 import. WebGL 실패/컨텍스트 장시간 손실 시 2D 폴백.
 */
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import HoldemTableControls from '../../components/holdem/HoldemTableControls.vue'
import HoldemSeatHud from '../../components/holdem/HoldemSeatHud.vue'
import HoldemTable2D from '../../components/holdem/HoldemTable2D.vue'
import CameraControls from '../../components/game3d/CameraControls.vue'
import { useHoldemTable9 } from '../../composables/useHoldemTable9.js'
import { useBlackjackSound } from '../../game3d/audio/blackjackSound.js'

const reducedMotion = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches } catch { return false } })()
const sound = useBlackjackSound()
const table = useHoldemTable9({ reducedMotion })
const { view, busy, canStart, canAct, bankrupt } = table
table.setPresenter(null, sound)

const glHost = ref(null)
const camState = ref({ view: 'table', zoom: 1, zoomed: false })
function syncCam() { if (!scene) return; const c = scene.cameraState(); const o = camState.value; if (c.view !== o.view || c.zoom !== o.zoom || c.zoomed !== o.zoomed) camState.value = c }
function onCamZoom(f) { scene && scene.zoomBy(f); syncCam() }
function onCamView(v) { scene && scene.setView(v); syncCam() }
function onCamReset() { scene && scene.resetCamera(); syncCam() }
const mode = ref('loading')
const notice = ref('')
const anchors = ref(null)
const muted = ref(sound.isMuted())
const ctxLost = ref(false)
const lostTooLong = ref(false)
const liveText = ref('')
const compact = ref(false)
let gr = null, scene = null, alive = true, lostTimer = 0

const fmt = (n) => Number(n || 0).toLocaleString('en-US')
const resultClass = computed(() => { const n = view.result ? view.result.heroNet : 0; return n > 0 ? 'w-my' : n < 0 ? 'w-ai' : 'w-split' })
const title = computed(() => { const n = view.result ? view.result.heroNet : 0; return n > 0 ? '내 승리!' : n < 0 ? '패배' : '무승부' })
const sub = computed(() => { const n = view.result ? view.result.heroNet : 0; return (n > 0 ? '+' : n < 0 ? '−' : '') + fmt(Math.abs(n)) + ' 가상 칩' })
const names = computed(() => {
  const r = view.result; if (!r) return ''
  const w = r.pots && r.pots[0] ? r.pots[0] : null
  if (!r.showdown) return w ? `${view.seats[w.winners[0]].name} — 모두 폴드` : ''
  return w ? `${w.winners.map((i) => view.seats[i].name).join(', ')} · ${w.handName}` : ''
})
watch(() => view.result, (r) => { liveText.value = r ? `${title.value}. ${sub.value}. ${names.value}` : '' })

function teardown3D() {
  clearTimeout(lostTimer)
  try { scene && scene.dispose() } catch { /* ignore */ }
  try { gr && gr.dispose() } catch { /* ignore */ }
  scene = null; gr = null
  table.setPresenter(null, sound)
  anchors.value = null; ctxLost.value = false; lostTooLong.value = false
}

async function init3D() {
  mode.value = 'loading'; notice.value = ''
  try {
    const [{ GameRenderer }, { HoldemTableScene }] = await Promise.all([
      import('../../game3d/core/GameRenderer.js'),
      import('../../game3d/scenes/holdem/HoldemTableScene.js'),
    ])
    if (!alive) return
    gr = await GameRenderer.create(glHost.value, {
      onResize: (w, h) => { compact.value = w / Math.max(1, h) < 1.05 || w < 520; scene && scene.onResize(w, h) },
      onAfterRender: () => { if (scene) { scene.updateAnchors(); syncCam() } },
      onContextChange: ({ lost }) => {
        ctxLost.value = lost; clearTimeout(lostTimer)
        if (lost) {
          lostTooLong.value = false
          notice.value = '그래픽 장치가 일시적으로 중단되었습니다. 복원 중이에요… (게임은 계속 진행됩니다)'
          lostTimer = setTimeout(() => { lostTooLong.value = true }, 4000)
        } else { notice.value = ''; lostTooLong.value = false; scene && scene.onContextRestored() }
      },
    })
    if (!alive) { gr.dispose(); gr = null; return }
    scene = new HoldemTableScene(gr, { sound, onAnchors: (a) => { anchors.value = a } })
    await scene.build()
    if (!alive) { teardown3D(); return }
    table.setPresenter(scene, sound)
    await table.attachScene(scene)
    mode.value = '3d'
    gr.resize()
    if (typeof window !== 'undefined' && window.__GAME3D_DEBUG__) window.__hd9 = { table, gr, scene, view }
  } catch (e) {
    teardown3D()
    switchTo2D(e && e.name === 'WebGLUnavailableError' ? 'no-webgl' : 'init-failed', e)
  }
}

function switchTo2D(reason, err) {
  teardown3D()
  mode.value = '2d'
  notice.value = reason === 'forced' ? '' : (reason === 'no-webgl' || reason === 'init-failed')
    ? '이 기기에서는 3D를 사용할 수 없어 2D 모드로 표시합니다. (규칙·가상 칩은 동일)' : '2D 모드로 전환했습니다. (규칙·가상 칩은 동일)'
  if (err && typeof console !== 'undefined') console.warn('[hd9] fallback:', reason, err && err.message)
  if (typeof window !== 'undefined' && window.__GAME3D_DEBUG__) window.__hd9 = { table, view, mode: '2d', reason }
}

function toggleMode() { if (busy.value) return; if (mode.value === '3d') switchTo2D('forced'); else if (mode.value === '2d') init3D() }
function toggleMute() { muted.value = !muted.value; sound.setMuted(muted.value) }
const onStart = () => { sound.resume(); table.startHand() }
const onRaise = (to) => { sound.resume(); table.raise(to) }
const onAiCount = (v) => table.setAiCount(Number(v))

function onKey(e) {
  if (e.metaKey || e.ctrlKey || e.altKey) return
  const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return
  const k = e.key.toLowerCase()
  if (k === 'f') table.fold()
  else if (k === 'c') table.call()
  else if (k === 'enter' || k === 'n') { sound.resume(); table.startHand() }
}

onMounted(() => {
  window.addEventListener('keydown', onKey)
  const q = new URLSearchParams(location.search)
  if (q.get('mode') === '2d') { switchTo2D('forced'); return }
  init3D()
})
onBeforeUnmount(() => {
  alive = false
  window.removeEventListener('keydown', onKey)
  teardown3D()
  if (typeof window !== 'undefined' && window.__hd9) delete window.__hd9
})
</script>

<style scoped>
.h9-root { position: fixed; inset: 0; z-index: 30; display: flex; flex-direction: column; height: 100dvh; background: radial-gradient(ellipse at 50% 20%, #14221c 0%, #080b0a 70%); color: #f4ecd0; overflow: hidden; -webkit-user-select: none; user-select: none; }
.h9-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: calc(8px + env(safe-area-inset-top)) 12px 8px; background: rgba(0,0,0,.35); border-bottom: 1px solid rgba(240,200,98,.18); flex: none; }
.title { font-weight: 800; white-space: nowrap; }
.tag { font-size: 11px; font-weight: 700; color: #2b1c02; background: linear-gradient(180deg,#f3d57a,#c9962b); padding: 2px 8px; border-radius: 999px; margin-left: 6px; vertical-align: middle; }
.hright { display: flex; gap: 6px; align-items: center; }
.hbtn, .sel select { min-height: 40px; min-width: 40px; padding: 0 12px; border-radius: 12px; border: 1px solid rgba(255,255,255,.14); background: rgba(255,255,255,.07); color: #f4ecd0; font-weight: 700; font-size: 13px; touch-action: manipulation; }
.sel select { padding: 0 8px; appearance: none; text-align: center; } .sel select option { color: #111; }
.hbtn { white-space: nowrap; }
.hbtn:disabled, .sel select:disabled { opacity: .4; }
@media (max-width: 430px) { .tag { display: none; } .hbtn, .sel select { padding: 0 9px; } .hright { gap: 4px; } } .hbtn.icon { padding: 0; font-size: 16px; }
.h9-stage { position: relative; flex: 1 1 0; min-height: 0; }
.gl { position: absolute; inset: 0; }
.result { position: absolute; left: 50%; top: 8px; transform: translate(-50%, 0); display: flex; flex-wrap: wrap; align-items: baseline; justify-content: center; gap: 4px 10px; padding: 6px 18px; border-radius: 16px; width: max-content; max-width: calc(100% - 16px); background: rgba(8,12,10,.86); border: 2px solid #f0c862; box-shadow: 0 10px 40px rgba(0,0,0,.6); pointer-events: none; z-index: 3; }
.r-title { font-size: 22px; font-weight: 900; color: #f0c862; white-space: nowrap; } .r-sub { font-size: 14px; font-weight: 700; white-space: nowrap; }
.w-ai .r-title { color: #ff8d98; } .w-split .r-title { color: #cfd6d2; } .r-names { flex-basis: 100%; font-size: 11.5px; color: #c9c2aa; }
.turn { position: absolute; left: 50%; bottom: 8px; transform: translateX(-50%); padding: 4px 14px; border-radius: 99px; background: rgba(8,12,10,.85); border: 1px solid rgba(255,241,168,.6); font-size: 12px; font-weight: 700; pointer-events: none; }
.pop-enter-active { transition: transform .28s cubic-bezier(.2,1.4,.4,1), opacity .2s; } .pop-leave-active { transition: opacity .15s; }
.pop-enter-from { transform: translate(-50%, 0) scale(.7); opacity: 0; } .pop-leave-to { opacity: 0; }
.overlay { position: absolute; inset: 0; display: grid; place-items: center; font-size: 14px; color: #b9b096; }
.notice { position: absolute; left: 12px; right: 12px; top: 10px; padding: 8px 12px; border-radius: 12px; background: rgba(8,12,10,.86); border: 1px solid rgba(240,200,98,.35); font-size: 12px; text-align: center; z-index: 4; }
.nbtn { margin-left: 8px; min-height: 32px; padding: 0 10px; border-radius: 10px; background: #f0c862; color: #2b1c02; font-weight: 800; border: 0; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
@media (orientation: landscape) and (max-height: 520px) {
  .h9-root { display: grid; grid-template-columns: minmax(0, 1fr) 300px; grid-template-rows: auto minmax(0, 1fr); }
  .h9-head { grid-column: 1 / -1; padding: 4px 10px; } .hbtn, .sel select { min-height: 34px; }
  .h9-stage { grid-column: 1; grid-row: 2; } .h9-controls { grid-column: 2; grid-row: 2; min-height: 0; } .tag { display: none; }
}
@media (prefers-reduced-motion: reduce) { .pop-enter-active, .pop-leave-active { transition: none; } }
</style>

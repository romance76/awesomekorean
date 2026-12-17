<template>
  <div class="hd-root" data-testid="hd-root">
    <header class="hd-head">
      <button class="hbtn" @click="$router.push('/games/casino')" aria-label="뒤로">← 뒤로</button>
      <div class="title">텍사스 홀덤 <span class="tag">3D 연습</span></div>
      <div class="hright">
        <button class="hbtn icon" :aria-pressed="muted" :aria-label="muted ? '소리 켜기' : '소리 끄기'" @click="toggleMute" data-testid="hd-mute">{{ muted ? '🔇' : '🔊' }}</button>
        <button class="hbtn" @click="toggleMode" :disabled="mode === 'loading'" data-testid="hd-mode">{{ mode === '3d' ? '2D' : '3D' }}</button>
      </div>
    </header>

    <main class="hd-stage" ref="stage">
      <div ref="glHost" class="gl" v-show="mode === '3d'" data-testid="hd-gl"></div>
      <Holdem2DTable v-if="mode === '2d'" :view="view" />

      <template v-if="mode === '3d' && anchors">
        <div class="tag-l ai" :style="pos(anchors.ai)" data-testid="hd-ai-label"><small>🤖 AI</small>{{ fmt(view.aiChips) }}<em v-if="view.aiThinking" class="think">생각 중…</em><em v-else-if="view.aiNote" class="note">{{ view.aiNote }}</em></div>
        <div class="tag-l me" :style="pos(anchors.me)" data-testid="hd-me-label"><small>나</small>{{ fmt(view.myChips) }}</div>
        <div v-if="view.pot > 0" class="tag-pot" :style="pos(anchors.pot)" data-testid="hd-pot">POT <b>{{ fmt(view.pot) }}</b></div>
      </template>

      <transition name="pop">
        <div v-if="view.result" class="result" :class="'w-' + view.result.winner" role="status" data-testid="hd-result">
          <div class="r-title">{{ title }}</div>
          <div class="r-sub">{{ sub }}</div>
          <div v-if="names" class="r-names">{{ names }}</div>
        </div>
      </transition>

      <div v-if="mode === 'loading'" class="overlay" data-testid="hd-loading">3D 테이블을 준비하고 있어요…</div>
      <div v-if="notice" class="notice" role="alert" data-testid="hd-notice">
        {{ notice }}
        <button v-if="ctxLost && lostTooLong" class="nbtn" @click="switchTo2D('graphics-lost')">2D로 계속하기</button>
      </div>
    <CameraControls v-if="mode === '3d'" :view="camState.view" :dirty="camState.zoomed" :can-zoom-in="camState.zoom > 0.61" :can-zoom-out="camState.zoom < 1.24"
        @zoom="onCamZoom" @view="onCamView" @reset="onCamReset" />
    </main>

    <HoldemControls class="hd-controls" :view="view" :busy="busy" :can-start="canStart" :can-act="canAct"
      @start="table.startHand()" @fold="table.fold()" @call="table.call()" @raise="onRaise" @reset="table.resetAll()" />
    <div class="sr-only" aria-live="polite">{{ liveText }}</div>
  </div>
</template>

<script setup>
/**
 * 텍사스 홀덤 3D 연습 모드 (vs AI, 헤즈업) — 실제 포인트·게임포인트·포커 지갑과 무관, 지갑/서버 API 호출 없음.
 * three 는 이 페이지가 열릴 때 동적 import. WebGL 실패/컨텍스트 장시간 손실 시 2D 폴백.
 */
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import Holdem2DTable from '../../components/holdem/Holdem2DTable.vue'
import CameraControls from '../../components/game3d/CameraControls.vue'
import HoldemControls from '../../components/holdem/HoldemControls.vue'
import { useHoldemTable } from '../../composables/useHoldemTable.js'
import { useBlackjackSound } from '../../game3d/audio/blackjackSound.js'

const reducedMotion = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches } catch { return false } })()
const sound = useBlackjackSound() // 공용 사운드 래퍼(카드/칩/승패 + 음소거)
const table = useHoldemTable({ reducedMotion })
const { view, busy, canStart, canAct } = table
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
let gr = null, scene = null, alive = true, lostTimer = 0

const fmt = (n) => Number(n || 0).toLocaleString('en-US')
const pos = (a) => ({ left: a.x + 'px', top: a.y + 'px' })
const title = computed(() => ({ my: '내 승리!', ai: 'AI 승리', split: '무승부' }[view.result?.winner] || ''))
const sub = computed(() => {
  const r = view.result; if (!r) return ''
  if (r.winner === 'split') return '팟을 나눕니다'
  const d = r.delta
  return (d > 0 ? '+' : d < 0 ? '−' : '') + fmt(Math.abs(d)) + ' 가상 칩'
})
const names = computed(() => {
  const r = view.result; if (!r) return ''
  if (r.kind === 'fold') return r.winner === 'ai' ? '내가 폴드' : 'AI 폴드'
  return `나: ${r.myHandName} · AI: ${r.aiHandName}`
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
    const [{ GameRenderer }, { HoldemScene }] = await Promise.all([
      import('../../game3d/core/GameRenderer.js'),
      import('../../game3d/scenes/holdem/HoldemScene.js'),
    ])
    if (!alive) return
    gr = await GameRenderer.create(glHost.value, {
      onResize: (w, h) => scene && scene.onResize(w, h),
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
    scene = new HoldemScene(gr, { sound, onAnchors: (a) => { anchors.value = a } })
    await scene.build()
    if (!alive) { teardown3D(); return }
    table.setPresenter(scene, sound)
    await table.attachScene(scene)
    mode.value = '3d'
    gr.resize()
    if (typeof window !== 'undefined' && window.__GAME3D_DEBUG__) window.__hd = { table, gr, scene, view }
  } catch (e) {
    teardown3D()
    switchTo2D(e && e.name === 'WebGLUnavailableError' ? 'no-webgl' : 'init-failed', e)
  }
}

function switchTo2D(reason, err) {
  teardown3D()
  mode.value = '2d'
  notice.value = reason === 'forced' ? '' : (reason === 'no-webgl' || reason === 'init-failed')
    ? '이 기기에서는 3D를 사용할 수 없어 2D 모드로 표시합니다. (규칙·가상 칩은 동일)'
    : '2D 모드로 전환했습니다. (규칙·가상 칩은 동일)'
  if (err && typeof console !== 'undefined') console.warn('[hd3d] fallback:', reason, err && err.message)
  if (typeof window !== 'undefined' && window.__GAME3D_DEBUG__) window.__hd = { table, view, mode: '2d', reason }
}

function toggleMode() { if (busy.value) return; if (mode.value === '3d') switchTo2D('forced'); else if (mode.value === '2d') init3D() }
function toggleMute() { muted.value = !muted.value; sound.setMuted(muted.value) }
function onRaise(amount) { sound.resume(); table.raise(amount) }

function onKey(e) {
  if (e.metaKey || e.ctrlKey || e.altKey) return
  const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return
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
  if (typeof window !== 'undefined' && window.__hd) delete window.__hd
})
</script>

<style scoped>
.hd-root { position: fixed; inset: 0; z-index: 30; display: flex; flex-direction: column; height: 100dvh; background: radial-gradient(ellipse at 50% 20%, #14221c 0%, #080b0a 70%); color: #f4ecd0; overflow: hidden; -webkit-user-select: none; user-select: none; }
.hd-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: calc(8px + env(safe-area-inset-top)) 12px 8px; background: rgba(0,0,0,.35); border-bottom: 1px solid rgba(240,200,98,.18); flex: none; }
.title { font-weight: 800; letter-spacing: .02em; }
.tag { font-size: 11px; font-weight: 700; color: #2b1c02; background: linear-gradient(180deg,#f3d57a,#c9962b); padding: 2px 8px; border-radius: 999px; margin-left: 6px; vertical-align: middle; }
.hright { display: flex; gap: 6px; }
.hbtn { min-height: 40px; min-width: 40px; padding: 0 12px; border-radius: 12px; border: 1px solid rgba(255,255,255,.14); background: rgba(255,255,255,.07); color: #f4ecd0; font-weight: 700; font-size: 13px; touch-action: manipulation; }
.hbtn:disabled { opacity: .4; } .hbtn.icon { padding: 0; font-size: 16px; }
.hd-stage { position: relative; flex: 1 1 0; min-height: 0; }
.gl { position: absolute; inset: 0; }
.tag-l { position: absolute; transform: translate(-50%, -50%); min-width: 64px; padding: 5px 10px; border-radius: 12px; background: rgba(8,12,10,.78); border: 1px solid rgba(240,200,98,.4); font-weight: 800; font-size: 16px; text-align: center; font-variant-numeric: tabular-nums; pointer-events: none; line-height: 1.1; }
.tag-l small { display: block; font-size: 10px; font-weight: 600; color: #b9b096; letter-spacing: .05em; }
.tag-l .think, .tag-l .note { display: block; font-style: normal; font-size: 10px; font-weight: 700; color: #f0c862; margin-top: 2px; }
.tag-l.ai { border-color: rgba(239,68,68,.5); } .tag-l.me { border-color: rgba(34,197,94,.5); }
.tag-pot { position: absolute; transform: translate(-50%, -50%); padding: 3px 12px; border-radius: 99px; background: rgba(8,12,10,.78); border: 1px solid rgba(240,200,98,.45); font-size: 12px; font-weight: 700; color: #cdbf95; pointer-events: none; }
.tag-pot b { color: #f0c862; font-size: 15px; margin-left: 4px; }
.result { position: absolute; left: 50%; top: 8px; transform: translate(-50%, 0); text-align: center; padding: 7px 18px; border-radius: 16px; background: rgba(8,12,10,.86); border: 2px solid #f0c862; box-shadow: 0 10px 40px rgba(0,0,0,.6); pointer-events: none; max-width: 92%; }
.r-title { display: inline; font-size: 22px; font-weight: 900; color: #f0c862; } .r-sub { display: inline; margin-left: 10px; font-size: 14px; font-weight: 700; } .r-names { margin-top: 2px; font-size: 11.5px; color: #c9c2aa; }
.w-ai .r-title { color: #ff8d98; } .w-split .r-title { color: #cfd6d2; }
.pop-enter-active { transition: transform .28s cubic-bezier(.2,1.4,.4,1), opacity .2s; } .pop-leave-active { transition: opacity .15s; }
.pop-enter-from { transform: translate(-50%, 0) scale(.7); opacity: 0; } .pop-leave-to { opacity: 0; }
.overlay { position: absolute; inset: 0; display: grid; place-items: center; font-size: 14px; color: #b9b096; }
.notice { position: absolute; left: 12px; right: 12px; top: 10px; padding: 8px 12px; border-radius: 12px; background: rgba(8,12,10,.86); border: 1px solid rgba(240,200,98,.35); font-size: 12px; text-align: center; z-index: 3; }
.nbtn { margin-left: 8px; min-height: 32px; padding: 0 10px; border-radius: 10px; background: #f0c862; color: #2b1c02; font-weight: 800; border: 0; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
/* 작은 화면(폰): 이름표를 한 줄로 낮춰 카드 위를 덜 가린다 */
@media (max-width: 600px), (max-height: 520px) {
  .tag-l { min-width: 0; padding: 3px 9px; font-size: 14px; white-space: nowrap; border-radius: 10px; }
  .tag-l small { display: inline; margin-right: 5px; font-size: 10px; }
  .tag-l .think, .tag-l .note { display: inline; margin: 0 0 0 6px; }
}
@media (orientation: landscape) and (max-height: 520px) {
  .hd-root { display: grid; grid-template-columns: minmax(0, 1fr) 300px; grid-template-rows: auto minmax(0, 1fr); }
  .hd-head { grid-column: 1 / -1; padding: 4px 10px; } .hbtn { min-height: 34px; }
  .hd-stage { grid-column: 1; grid-row: 2; } .hd-controls { grid-column: 2; grid-row: 2; min-height: 0; } .tag { display: none; }
  .tag-l { font-size: 13px; min-width: 52px; padding: 3px 7px; }
}
@media (prefers-reduced-motion: reduce) { .pop-enter-active, .pop-leave-active { transition: none; } }
</style>

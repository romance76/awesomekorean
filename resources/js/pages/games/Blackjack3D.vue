<template>
  <div class="bj-root" data-testid="bj-root">
    <header class="bj-head">
      <button class="hbtn" @click="$router.push('/games/casino')" aria-label="뒤로">← 뒤로</button>
      <div class="title">블랙잭 <span class="tag">3D 연습</span></div>
      <div class="hright">
        <button class="hbtn icon" :aria-pressed="muted" :aria-label="muted ? '소리 켜기' : '소리 끄기'" @click="toggleMute" data-testid="bj-mute">{{ muted ? '🔇' : '🔊' }}</button>
        <button class="hbtn" @click="toggleMode" :disabled="mode === 'loading'" data-testid="bj-mode">{{ mode === '3d' ? '2D' : '3D' }}</button>
      </div>
    </header>

    <main class="bj-stage" ref="stage">
      <div ref="glHost" class="gl" v-show="mode === '3d'" data-testid="bj-gl"></div>
      <Blackjack2DTable v-if="mode === '2d'" :view="view" :player-score="playerScore" :dealer-score="dealerScore" />

      <!-- 점수 배지 (3D 화면 좌표에 붙임) -->
      <template v-if="mode === '3d' && anchors">
        <div v-if="view.dealer.length" class="score" :style="pos(anchors.dealer)" data-testid="bj-dealer-score"><small>딜러</small>{{ dealerScore }}</div>
        <div v-if="view.player.length" class="score me" :class="{ bust: playerScore > 21 }" :style="pos(anchors.player)" data-testid="bj-player-score"><small>나</small>{{ playerScore }}</div>
      </template>

      <!-- 결과 -->
      <transition name="pop">
        <div v-if="view.result" class="result" :class="'r-' + view.result" role="status" data-testid="bj-result">
          <div class="r-title">{{ RESULT[view.result].t }}</div>
          <div class="r-sub">{{ deltaText }}</div>
        </div>
      </transition>

      <div v-if="mode === 'loading'" class="overlay" data-testid="bj-loading">3D 테이블을 준비하고 있어요…</div>
      <div v-if="notice" class="notice" role="alert" data-testid="bj-notice">
        {{ notice }}
        <button v-if="ctxLost && lostTooLong" class="nbtn" @click="switchTo2D('graphics-lost')">2D로 계속하기</button>
      </div>
    <CameraControls v-if="mode === '3d'" :view="camState.view" :dirty="camState.zoomed" :can-zoom-in="camState.zoom > 0.61" :can-zoom-out="camState.zoom < 1.24"
        @zoom="onCamZoom" @view="onCamView" @reset="onCamReset" />
    </main>

    <BlackjackControls class="bj-controls" :view="view" :busy="busy" :available="available" :can-deal="canDeal" :can-act="canAct"
      :can-double="canDouble" :bankrupt="bankrupt"
      @chip="onChip" @clear="clearBet" @deal="deal" @hit="hit" @stand="stand" @double="doubleDown"
      @next="nextRound" @reset="resetPractice" />

    <div class="sr-only" aria-live="polite">{{ liveText }}</div>
  </div>
</template>

<script setup>
/**
 * 블랙잭 3D 연습 모드 페이지 (실제 포인트·게임포인트·포커 지갑과 무관 — 지갑/서버 API 호출 없음).
 *  - 3D 엔진(three 포함)은 이 페이지가 열릴 때 동적 import 되어 별도 청크로만 로드된다.
 *  - WebGL 초기화 실패 / 컨텍스트 장시간 손실 시 2D 폴백(같은 규칙·같은 가상 칩)으로 전환한다.
 */
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import Blackjack2DTable from '../../components/blackjack/Blackjack2DTable.vue'
import BlackjackControls from '../../components/blackjack/BlackjackControls.vue'
import CameraControls from '../../components/game3d/CameraControls.vue'
import { useBlackjackTable } from '../../composables/useBlackjackTable.js'
import { useBlackjackSound } from '../../game3d/audio/blackjackSound.js'

const RESULT = {
  blackjack: { t: '블랙잭!' }, win: { t: '승리' }, push: { t: '무승부' }, lose: { t: '패배' }, bust: { t: '버스트' },
}

const reducedMotion = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches } catch { return false } })()
const sound = useBlackjackSound()
const table = useBlackjackTable({ reducedMotion })
const { view, busy, available, playerScore, dealerScore, canDeal, canAct, canDouble, bankrupt } = table
table.setPresenter(null, sound)

const stage = ref(null)
const glHost = ref(null)
const camState = ref({ view: 'table', zoom: 1, zoomed: false })
function syncCam() { if (!scene) return; const c = scene.cameraState(); const o = camState.value; if (c.view !== o.view || c.zoom !== o.zoom || c.zoomed !== o.zoomed) camState.value = c }
function onCamZoom(f) { scene && scene.zoomBy(f); syncCam() }
function onCamView(v) { scene && scene.setView(v); syncCam() }
function onCamReset() { scene && scene.resetCamera(); syncCam() }
const mode = ref('loading') // loading | 3d | 2d
const notice = ref('')
const anchors = ref(null)
const muted = ref(sound.isMuted())
const ctxLost = ref(false)
const lostTooLong = ref(false)
const liveText = ref('')

let gr = null
let scene = null
let alive = true
let lostTimer = 0

const pos = (a) => ({ left: a.x + 'px', top: a.y + 'px' })
const deltaText = computed(() => {
  const d = view.delta
  if (view.result === 'push') return '베팅 반환'
  return (d > 0 ? '+' : d < 0 ? '−' : '') + Math.abs(d).toLocaleString('en-US') + ' 가상 칩'
})

function teardown3D() {
  clearTimeout(lostTimer)
  try { scene && scene.dispose() } catch { /* ignore */ }
  try { gr && gr.dispose() } catch { /* ignore */ }
  scene = null; gr = null
  table.setPresenter(null, sound)
  anchors.value = null
  ctxLost.value = false; lostTooLong.value = false
}

async function init3D() {
  mode.value = 'loading'
  notice.value = ''
  try {
    // three 를 포함한 3D 엔진은 여기서 처음 로드된다 (다른 페이지 번들에는 포함되지 않음)
    const [{ GameRenderer }, { BlackjackScene }] = await Promise.all([
      import('../../game3d/core/GameRenderer.js'),
      import('../../game3d/scenes/blackjack/BlackjackScene.js'),
    ])
    if (!alive) return
    gr = await GameRenderer.create(glHost.value, {
      onResize: (w, h) => scene && scene.onResize(w, h),
      onAfterRender: () => { if (scene) { scene.updateAnchors(); syncCam() } },
      onContextChange: ({ lost }) => {
        ctxLost.value = lost
        clearTimeout(lostTimer)
        if (lost) {
          lostTooLong.value = false
          notice.value = '그래픽 장치가 일시적으로 중단되었습니다. 복원 중이에요… (게임은 계속 진행됩니다)'
          lostTimer = setTimeout(() => { lostTooLong.value = true }, 4000)
        } else {
          notice.value = ''; lostTooLong.value = false
          scene && scene.onContextRestored()
        }
      },
    })
    if (!alive) { gr.dispose(); gr = null; return }
    scene = new BlackjackScene(gr, { sound, onAnchors: (a) => { anchors.value = a } })
    await scene.build()
    if (!alive) { teardown3D(); return }
    table.setPresenter(scene, sound)
    await table.attachScene(scene)
    mode.value = '3d'
    gr.resize()
    if (typeof window !== 'undefined' && window.__GAME3D_DEBUG__) {
      window.__bj = { table, gr, scene, view }
    }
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
  if (err && typeof console !== 'undefined') console.warn('[bj3d] fallback:', reason, err && err.message)
  if (typeof window !== 'undefined' && window.__GAME3D_DEBUG__) window.__bj = { table, view, mode: '2d', reason }
}

function toggleMode() {
  if (busy.value) return
  if (mode.value === '3d') switchTo2D('forced')
  else if (mode.value === '2d') init3D()
}

function toggleMute() { muted.value = !muted.value; sound.setMuted(muted.value) }

/* 입력 → 컨트롤러 (결과는 엔진이 즉시 확정, 3D 는 재생만 한다) */
const onChip = (v) => { sound.resume(); table.addChip(v) }
const clearBet = () => table.clearBet()
const deal = () => { sound.resume(); table.deal() }
const hit = () => table.hit()
const stand = () => table.stand()
const doubleDown = () => table.doubleDown()
const nextRound = () => table.nextRound()
const resetPractice = () => table.resetPractice()

function onKey(e) {
  if (e.metaKey || e.ctrlKey || e.altKey) return
  const t = e.target
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return
  const k = e.key.toLowerCase()
  if (k === 'h') hit()
  else if (k === 's') stand()
  else if (k === 'd') doubleDown()
  else if (k === 'enter' && view.phase === 'betting') deal()
  else if (k === 'n' && view.phase === 'done') nextRound()
}

import { watch } from 'vue'
watch(() => view.result, (r) => {
  liveText.value = r ? `${RESULT[r].t}. ${deltaText.value}. 가상 칩 ${view.chips.toLocaleString('en-US')}` : ''
})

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
  if (typeof window !== 'undefined' && window.__bj) delete window.__bj
})
</script>

<style scoped>
.bj-root { position: fixed; inset: 0; z-index: 30; display: flex; flex-direction: column; height: 100dvh; background: radial-gradient(ellipse at 50% 20%, #14221c 0%, #080b0a 70%); color: #f4ecd0; overflow: hidden; -webkit-user-select: none; user-select: none; }
.bj-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: calc(8px + env(safe-area-inset-top)) 12px 8px; background: rgba(0,0,0,.35); border-bottom: 1px solid rgba(240,200,98,.18); flex: none; }
.title { font-weight: 800; letter-spacing: .02em; }
.tag { font-size: 11px; font-weight: 700; color: #2b1c02; background: linear-gradient(180deg,#f3d57a,#c9962b); padding: 2px 8px; border-radius: 999px; margin-left: 6px; vertical-align: middle; }
.hright { display: flex; gap: 6px; }
.hbtn { min-height: 40px; min-width: 40px; padding: 0 12px; border-radius: 12px; border: 1px solid rgba(255,255,255,.14); background: rgba(255,255,255,.07); color: #f4ecd0; font-weight: 700; font-size: 13px; touch-action: manipulation; }
.hbtn:disabled { opacity: .4; }
.hbtn.icon { padding: 0; font-size: 16px; }
.bj-stage { position: relative; flex: 1 1 0; min-height: 0; }
.gl { position: absolute; inset: 0; }
.score { position: absolute; transform: translate(-100%, -50%); min-width: 44px; padding: 5px 10px; border-radius: 12px; background: rgba(8,12,10,.78); border: 1px solid rgba(240,200,98,.45); font-weight: 800; font-size: 20px; text-align: center; font-variant-numeric: tabular-nums; pointer-events: none; line-height: 1.05; box-shadow: 0 4px 12px rgba(0,0,0,.4); }
.score small { display: block; font-size: 10px; font-weight: 600; color: #b9b096; letter-spacing: .06em; }
.score.bust { background: rgba(163,32,47,.85); border-color: #ff8d98; }
.result { position: absolute; left: 50%; top: 9%; transform: translate(-50%, 0); text-align: center; padding: 14px 26px; border-radius: 18px; background: rgba(8,12,10,.82); border: 2px solid #f0c862; box-shadow: 0 10px 40px rgba(0,0,0,.6); pointer-events: none; }
.r-title { font-size: 30px; font-weight: 900; color: #f0c862; }
.r-sub { margin-top: 2px; font-size: 15px; font-weight: 700; color: #f4ecd0; }
.r-lose .r-title, .r-bust .r-title { color: #ff8d98; }
.r-push .r-title { color: #cfd6d2; }
.pop-enter-active { transition: transform .28s cubic-bezier(.2,1.4,.4,1), opacity .2s; }
.pop-leave-active { transition: opacity .15s; }
.pop-enter-from { transform: translate(-50%, 0) scale(.7); opacity: 0; }
.pop-leave-to { opacity: 0; }
.overlay { position: absolute; inset: 0; display: grid; place-items: center; font-size: 14px; color: #b9b096; }
.notice { position: absolute; left: 12px; right: 12px; top: 10px; padding: 8px 12px; border-radius: 12px; background: rgba(8,12,10,.86); border: 1px solid rgba(240,200,98,.35); font-size: 12px; text-align: center; }
.nbtn { margin-left: 8px; min-height: 32px; padding: 0 10px; border-radius: 10px; background: #f0c862; color: #2b1c02; font-weight: 800; border: 0; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
@media (orientation: landscape) and (max-height: 520px) {
  .bj-root { display: grid; grid-template-columns: minmax(0, 1fr) 300px; grid-template-rows: auto minmax(0, 1fr); }
  .bj-head { grid-column: 1 / -1; padding: 4px 10px; }
  .hbtn { min-height: 34px; }
  .bj-stage { grid-column: 1; grid-row: 2; }
  .bj-controls { grid-column: 2; grid-row: 2; min-height: 0; }
  .tag { display: none; }
}
@media (prefers-reduced-motion: reduce) { .pop-enter-active, .pop-leave-active { transition: none; } }
</style>

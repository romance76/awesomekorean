<template>
  <div class="h9-root" data-testid="hd9-root" :style="kbStyle">
    <header class="h9-head">
      <div class="hl">
        <button class="hbtn back" @click="$router.push('/games/casino')" aria-label="나가기"><span aria-hidden="true">←</span><span class="bt"> 나가기</span></button>
        <span class="lvl" title="연습 테이블">PRACTICE</span>
        <span class="blinds">{{ fmt(blinds.small) }}/{{ fmt(blinds.big) }}</span>
        <span class="hno" v-if="handNum">핸드 #{{ handNum }}</span>
      </div>
      <div class="title">텍사스 홀덤 <span class="tag">9인 테이블</span></div>
      <div class="hright">
        <button class="hbtn narrow-only" :class="{ on: sheet === 'coach' }" @click="toggleSheet('coach')" data-testid="hd9-sheet-coach">코칭</button>
        <button class="hbtn narrow-only" :class="{ on: sheet === 'chat' }" @click="toggleSheet('chat')" data-testid="hd9-sheet-chat">💬</button>
        <label class="sel" aria-label="AI 인원">
          <select :value="view.aiCount" :disabled="busy" @change="onAiCount($event.target.value)" data-testid="hd9-ai-count">
            <option v-for="n in 8" :key="n" :value="n">AI {{ n }}명</option>
          </select>
        </label>
        <button class="hbtn icon" :aria-pressed="muted" :aria-label="muted ? '소리 켜기' : '소리 끄기'" @click="toggleMute" data-testid="hd9-mute">{{ muted ? '🔇' : '🔊' }}</button>
        <button class="hbtn" @click="toggleMode" :disabled="mode === 'loading'" data-testid="hd9-mode">{{ mode === '3d' ? '2D' : '3D' }}</button>
      </div>
    </header>

    <div class="h9-body">
      <aside class="side coach" :class="{ show: sheet === 'coach' }" aria-label="코칭">
        <button class="sheet-x" @click="sheet = ''" aria-label="닫기">✕</button>
        <HoldemCoachPanel :coach="coach" :fold-reveals="foldReveals" />
      </aside>

      <section class="h9-center">
        <main class="h9-stage">
          <div ref="glHost" class="gl" v-show="mode === '3d'" data-testid="hd9-gl"></div>
          <HoldemTable2D v-if="mode === '2d'" :view="view" />
          <img v-if="mode === '3d' && dealerStyle" class="dealer" :src="dealerSrc" alt="" aria-hidden="true" decoding="async" :style="dealerStyle" @error="onDealerError" data-testid="hd9-dealer" />
          <HoldemTurnTimer v-if="timer.running.value && timerStyle" class="turn-timer" :style="timerStyle" :remaining="timer.remaining.value" :frac="timer.frac.value" :level="timer.level.value" label="나" />
          <HoldemSeatHud v-if="mode === '3d'" :seats="view.seats" :anchors="anchors" :current="view.current" :thinking="view.thinking" :button="view.button"
            :pot="view.pot" :phase="view.phase" :compact="compact" :tiny="tiny" :timer="heroTimer" :personas="personas" :labels="labels" :bubbles="chat.state.bubbles" />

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
      </section>

      <aside class="side chat" :class="{ show: sheet === 'chat' }" aria-label="채팅">
        <button class="sheet-x" @click="sheet = ''" aria-label="닫기">✕</button>
        <HoldemChatPanel :messages="chat.state.messages" :muted="chat.state.muted" :hand-num="handNum" :players="playerCount" :my-stack="view.seats[0].chips" :profit="profit" :blinds="blinds"
          @send="table.sendChat" @mute="chat.setMuted" />
      </aside>
    </div>
    <div v-if="sheet" class="scrim" @click="sheet = ''"></div>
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
import HoldemCoachPanel from '../../components/holdem/HoldemCoachPanel.vue'
import HoldemChatPanel from '../../components/holdem/HoldemChatPanel.vue'
import HoldemTurnTimer from '../../components/holdem/HoldemTurnTimer.vue'
import { useTurnTimer } from '../../composables/useTurnTimer.js'
import { useKeyboardViewport } from '../../composables/useKeyboardViewport.js'
import CameraControls from '../../components/game3d/CameraControls.vue'
import { useHoldemTable9 } from '../../composables/useHoldemTable9.js'
import { useBlackjackSound } from '../../game3d/audio/blackjackSound.js'
import { TABLE_BLINDS } from '../../games/holdem/engineTable.js'

const reducedMotion = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches } catch { return false } })()
const sound = useBlackjackSound()
const table = useHoldemTable9({ reducedMotion })
const { view, busy, canStart, canAct, bankrupt, personas, labels, coach, foldReveals, handNum, profit, chat } = table
const blinds = { small: TABLE_BLINDS.small, big: TABLE_BLINDS.big }
const playerCount = computed(() => view.seats.filter((s) => s.kind !== 'empty').length)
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
const tiny = ref(false) // 가로 폰처럼 스테이지 높이가 매우 낮을 때: 좌석 HUD 를 더 작게
const sheet = ref('') // 좁은 화면: 코칭/채팅 시트 ('coach'|'chat'|'')
const toggleSheet = (k) => { sheet.value = sheet.value === k ? '' : k }
const dealerSrc = ref('/images/dealer-sm.webp')
const onDealerError = () => { dealerSrc.value = '/images/dealer.png' }
// 딜러 그림: 뒤쪽 레일 중앙 위에 서 있다. 위쪽 공간이 모자라면 그림을 줄이고, 너무 작아지면(세로 화면 등) 그리지 않는다.
const dealerGeo = computed(() => {
  const d = anchors.value && anchors.value.dealer
  if (!d || compact.value || mode.value !== '3d') return null
  const w = Math.min(230, d.tw * 0.16, (d.y - 4) / 0.955)
  return w < 70 ? null : { x: d.x, y: d.y, w, sw: anchors.value.w }
})
const dealerStyle = computed(() => { const g = dealerGeo.value; return g ? { left: g.x + 'px', top: g.y + 'px', width: g.w + 'px', transform: 'translate(-50%, -98%)' } : null })
// 15초 턴 타이머(표시 전용 — 시간이 끝나도 자동 행동 없음). 딜러 오른쪽 옆에 놓고, 딜러가 없으면 화면 위 가운데
const timer = useTurnTimer(canAct, 15)
// 딜러가 안 보이는 화면(폰 등)에서는 내 아바타 둘레의 링으로 표시(다른 UI 와 겹치지 않음)
const heroTimer = computed(() => (timer.running.value && !timerStyle.value ? { remaining: timer.remaining.value, frac: timer.frac.value, level: timer.level.value } : null))
// 채팅 입력 시 모바일 키보드가 올라오면 보이는 영역에 맞춘다 (어두운 화면이라 컴포저블의 흰색 채움을 어둡게 바꿈)
const kb = useKeyboardViewport(() => sheet.value === 'chat')
const kbStyle = computed(() => (kb.style.value ? kb.style.value.replace('#fff', '#080c14') : ''))
const timerStyle = computed(() => {
  const g = dealerGeo.value
  if (!g) return null
  const left = Math.min(g.x + g.w * 0.62 + 14, g.sw - 64)
  return { left: left + 'px', top: (g.y - g.w * 0.975 * 0.55) + 'px', transform: 'translateY(-50%)' }
})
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
      onResize: (w, h) => { compact.value = w / Math.max(1, h) < 1.05 || w < 520; tiny.value = h < 380 && w > h; scene && scene.onResize(w, h) },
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
.h9-root { position: fixed; inset: 0; z-index: 30; display: flex; flex-direction: column; height: 100dvh; background: linear-gradient(180deg, #0a0f1a 0%, #0e1525 55%, #0b1018 100%); color: #e8ecf6; overflow: hidden; -webkit-user-select: none; user-select: none; font-family: 'Noto Sans KR', 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif; }
.h9-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: calc(6px + env(safe-area-inset-top)) 10px 6px; background: linear-gradient(180deg, #0a1628, #0d1f38); border-bottom: 2px solid rgba(30,58,138,.6); flex: none; }
.hl { display: flex; align-items: center; gap: 8px; min-width: 0; }
.lvl { padding: 2px 8px; border-radius: 4px; background: #b91c1c; color: #fff; font-size: 11px; font-weight: 800; letter-spacing: .08em; }
.blinds { color: #60a5fa; font-size: 14px; font-weight: 800; font-family: ui-monospace, Menlo, Consolas, monospace; } .hno { font-size: 12px; color: #9aa6bd; white-space: nowrap; }
.title { font-weight: 800; white-space: nowrap; }
.tag { font-size: 11px; font-weight: 700; color: #2b1c02; background: linear-gradient(180deg,#f3d57a,#c9962b); padding: 2px 8px; border-radius: 999px; margin-left: 6px; vertical-align: middle; }
.hright { display: flex; gap: 6px; align-items: center; }
.hbtn, .sel select { min-height: 38px; min-width: 38px; padding: 0 12px; border-radius: 8px; border: 1px solid rgba(255,255,255,.14); background: rgba(255,255,255,.07); color: #e8ecf6; font-weight: 700; font-size: 13px; touch-action: manipulation; }
.hbtn.on { background: #2563eb; border-color: #3b82f6; }
.sel select { padding: 0 8px; appearance: none; text-align: center; } .sel select option { color: #111; }
.hbtn { white-space: nowrap; }
.hbtn:disabled, .sel select:disabled { opacity: .4; }
.hbtn.icon { padding: 0; font-size: 16px; }
.narrow-only { display: none; }
.hbtn.back .bt { margin-left: 3px; }
.h9-body { flex: 1 1 0; min-height: 0; display: flex; }
.h9-center { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; min-height: 0; }
.side { display: none; position: relative; background: #080c14; border: 0 solid rgba(255,255,255,.06); }
.sheet-x { display: none; }
.scrim { display: none; }
@media (min-width: 1100px) and (min-height: 560px) {
  .side { display: block; flex: none; } .side.coach { width: 208px; border-right-width: 1px; } .side.chat { width: 236px; border-left-width: 1px; }
}
@media (max-width: 1099px), (max-height: 559px) {
  .narrow-only { display: inline-flex; align-items: center; justify-content: center; }
  .side.show { display: block; position: absolute; left: 0; right: 0; bottom: 0; height: min(62dvh, 460px); z-index: 60; border-top: 1px solid rgba(96,165,250,.45); border-radius: 14px 14px 0 0; box-shadow: 0 -12px 40px rgba(0,0,0,.6); padding-top: 30px; box-sizing: border-box; }
  .sheet-x { display: grid; place-items: center; position: absolute; right: 6px; top: 2px; width: 34px; height: 30px; border: 0; background: none; color: #cbd5e6; font-size: 16px; z-index: 2; }
  .scrim { display: block; position: absolute; inset: 0; background: rgba(0,0,0,.35); z-index: 55; }
}
.h9-stage { position: relative; flex: 1 1 0; min-height: 0; overflow: hidden; }
.gl { position: absolute; inset: 0; }
.turn-timer { position: absolute; z-index: 4; }
.dealer { position: absolute; z-index: 1; height: auto; pointer-events: none; filter: drop-shadow(0 8px 20px rgba(0,0,0,.75)); -webkit-user-drag: none; }
.result { position: absolute; left: 50%; top: 8px; transform: translate(-50%, 0); display: flex; flex-wrap: wrap; align-items: baseline; justify-content: center; gap: 4px 10px; padding: 6px 18px; border-radius: 14px; width: max-content; max-width: calc(100% - 16px); background: rgba(6,10,18,.88); border: 2px solid #f0c862; box-shadow: 0 10px 40px rgba(0,0,0,.6); pointer-events: none; z-index: 3; }
.r-title { font-size: 22px; font-weight: 900; color: #f0c862; white-space: nowrap; } .r-sub { font-size: 14px; font-weight: 700; white-space: nowrap; }
.w-ai .r-title { color: #ff8d98; } .w-split .r-title { color: #cfd6d2; } .r-names { flex-basis: 100%; font-size: 11.5px; color: #b6bfd2; }
.pop-enter-active { transition: transform .28s cubic-bezier(.2,1.4,.4,1), opacity .2s; } .pop-leave-active { transition: opacity .15s; }
.pop-enter-from { transform: translate(-50%, 0) scale(.7); opacity: 0; } .pop-leave-to { opacity: 0; }
.overlay { position: absolute; inset: 0; display: grid; place-items: center; font-size: 14px; color: #9aa6bd; }
.notice { position: absolute; left: 12px; right: 12px; top: 10px; padding: 8px 12px; border-radius: 12px; background: rgba(6,10,18,.88); border: 1px solid rgba(240,200,98,.35); font-size: 12px; text-align: center; z-index: 4; }
.nbtn { margin-left: 8px; min-height: 32px; padding: 0 10px; border-radius: 10px; background: #f0c862; color: #2b1c02; font-weight: 800; border: 0; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
@media (max-width: 760px) { .title { display: none; } .hno { display: none; } .hl { gap: 6px; } }
@media (max-width: 430px) { .tag { display: none; } .hbtn, .sel select { padding: 0 9px; } .hright { gap: 4px; } .lvl, .blinds { display: none; } .hbtn.back .bt { display: none; } .hbtn.back { padding: 0; min-width: 44px; font-size: 18px; } }
@media (pointer: coarse) { .hbtn, .sel select { min-height: 44px; min-width: 44px; } }
@media (orientation: landscape) and (max-height: 520px) {
  .lvl, .hno { display: none; }
  /* 가로 폰: 코칭/채팅은 아래 시트 대신 오른쪽 패널(헤더 아래)로 연다 */
  .side.show { left: auto; right: 0; top: calc(52px + env(safe-area-inset-top)); bottom: 0; width: min(380px, 56vw); height: auto; border-top: 0; border-left: 1px solid rgba(96,165,250,.45); border-radius: 14px 0 0 14px; box-shadow: -12px 0 40px rgba(0,0,0,.6); padding-top: 30px; }
  .scrim { top: calc(52px + env(safe-area-inset-top)); }
  .h9-center { display: grid; grid-template-columns: minmax(0, 1fr) 300px; grid-template-rows: minmax(0, 1fr); }
  .h9-head { padding: 4px 10px; } .hbtn, .sel select { min-height: 40px; }
  .h9-stage { grid-column: 1; grid-row: 1; } .h9-controls { grid-column: 2; grid-row: 1; min-height: 0; } .tag, .title { display: none; }
}
@media (prefers-reduced-motion: reduce) { .pop-enter-active, .pop-leave-active { transition: none; } }
</style>

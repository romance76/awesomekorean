/**
 * useHoldemTable — 홀덤 연습 모드 컨트롤러 (Vue 반응형 상태 + 엔진 + 프레젠터)
 * 규칙/결과는 games/holdem/engine.js 가 즉시 확정하고, 3D 장면(presenter)은 이벤트를 재생만 한다.
 * HUD(view)는 연출이 끝나는 시점에 갱신된다. axios/fetch/라우터/인증 스토어를 import 하지 않는다.
 */
import { reactive, computed, ref } from 'vue'
import { HoldemEngine, HOLDEM_START_CHIPS } from '../games/holdem/engine.js'
import { loadPractice, savePractice, resetPractice } from '../games/holdem/practiceChips.js'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export function useHoldemTable({ reducedMotion = false } = {}) {
  const init = loadPractice()
  const engine = new HoldemEngine({ chips: HOLDEM_START_CHIPS })
  engine.myChips = init.my; engine.aiChips = init.ai
  const pending = ref(0)
  let presenter = null
  let sound = null

  const view = reactive({
    phase: 'idle', // idle | preflop | flop | turn | river | showdown
    myChips: engine.myChips, aiChips: engine.aiChips, pot: 0, myBet: 0, aiBet: 0,
    myHole: [], aiHole: [], community: [],
    aiThinking: false, aiNote: '', myTurn: false,
    result: null, // end 이벤트
    toCall: 0, minRaise: engine.bigBlind * 2, maxRaise: 0, canRaise: false, strength: 0,
  })

  const busy = computed(() => pending.value > 0)
  const canStart = computed(() => !busy.value && (view.phase === 'idle' || view.phase === 'showdown'))
  const canAct = computed(() => !busy.value && view.myTurn && view.phase !== 'idle' && view.phase !== 'showdown')
  const myHandVisible = computed(() => view.myHole.filter(Boolean).length === 2)

  function setPresenter(p, s = null) { presenter = p; sound = s }

  function applyEvent(ev) {
    switch (ev.type) {
      case 'reset': view.myChips = engine.myChips; view.aiChips = engine.aiChips; view.phase = 'idle'; view.result = null; view.myHole = []; view.aiHole = []; view.community = []; view.pot = 0; view.myBet = 0; view.aiBet = 0; break
      case 'handStart': view.phase = 'preflop'; view.myHole = []; view.aiHole = []; view.community = []; view.result = null; view.aiNote = ''; view.myBet = 0; view.aiBet = 0; view.pot = 0; view.myChips = ev.myChips; view.aiChips = ev.aiChips; break
      case 'deal': (ev.to === 'my' ? view.myHole : view.aiHole)[ev.index] = { card: ev.card, hidden: ev.to === 'ai' }; break
      case 'blind': case 'bet': case 'roundEnd': {
        if (ev.myChips !== undefined) view.myChips = ev.myChips
        if (ev.aiChips !== undefined) view.aiChips = ev.aiChips
        if (ev.pot !== undefined) view.pot = ev.pot
        if (ev.myRoundBet !== undefined) { view.myBet = ev.myRoundBet; view.aiBet = ev.aiRoundBet }
        if (ev.type === 'roundEnd') { view.myBet = 0; view.aiBet = 0 }
        break
      }
      case 'aiThinking': view.aiThinking = false; break
      case 'aiAction': view.aiNote = { fold: '폴드', check: '체크', call: ev.amount > 0 ? `콜 ${ev.amount.toLocaleString('en-US')}` : '체크', raise: `레이즈 +${ev.amount.toLocaleString('en-US')}` }[ev.action]; break
      case 'community': view.phase = ev.phase; view.aiNote = ''; ev.cards.forEach((c, k) => { view.community[ev.from + k] = c }); break
      case 'turn': view.myTurn = true; break
      case 'end':
        view.result = ev; view.phase = 'showdown'; view.pot = 0; view.myBet = 0; view.aiBet = 0
        view.myChips = ev.myChipsAfter; view.aiChips = ev.aiChipsAfter
        view.aiHole = ev.aiHole.map((card) => ({ card, hidden: false }))
        break
      default: break
    }
  }
  function beforeEvent(ev) { if (ev.type === 'aiThinking') view.aiThinking = true }

  function syncFinal() {
    const s = engine.snapshot()
    view.phase = s.phase; view.myChips = s.myChips; view.aiChips = s.aiChips; view.pot = s.pot
    view.myBet = s.myRoundBet; view.aiBet = s.aiRoundBet
    view.myHole = s.myHole.map((card) => ({ card, hidden: false }))
    view.aiHole = s.aiHole.map((card) => ({ card, hidden: s.phase !== 'showdown' }))
    view.community = s.community
    view.myTurn = engine.canAct
    view.aiThinking = false
    view.toCall = engine.toCall; view.minRaise = engine.minRaise; view.maxRaise = engine.maxRaise; view.canRaise = engine.canRaise
    view.strength = engine.playerStrength
    if (s.result) view.result = view.result || s.result
    if (s.phase === 'showdown' || s.phase === 'idle') savePractice(s.myChips, s.aiChips)
  }

  async function playEvents(events) {
    pending.value++
    view.myTurn = false
    try {
      if (presenter) await presenter.play(events, { onEvent: applyEvent, onBefore: beforeEvent })
      else {
        for (const ev of events) {
          beforeEvent(ev)
          if (!reducedMotion && ['aiThinking'].includes(ev.type)) await sleep(500)
          else if (!reducedMotion && ['deal', 'community'].includes(ev.type)) { sound && sound.deal(); await sleep(220) }
          applyEvent(ev)
          if (ev.type === 'end' && sound) (ev.winner === 'my' ? sound.win() : ev.winner === 'ai' ? sound.lose() : null)
        }
      }
    } finally {
      syncFinal()
      pending.value--
    }
  }

  async function startHand() { if (!canStart.value) return; const ev = engine.startHand(); if (ev) await playEvents(ev) }
  async function fold() { if (!canAct.value) return; const ev = engine.fold(); if (ev) await playEvents(ev) }
  async function call() { if (!canAct.value) return; const ev = engine.call(); if (ev) await playEvents(ev) }
  async function raise(target) { if (!canAct.value) return; const ev = engine.raise(target); if (ev) await playEvents(ev) }

  async function resetAll() {
    if (busy.value) return
    pending.value++
    try {
      const r = resetPractice()
      engine.reset(r.my)
      syncFinal(); view.result = null; view.myHole = []; view.aiHole = []; view.community = []; view.aiNote = ''
      if (presenter) await presenter.resetTo({ myChips: engine.myChips, aiChips: engine.aiChips })
    } finally { pending.value-- }
  }

  async function attachScene(p) {
    presenter = p
    syncFinal()
    await p.resetTo({ myChips: view.myChips, aiChips: view.aiChips })
  }

  syncFinal()
  return { view, busy, canStart, canAct, myHandVisible, setPresenter, attachScene, startHand, fold, call, raise, resetAll, _engine: engine }
}

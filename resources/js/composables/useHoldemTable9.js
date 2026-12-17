/**
 * useHoldemTable9 — 홀덤 9인 타원 테이블(연습) 컨트롤러: Vue 반응형 상태 + HoldemTableEngine + 프레젠터(3D 장면)
 * 규칙/결과는 games/holdem/engineTable.js 가 즉시 확정하고, 3D 장면은 이벤트를 재생만 한다. HUD(view)는 연출 시점에 갱신된다.
 * axios/fetch/라우터/인증 스토어/지갑을 import 하지 않는다 (가상 칩, 서버 호출 없음).
 */
import { reactive, computed, ref } from 'vue'
import { HoldemTableEngine, TABLE_START_CHIPS, TABLE_BLINDS } from '../games/holdem/engineTable.js'
import { loadTablePractice, saveTablePractice, resetTablePractice } from '../games/holdem/practiceChipsTable.js'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const N = 9

export function useHoldemTable9({ reducedMotion = false } = {}) {
  const init = loadTablePractice()
  const engine = new HoldemTableEngine({ seats: N, heroSeat: 0, startChips: TABLE_START_CHIPS, aiCount: init.aiCount })
  engine.hero.chips = init.hero
  const pending = ref(0)
  let presenter = null
  let sound = null
  let chipsAtStart = Array(N).fill(0)

  const blankSeat = (s) => ({ seat: s.seat, kind: s.kind, name: s.name, chips: s.chips, bet: 0, folded: false, allIn: false, label: '', reveal: '', delta: null, hole: [] })
  const view = reactive({
    phase: 'idle', button: null, current: null, pot: 0, community: [],
    seats: engine.seats.map(blankSeat),
    myTurn: false, toCall: 0, minRaiseTo: 0, maxRaiseTo: 0, canRaise: false, strength: 0, thinking: null,
    result: null, aiCount: init.aiCount,
  })

  const busy = computed(() => pending.value > 0)
  const canStart = computed(() => !busy.value && (view.phase === 'idle' || view.phase === 'showdown'))
  const canAct = computed(() => !busy.value && view.myTurn && view.phase !== 'idle' && view.phase !== 'showdown')
  const bankrupt = computed(() => !busy.value && (view.phase === 'idle' || view.phase === 'showdown') && view.seats[0].chips < TABLE_BLINDS.big)
  const kinds = () => engine.seats.map((s) => s.kind)

  function setPresenter(p, s = null) { presenter = p; sound = s }

  function applyEvent(ev) {
    switch (ev.type) {
      case 'rebuy': { const s = view.seats[ev.seat]; s.chips = ev.chips; break }
      case 'handStart':
        view.phase = 'preflop'; view.button = ev.button; view.community = []; view.result = null; view.pot = 0; view.thinking = null
        chipsAtStart = ev.chips.slice()
        view.seats.forEach((s, i) => { s.chips = ev.chips[i]; s.bet = 0; s.folded = false; s.allIn = false; s.label = ''; s.reveal = ''; s.delta = null; s.hole = [] })
        break
      case 'deal': { const s = view.seats[ev.seat]; s.hole[ev.index] = { card: ev.card, hidden: ev.hidden }; break }
      case 'blind': { const s = view.seats[ev.seat]; s.chips = ev.chips; s.bet = ev.bet; view.pot = ev.pot; break }
      case 'turn': view.current = ev.seat; view.thinking = null; break
      case 'thinking': view.current = ev.seat; view.thinking = ev.seat; break
      case 'action': {
        const s = view.seats[ev.seat]
        s.chips = ev.chips; s.bet = ev.bet; view.pot = ev.pot; s.label = ev.label; s.allIn = ev.allIn
        if (ev.action === 'fold') s.folded = true
        view.thinking = null
        break
      }
      case 'roundEnd': view.seats.forEach((s) => { s.bet = 0; if (!s.folded) s.label = s.allIn ? '올인' : '' }); view.pot = ev.pot; view.current = null; break
      case 'community': view.phase = ev.phase; ev.cards.forEach((c, k) => { view.community[ev.from + k] = c }); break
      case 'showdown': for (const r of ev.reveals) { const s = view.seats[r.seat]; s.reveal = r.name; s.hole = r.hole.map((card) => ({ card, hidden: false })) } break
      case 'payout': break
      case 'end':
        view.phase = 'showdown'; view.pot = 0; view.current = null; view.thinking = null
        view.seats.forEach((s, i) => { s.chips = ev.chipsAfter[i]; s.bet = 0; if (s.kind !== 'empty' && chipsAtStart[i] != null) s.delta = ev.chipsAfter[i] - chipsAtStart[i] })
        view.result = ev
        break
      default: break
    }
  }
  function beforeEvent() { /* 확장용 */ }

  function syncFinal() {
    const e = engine
    view.phase = e.phase; view.button = e.button >= 0 ? e.button : null; view.pot = e.phase === 'showdown' ? 0 : e.pot
    view.community = e.community.map((c) => ({ rank: c.rank, suit: c.suit, val: c.val }))
    e.seats.forEach((s, i) => {
      const v = view.seats[i]
      v.kind = s.kind; v.name = s.name; v.chips = s.chips; v.bet = e.phase === 'showdown' ? 0 : s.roundBet; v.folded = s.folded; v.allIn = s.allIn
      if (i === 0) v.hole = s.hole.map((card) => ({ card, hidden: false }))
      else if (e.phase !== 'showdown' && e.phase !== 'idle') v.hole = s.hole.map((card) => ({ card, hidden: true }))
    })
    view.current = e.current
    view.myTurn = e.canAct
    view.toCall = e.toCall; view.minRaiseTo = e.minRaiseTo; view.maxRaiseTo = e.maxRaiseTo; view.canRaise = e.canRaise
    view.strength = e.heroStrength
    view.thinking = null
    if (e.phase === 'showdown' || e.phase === 'idle') saveTablePractice(e.hero.chips, view.aiCount)
  }

  async function playEvents(events) {
    pending.value++
    view.myTurn = false
    try {
      if (presenter) await presenter.play(events, { onEvent: applyEvent, onBefore: beforeEvent })
      else {
        for (const ev of events) {
          beforeEvent(ev)
          if (!reducedMotion && ev.type === 'thinking') await sleep(350)
          else if (!reducedMotion && (ev.type === 'deal' || ev.type === 'community')) { sound && sound.deal(); await sleep(120) }
          applyEvent(ev)
          if (ev.type === 'end' && sound) (ev.heroNet > 0 ? sound.win() : ev.heroNet < 0 ? sound.lose() : null)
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
  async function raise(to) { if (!canAct.value) return; const ev = engine.raise(to); if (ev) await playEvents(ev) }

  async function resetAll() {
    if (busy.value) return
    pending.value++
    try {
      const r = resetTablePractice(view.aiCount)
      engine.reset(r.hero)
      view.result = null; view.community = []; view.pot = 0
      view.seats.forEach((s) => { s.bet = 0; s.folded = false; s.allIn = false; s.label = ''; s.reveal = ''; s.delta = null; s.hole = [] })
      syncFinal()
      if (presenter) await presenter.resetTo({ kinds: kinds() })
    } finally { pending.value-- }
  }

  async function setAiCount(k) {
    if (busy.value) return
    pending.value++
    try {
      view.aiCount = Math.max(1, Math.min(8, k))
      engine.setAiCount(view.aiCount)
      view.result = null; view.community = []; view.pot = 0
      engine.button = -1
      view.seats.forEach((s, i) => Object.assign(s, blankSeat(engine.seats[i])))
      syncFinal()
      if (presenter) await presenter.resetTo({ kinds: kinds() })
    } finally { pending.value-- }
  }

  async function attachScene(p) {
    presenter = p
    syncFinal()
    await p.resetTo({ kinds: kinds() })
  }

  syncFinal()
  return { view, busy, canStart, canAct, bankrupt, setPresenter, attachScene, startHand, fold, call, raise, resetAll, setAiCount, _engine: engine }
}

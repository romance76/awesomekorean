/**
 * useBlackjackTable — 블랙잭 "연습 모드" 컨트롤러 (Vue 반응형 상태 + 엔진 + 프레젠터 연결)
 *
 * 책임 분리
 *   - 규칙/결과      : games/blackjack/engine.js (순수 JS, 동기 확정)
 *   - 가상 칩 저장   : games/blackjack/practiceChips.js (localStorage 숫자 1개, 서버·지갑 호출 없음)
 *   - 연출           : presenter(= BlackjackScene) — 선택 사항. 없으면(2D 폴백) 짧은 지연만 둔다.
 *   - 이 파일        : 위 셋을 이어주고 HUD(view) 를 "연출이 끝난 시점"에 맞춰 갱신
 *
 * 이 파일은 axios/fetch/라우터/인증 스토어를 import 하지 않는다 → 실제 포인트·지갑과 무관.
 */
import { reactive, computed, ref } from 'vue'
import { BlackjackEngine, MIN_BET, PRACTICE_START_CHIPS, handScore } from '../games/blackjack/engine.js'
import { loadPracticeChips, savePracticeChips, resetPracticeChips } from '../games/blackjack/practiceChips.js'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export function useBlackjackTable({ reducedMotion = false } = {}) {
  const engine = new BlackjackEngine({ chips: loadPracticeChips() })
  const pending = ref(0)
  let presenter = null
  let sound = null

  const view = reactive({
    phase: 'betting', // betting | player | done
    chips: engine.chips,
    bet: engine.bet,
    player: [], // {card, hidden}
    dealer: [],
    result: null,
    delta: 0,
    lastEvent: null,
  })

  const busy = computed(() => pending.value > 0)
  const available = computed(() => (view.phase === 'player' ? view.chips - view.bet : view.chips - (view.phase === 'betting' ? view.bet : 0)))
  const playerScore = computed(() => handScore(view.player.filter((c) => !c.hidden).map((c) => c.card)))
  const dealerScore = computed(() => handScore(view.dealer.filter((c) => !c.hidden).map((c) => c.card)))
  const canDeal = computed(() => !busy.value && view.phase === 'betting' && view.bet >= MIN_BET)
  const canAct = computed(() => !busy.value && view.phase === 'player')
  const canDouble = computed(() => canAct.value && view.player.length === 2 && view.chips >= view.bet * 2)
  const bankrupt = computed(() => view.phase === 'betting' && view.chips < MIN_BET)

  function setPresenter(p, s = null) { presenter = p; sound = s }

  function applyEvent(ev) {
    view.lastEvent = ev.type
    if (ev.type === 'roundStart') { view.phase = 'player'; view.player = []; view.dealer = []; view.result = null; view.delta = 0 }
    else if (ev.type === 'deal') (ev.who === 'player' ? view.player : view.dealer)[ev.index] = { card: ev.card, hidden: !ev.faceUp }
    else if (ev.type === 'reveal') { if (view.dealer[ev.index]) view.dealer[ev.index].hidden = false }
    else if (ev.type === 'double') view.bet = ev.bet
    else if (ev.type === 'settle') { view.result = ev.result; view.delta = ev.delta; view.chips = ev.chipsAfter; view.phase = 'done' }
  }

  /** 엔진 상태로 HUD 를 확정 동기화 (연출이 중간에 끊겨도 화면이 어긋나지 않게) */
  function syncFinal() {
    const s = engine.snapshot()
    view.phase = s.phase
    view.chips = s.chips
    view.bet = s.bet
    view.result = s.result
    view.delta = s.delta
    view.player = s.player.map((card) => ({ card, hidden: false }))
    view.dealer = s.dealer.map((card, i) => ({ card, hidden: i === 1 && s.holeHidden }))
    if (s.phase === 'done') savePracticeChips(s.chips)
  }

  async function playEvents(events) {
    pending.value++
    try {
      if (presenter) {
        await presenter.play(events, { onEvent: applyEvent })
      } else {
        for (const ev of events) {
          applyEvent(ev)
          if (!reducedMotion && (ev.type === 'deal' || ev.type === 'reveal')) { sound && sound.deal(); await sleep(320) }
          else if (ev.type === 'settle') { sound && (ev.result === 'win' || ev.result === 'blackjack' ? sound.win() : ev.result === 'push' ? null : sound.lose()) }
        }
      }
    } finally {
      syncFinal()
      pending.value--
    }
  }

  /* ───────── 베팅 ───────── */
  async function addChip(value) {
    if (view.phase !== 'betting') return false
    if (!engine.addBet(value)) return false
    view.bet = engine.bet
    pending.value++
    try {
      if (presenter) await presenter.addBetChip(value, engine.bet, engine.chips - engine.bet)
      else sound && sound.chip()
    } finally { pending.value-- }
    return true
  }

  async function clearBet() {
    if (view.phase !== 'betting' || engine.bet === 0) return
    engine.clearBet()
    view.bet = 0
    pending.value++
    try {
      if (presenter) await presenter.returnBet(engine.chips)
      else sound && sound.chip()
    } finally { pending.value-- }
  }

  /* ───────── 진행 ───────── */
  async function deal() {
    if (!canDeal.value) return
    const ev = engine.deal()
    if (ev) await playEvents(ev)
  }
  async function hit() { if (!canAct.value) return; const ev = engine.hit(); if (ev) await playEvents(ev) }
  async function stand() { if (!canAct.value) return; const ev = engine.stand(); if (ev) await playEvents(ev) }
  async function doubleDown() { if (!canDouble.value) return; const ev = engine.doubleDown(); if (ev) await playEvents(ev) }

  async function nextRound() {
    if (view.phase !== 'done' || busy.value) return
    pending.value++
    try {
      engine.nextRound()
      view.phase = 'betting'; view.result = null; view.delta = 0
      view.bet = engine.bet
      view.player = []; view.dealer = []
      if (presenter) {
        await presenter.clearCards(true)
        presenter.renderBet(engine.bet)
        presenter.renderBank(engine.chips - engine.bet)
      }
    } finally { pending.value-- }
  }

  async function resetPractice() {
    if (busy.value) return
    pending.value++
    try {
      const chips = resetPracticeChips()
      engine.reset(chips)
      syncFinal()
      view.player = []; view.dealer = []; view.result = null; view.delta = 0
      savePracticeChips(chips)
      if (presenter) await presenter.resetTo({ chips: engine.chips, bet: engine.bet })
    } finally { pending.value-- }
  }

  /** 3D 장면이 준비되면 현재 상태를 한 번에 반영 */
  async function attachScene(p) {
    presenter = p
    await p.resetTo({ chips: view.chips, bet: view.bet })
  }

  return {
    view, busy, available, playerScore, dealerScore, canDeal, canAct, canDouble, bankrupt,
    setPresenter, attachScene, addChip, clearBet, deal, hit, stand, doubleDown, nextRound, resetPractice,
    START_CHIPS: PRACTICE_START_CHIPS, MIN_BET,
    _engine: engine, // 테스트용
  }
}

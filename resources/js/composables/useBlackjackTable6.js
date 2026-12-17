/**
 * useBlackjackTable6 — 블랙잭 6좌석 연습 테이블 컨트롤러 (Vue 반응형 + 엔진 + 프레젠터)
 * 사람 좌석 1개(heroSeat) + AI 좌석 0~5개. 규칙/결과는 games/blackjack/engineTable.js 가 확정하고
 * 3D 장면(presenter)은 이벤트를 재생만 한다. 지갑/서버/인증 코드를 import 하지 않는다(가상 칩 전용).
 */
import { reactive, computed, ref } from 'vue'
import { BlackjackTableEngine, SEAT_COUNT } from '../games/blackjack/engineTable.js'
import { handScore, PRACTICE_START_CHIPS, MIN_BET } from '../games/blackjack/engine.js'

const KEY = 'ak_bj6_chips_v1'
const HERO = 3
/** 사람과 가까운 좌석부터 AI 를 채운다 */
const AI_FILL_ORDER = [2, 4, 1, 5, 0]
const AI_NAMES = ['대니얼', '소피아', '재민', '린다', '마이크']
const AI_STYLES = ['basic', 'cautious', 'aggressive', 'basic', 'cautious']
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function loadHero() { try { const n = Math.floor(Number(window.localStorage.getItem(KEY))); return Number.isFinite(n) && n >= 0 && n <= 1e9 && window.localStorage.getItem(KEY) !== null ? n : PRACTICE_START_CHIPS } catch { return PRACTICE_START_CHIPS } }
function saveHero(n) { try { window.localStorage.setItem(KEY, String(Math.max(0, Math.floor(n)))) } catch { /* ignore */ } }

export function useBlackjackTable6({ reducedMotion = false, aiCount = 5 } = {}) {
  let engine = null
  let presenter = null
  let sound = null
  const pending = ref(0)
  const aiCountRef = ref(aiCount)

  const view = reactive({
    phase: 'betting', current: null, round: 0, heroSeat: HERO,
    seats: Array.from({ length: SEAT_COUNT }, (_, i) => ({ index: i, name: '', controller: 'empty', chips: 0, bet: 0, cards: [], result: null, delta: 0, thinking: false })),
    dealer: { cards: [] },
    controls: { phase: 'betting', bet: 0 },
    heroResult: null,
  })

  function seatConfig(n) {
    const seats = Array.from({ length: SEAT_COUNT }, () => ({ controller: 'empty', name: '' }))
    seats[HERO] = { controller: 'human', name: '나', chips: loadHero() }
    AI_FILL_ORDER.slice(0, n).forEach((s, k) => { seats[s] = { controller: 'ai', name: AI_NAMES[k], style: AI_STYLES[k], chips: PRACTICE_START_CHIPS } })
    return seats
  }
  function create(n) {
    engine = new BlackjackTableEngine({ seats: seatConfig(n), rng: Math.random, aiRng: Math.random })
    engine.placeAiBets()
  }
  create(aiCount)

  const hero = computed(() => view.seats[HERO])
  const busy = computed(() => pending.value > 0)
  const visible = (cards) => cards.filter((c) => !c.hidden).map((c) => c.card)
  const scoreOf = (cards) => handScore(visible(cards))
  const seatScore = (i) => scoreOf(view.seats[i].cards)
  const dealerScore = computed(() => scoreOf(view.dealer.cards))
  const available = computed(() => (view.controls.phase === 'done' ? hero.value.chips : hero.value.chips - view.controls.bet))
  const canDeal = computed(() => !busy.value && view.phase === 'betting' && view.controls.bet >= MIN_BET)
  const canAct = computed(() => !busy.value && view.phase === 'playing' && view.current === HERO)
  const canDouble = computed(() => canAct.value && engine.canDouble(HERO))
  const bankrupt = computed(() => view.phase === 'betting' && hero.value.chips < MIN_BET)

  function setPresenter(p, s = null) { presenter = p; sound = s }

  /** 엔진 상태로 HUD 확정 동기화 */
  function syncFinal() {
    const snap = engine.snapshot()
    view.phase = snap.phase; view.current = snap.current; view.round = snap.round
    snap.seats.forEach((s, i) => {
      const v = view.seats[i]
      v.index = i; v.name = s.name; v.controller = s.controller; v.chips = s.chips; v.bet = s.bet
      v.cards = s.hand.map((card) => ({ card, hidden: false })); v.result = s.result; v.delta = s.delta; v.thinking = false
    })
    view.dealer.cards = snap.dealer.hand.map((card, i) => ({ card, hidden: i === 1 && snap.dealer.holeHidden }))
    view.controls.phase = snap.phase === 'betting' ? 'betting' : snap.phase === 'playing' ? 'player' : 'done'
    view.controls.bet = engine.seats[HERO].bet
    if (snap.phase === 'settled') saveHero(engine.seats[HERO].chips)
    const hs = snap.seats[HERO]
    view.heroResult = snap.phase === 'settled' && hs.result ? { result: hs.result, delta: hs.delta } : null
  }

  function applyEvent(ev) {
    switch (ev.type) {
      case 'roundStart':
        view.phase = 'playing'; view.controls.phase = 'player'; view.heroResult = null
        view.seats.forEach((s) => { s.cards = []; s.result = null; s.delta = 0 }); view.dealer.cards = []
        for (const [k, v] of Object.entries(ev.bets)) view.seats[k].bet = v
        break
      case 'deal':
        if (ev.who === 'dealer') view.dealer.cards[ev.index] = { card: ev.card, hidden: !ev.faceUp }
        else view.seats[ev.seat].cards[ev.index] = { card: ev.card, hidden: false }
        break
      case 'turn': view.current = ev.seat; break
      case 'action': if (ev.action === 'double') { view.seats[ev.seat].bet = ev.bet; if (ev.seat === HERO) view.controls.bet = ev.bet } break
      case 'reveal': if (view.dealer.cards[ev.index]) view.dealer.cards[ev.index].hidden = false; break
      case 'seatResult': { const s = view.seats[ev.seat]; s.result = ev.result; s.delta = ev.delta; s.chips = ev.chipsAfter; if (ev.seat === HERO) view.heroResult = { result: ev.result, delta: ev.delta }; break }
      case 'roundEnd': view.phase = 'settled'; view.controls.phase = 'done'; view.current = null; break
      default: break
    }
  }
  function beforeEvent(ev) { if (ev.type === 'turn' && ev.seat !== HERO) view.seats[ev.seat].thinking = true }

  async function playEvents(events) {
    pending.value++
    try {
      if (presenter) await presenter.play(events, { onEvent: applyEvent, onBefore: beforeEvent })
      else {
        for (const ev of events) {
          beforeEvent(ev)
          if (!reducedMotion && (ev.type === 'deal' || ev.type === 'reveal')) { sound && sound.deal(); await sleep(260) }
          else if (!reducedMotion && ev.type === 'turn') await sleep(350)
          applyEvent(ev)
          if (ev.type === 'seatResult' && ev.seat === HERO && sound) (ev.result === 'win' || ev.result === 'blackjack') ? sound.win() : ev.result === 'push' ? null : sound.lose()
        }
      }
    } finally { syncFinal(); pending.value-- }
  }

  /** 사람 차례가 오거나 라운드가 끝날 때까지 AI 좌석을 진행 */
  async function drive() {
    let guard = 0
    while (engine.phase === 'playing' && engine.current != null && engine.current !== HERO && guard++ < 200) {
      const ev = engine.aiAct()
      if (!ev) break
      await playEvents(ev)
    }
  }

  /* ───────── 베팅 ───────── */
  async function addChip(value) {
    if (view.phase !== 'betting') return false
    if (!engine.addBet(HERO, value)) return false
    const bet = engine.seats[HERO].bet
    view.controls.bet = bet; view.seats[HERO].bet = bet
    pending.value++
    try { if (presenter) await presenter.setSeatBet(HERO, bet, engine.seats[HERO].chips - bet); else sound && sound.chip() } finally { pending.value-- }
    return true
  }
  async function clearBet() {
    if (view.phase !== 'betting' || engine.seats[HERO].bet === 0) return
    engine.setBet(HERO, 0); view.controls.bet = 0; view.seats[HERO].bet = 0
    pending.value++
    try { if (presenter) await presenter.setSeatBet(HERO, 0, engine.seats[HERO].chips, { animate: false }); else sound && sound.chip() } finally { pending.value-- }
  }

  /* ───────── 진행 ───────── */
  async function deal() {
    if (!canDeal.value) return
    const ev = engine.deal(); if (!ev) return
    await playEvents(ev)
    await drive()
  }
  async function act(action) {
    if (!canAct.value) return
    const ev = engine.act(HERO, action); if (!ev) return
    await playEvents(ev)
    await drive()
  }
  const hit = () => act('hit')
  const stand = () => act('stand')
  const doubleDown = () => { if (canDouble.value) return act('double') }

  async function nextRound() {
    if (view.phase !== 'settled' || busy.value) return
    pending.value++
    try {
      if (presenter) await presenter.clearCards(true)
      engine.nextRound(); engine.placeAiBets()
      syncFinal(); view.heroResult = null
      if (presenter) {
        for (const s of engine.seats) {
          if (s.controller === 'empty') continue
          presenter.setSeatBet(s.index, s.bet, s.chips - s.bet, { animate: s.controller === 'ai' && s.bet > 0 && !reducedMotion })
        }
        await presenter.anim.wait(0.5)
      }
    } finally { pending.value-- }
  }

  /** 칩 리셋(사람 좌석 10,000) — 연습용 */
  async function resetHero() {
    if (busy.value) return
    pending.value++
    try {
      try { window.localStorage.removeItem(KEY) } catch { /* ignore */ }
      engine.seats[HERO].chips = PRACTICE_START_CHIPS
      if (engine.phase === 'settled') engine.nextRound(); else if (engine.phase === 'betting') engine.setBet(HERO, 0)
      engine.placeAiBets(); engine.repeatBet(HERO)
      syncFinal(); view.heroResult = null
      if (presenter) await presenter.resetTo(engine.seats.map((s) => ({ index: s.index, controller: s.controller, chips: s.chips - (s.bet || 0) })).map((s, i) => ({ ...s })))
      if (presenter) for (const s of engine.seats) if (s.controller !== 'empty' && s.bet > 0) presenter.setSeatBet(s.index, s.bet, s.chips - s.bet, { animate: false })
    } finally { pending.value-- }
  }

  /** AI 인원 변경 → 테이블 재구성 */
  async function setAiCount(n) {
    if (busy.value) return
    pending.value++
    try {
      aiCountRef.value = n
      create(n)
      syncFinal(); view.heroResult = null
      if (presenter) {
        await presenter.resetTo(engine.seats.map((s) => ({ index: s.index, controller: s.controller, chips: s.chips - s.bet })))
        for (const s of engine.seats) if (s.controller !== 'empty' && s.bet > 0) presenter.setSeatBet(s.index, s.bet, s.chips - s.bet, { animate: false })
      }
    } finally { pending.value-- }
  }

  async function attachScene(p) {
    presenter = p
    syncFinal()
    await p.resetTo(engine.seats.map((s) => ({ index: s.index, controller: s.controller, chips: s.chips - s.bet })))
    for (const s of engine.seats) if (s.controller !== 'empty' && s.bet > 0) p.setSeatBet(s.index, s.bet, s.chips - s.bet, { animate: false })
  }

  syncFinal()
  return { view, busy, available, canDeal, canAct, canDouble, bankrupt, dealerScore, seatScore, aiCount: aiCountRef, heroSeat: HERO,
    setPresenter, attachScene, addChip, clearBet, deal, hit, stand, doubleDown, nextRound, resetHero, setAiCount, _engine: () => engine }
}

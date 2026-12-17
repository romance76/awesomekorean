/**
 * useHoldemTable9 — 홀덤 9인 타원 테이블(연습) 컨트롤러: Vue 반응형 상태 + HoldemTableEngine + 프레젠터(3D 장면)
 * 규칙/결과는 games/holdem/engineTable.js 가 즉시 확정하고, 3D 장면은 이벤트를 재생만 한다. HUD(view)는 연출 시점에 갱신된다.
 * axios/fetch/라우터/인증 스토어/지갑을 import 하지 않는다 (가상 칩, 서버 호출 없음).
 */
import { reactive, computed, ref, onScopeDispose, getCurrentScope } from 'vue'
import { HoldemTableEngine, TABLE_START_CHIPS, TABLE_BLINDS } from '../games/holdem/engineTable.js'
import { loadTablePractice, saveTablePractice, resetTablePractice } from '../games/holdem/practiceChipsTable.js'
import { AI_NAMES, personaFor, positionLabels, coachFor, foldReasonFor } from '../games/holdem/tableMeta.js'
import { createTableChat } from '../games/holdem/tableChat.js'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const N = 9

export function useHoldemTable9({ reducedMotion = false } = {}) {
  const init = loadTablePractice()
  const engine = new HoldemTableEngine({ seats: N, heroSeat: 0, startChips: TABLE_START_CHIPS, aiCount: init.aiCount, names: AI_NAMES })
  engine.hero.chips = init.hero
  const pending = ref(0)
  let presenter = null
  let sound = null
  let chipsAtStart = Array(N).fill(0)

  const blankSeat = (s) => ({ seat: s.seat, kind: s.kind, name: s.name, chips: s.chips, inHand: false, bet: 0, folded: false, allIn: false, label: '', reveal: '', delta: null, hole: [] })
  const view = reactive({
    phase: 'idle', button: null, current: null, pot: 0, community: [],
    seats: engine.seats.map(blankSeat),
    myTurn: false, toCall: 0, minRaiseTo: 0, maxRaiseTo: 0, canRaise: false, strength: 0, thinking: null,
    result: null, aiCount: init.aiCount,
  })

  // ── 화면용 파생 상태 (기존 포커 화면의 좌석 배지·코칭·폴드 카드·채팅) ──
  const handNum = ref(0)
  const sessionStart = ref(init.hero)
  const foldReveals = ref([])
  const chat = createTableChat({ state: reactive({ messages: [], bubbles: {}, muted: false }) })
  const personas = computed(() => view.seats.map((s, i) => personaFor(i, s.kind, s.name)))
  const labels = computed(() => positionLabels(view.seats.map((s) => !!s.inHand && s.kind !== 'empty'), view.phase === 'idle' ? null : view.button))
  const activeCount = computed(() => view.seats.filter((s) => s.inHand && !s.folded).length)
  const coach = computed(() => {
    if (!['preflop', 'flop', 'turn', 'river'].includes(view.phase)) return null
    const me = view.seats[0]
    if (!me || me.folded || me.hole.length !== 2) return null
    return coachFor({ hole: me.hole, community: view.community, pot: view.pot, chips: me.chips, toCall: view.myTurn ? view.toCall : 0, label: labels.value[0], bb: TABLE_BLINDS.big, sb: TABLE_BLINDS.small, active: Math.max(2, activeCount.value) })
  })
  const profit = computed(() => view.seats[0].chips - sessionStart.value)
  const KIND = { fold: 'fold', check: 'check', call: 'call', raise: 'raise', bet: 'raise', allin: 'allin' }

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
        handNum.value++; foldReveals.value = []
        chat.log(`── 핸드 #${handNum.value} · 블라인드 ${TABLE_BLINDS.small}/${TABLE_BLINDS.big} ──`)
        view.seats.forEach((s, i) => { s.inHand = !!ev.seats[i]; s.chips = ev.chips[i]; s.bet = 0; s.folded = false; s.allIn = false; s.label = ''; s.reveal = ''; s.delta = null; s.hole = [] })
        break
      case 'deal': { const s = view.seats[ev.seat]; s.hole[ev.index] = { card: ev.card, hidden: ev.hidden }; break }
      case 'blind': { const s = view.seats[ev.seat]; s.chips = ev.chips; s.bet = ev.bet; view.pot = ev.pot; break }
      case 'turn': view.current = ev.seat; view.thinking = null; break
      case 'thinking': view.current = ev.seat; view.thinking = ev.seat; break
      case 'action': {
        const s = view.seats[ev.seat]
        narrate(ev)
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
        narrateEnd(ev)
        view.phase = 'showdown'; view.pot = 0; view.current = null; view.thinking = null
        view.seats.forEach((s, i) => { s.chips = ev.chipsAfter[i]; s.bet = 0; if (s.kind !== 'empty' && chipsAtStart[i] != null) s.delta = ev.chipsAfter[i] - chipsAtStart[i] })
        view.result = ev
        break
      default: break
    }
  }
  function beforeEvent() { /* 확장용 */ }

  /** 행동 로그 + AI 수다 + 폴드 사유(코칭 패널). 화면 표시 전용이며 게임 결과에 영향 없음 */
  function narrate(ev) {
    const s = view.seats[ev.seat], p = personas.value[ev.seat]
    chat.log(`${p.emoji} ${p.name}: ${ev.label}${ev.amount > 0 && ev.action !== 'fold' ? ' ' + Number(ev.amount).toLocaleString('en-US') : ''}`)
    if (ev.action === 'fold' && s.kind === 'ai') {
      const e = engine.seats[ev.seat]
      const top = Math.max(0, ...view.seats.map((x) => x.bet || 0))
      const reason = foldReasonFor({ cards: e.hole, community: view.community.filter(Boolean), toCall: Math.max(0, top - (s.bet || 0)), chips: s.chips, style: p.style, label: labels.value[ev.seat], bb: TABLE_BLINDS.big })
      foldReveals.value = [...foldReveals.value, { seat: ev.seat, name: p.name, emoji: p.emoji, posLabel: labels.value[ev.seat], reason }].slice(-12)
    }
    if (s.kind === 'ai') {
      chat.chatter(ev.seat, p.name, p.emoji, KIND[ev.action] || 'call', 0.28)
      if (ev.action === 'raise' || ev.action === 'allin') {
        view.seats.forEach((o, i) => { if (i !== ev.seat && o.kind === 'ai' && o.inHand && !o.folded) { const q = personas.value[i]; chat.chatter(i, q.name, q.emoji, ev.action === 'allin' ? 'react_allin' : 'react_raise', ev.action === 'allin' ? 0.3 : 0.14) } })
      }
    }
  }
  function narrateEnd(ev) {
    const w = ev.pots && ev.pots[0] ? ev.pots[0] : null
    if (w) {
      const names = w.winners.map((i) => personas.value[i].name).join(', ')
      chat.log(`🏆 ${names} 승리${ev.showdown && w.handName ? ' · ' + w.handName : ' (모두 폴드)'}`)
      const wi = w.winners[0], q = personas.value[wi]
      if (view.seats[wi].kind === 'ai') chat.chatter(wi, q.name, q.emoji, 'win', 0.45)
      const loser = view.seats.findIndex((x, i) => i !== wi && x.kind === 'ai' && x.inHand && !x.folded)
      if (loser >= 0) { const l = personas.value[loser]; chat.chatter(loser, l.name, l.emoji, 'lose', 0.3) }
    }
  }

  function syncFinal() {
    const e = engine
    view.phase = e.phase; view.button = e.button >= 0 ? e.button : null; view.pot = e.phase === 'showdown' ? 0 : e.pot
    view.community = e.community.map((c) => ({ rank: c.rank, suit: c.suit, val: c.val }))
    e.seats.forEach((s, i) => {
      const v = view.seats[i]
      v.kind = s.kind; v.name = s.name; v.chips = s.chips; v.inHand = s.inHand; v.bet = e.phase === 'showdown' ? 0 : s.roundBet; v.folded = s.folded; v.allIn = s.allIn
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
      handNum.value = 0; foldReveals.value = []; sessionStart.value = r.hero; chat.log('가상 칩 10,000으로 리셋했습니다.')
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
  chat.log('연습 테이블에 오신 것을 환영합니다. 가상 칩만 사용하며 실제 포인트와 무관합니다.')
  if (getCurrentScope()) onScopeDispose(() => { clearTimeout(replyTimer); chat.dispose() })
  let replyTimer = 0
  const sendChat = (text) => {
    if (!chat.sendMine(text, 0)) return
    // 연습 테이블: 가끔 AI 한 명이 받아준다(실제 상대 채팅이 붙으면 transport 로 대체)
    clearTimeout(replyTimer)
    const ais = view.seats.filter((x) => x.kind === 'ai')
    if (!ais.length || Math.random() > 0.55) return
    const a = ais[Math.floor(Math.random() * ais.length)], p = personas.value[a.seat]
    replyTimer = setTimeout(() => chat.chatter(a.seat, p.name, p.emoji, ['greeting', 'win', 'call', 'check'][Math.floor(Math.random() * 4)], 1), 700 + Math.random() * 900)
  }
  return { view, busy, canStart, canAct, bankrupt, setPresenter, attachScene, startHand, fold, call, raise, resetAll, setAiCount, personas, labels, coach, foldReveals, handNum, profit, chat, sendChat, _engine: engine }
}

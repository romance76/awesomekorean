/**
 * Texas Hold'em N좌석(2~9) 연습 테이블 규칙 엔진 — 순수 JS (Vue/Three.js/네트워크/지갑 의존 없음)
 *
 * 헤즈업 엔진(engine.js)의 핸드 평가(bestHand7/compareScore/handName)와 AI 강도·판단 함수(handStrength/aiDecide)를
 * 그대로 재사용한다. 헤즈업 엔진·실제 포커 서버 코드는 수정하지 않는다.
 *
 * 규칙 (표준 노리밋 홀덤):
 *   - 버튼은 판마다 시계 방향(좌석 번호 증가)으로 한 칸 이동. 3명 이상: SB=버튼 다음, BB=그 다음, 프리플랍 선행동=BB 다음(UTG),
 *     포스트플랍 선행동=버튼 다음 첫 생존자. 헤즈업: 버튼=SB(프리플랍 선행동), 포스트플랍은 BB 선행동.
 *   - 최소 레이즈 = 직전 (풀) 레이즈 증가분(최소 BB). 올인이 최소 레이즈보다 작으면 "불완전 레이즈": 이미 행동한 사람에게 재레이즈 권리를
 *     다시 주지 않고 콜/폴드만 가능.
 *   - 사이드 팟: 각자 이번 판 총 투입액(handBet) 기준으로 층(level)별 팟을 만들고, 그 층 이상을 낸 생존자끼리 승자 결정.
 *     동점 분할 시 남는 칩(odd chip)은 버튼 다음 첫 승자부터 1칩씩.
 *   - 모두 폴드하면 남은 1명이 팟 전체를 가져가며 패는 공개하지 않는다.
 *   - 연습 모드: 칩은 가상 칩이며 AI 가 칩이 BB 미만이면 시작 칩으로 리필(내 칩은 resetHero 로만).
 *
 * 이벤트(화면이 재생만 하며 결과에 영향을 주지 않는다):
 *   handStart{button,sb,bb,seats[],chips[]} · blind{seat,amount,chips,pot} · deal{seat,index,card,hidden}
 *   turn{seat} · thinking{seat} · action{seat,action,amount,chips,bet,pot,allIn}
 *   roundEnd{pot} · community{phase,from,cards} · showdown{reveals[{seat,hole,hand,name}]} · payout{pots[],chipsAfter[]} · end{...}
 *   rebuy{seat,chips}
 */
import { makeDeck, shuffle, bestHand7, compareScore, handName, handStrength, aiDecide } from './engine.js'

export const TABLE_START_CHIPS = 10000
export const TABLE_BLINDS = { small: 100, big: 200 }
const MAX_RAISES_PER_ROUND = 3

const AI_NAMES = ['마이크', '재민', '대니얼', '소피아', '린다', '프레드', '유나', '카를로스']
/** 성향: 강도 보정(양수=더 공격적/루즈) */
const AI_STYLES = [0.0, 0.05, -0.04, 0.03, -0.02, 0.06, -0.05, 0.02]

const clone = (c) => ({ rank: c.rank, suit: c.suit, val: c.val })

export class HoldemTableEngine {
  /**
   * @param {{seats?:number, heroSeat?:number, startChips?:number, blinds?:{small:number,big:number}, rng?:()=>number, names?:string[], aiCount?:number}} [o]
   */
  constructor({ seats = 9, heroSeat = 0, startChips = TABLE_START_CHIPS, blinds = TABLE_BLINDS, rng = Math.random, names = null, aiCount = null } = {}) {
    if (seats < 2 || seats > 9) throw new Error('seats must be 2..9')
    this.n = seats
    this.heroSeat = heroSeat
    this.startChips = startChips
    this.blinds = blinds
    this.bigBlind = blinds.big
    this.rng = rng
    this.names = names || AI_NAMES
    this.seats = Array.from({ length: seats }, (_, i) => this._newSeat(i))
    this.setAiCount(aiCount == null ? seats - 1 : aiCount)
    this.button = -1
    this.phase = 'idle'
    this.community = []
    this.deck = []
    this.current = null
    this.currentBet = 0
    this.minRaiseSize = this.bigBlind
    this.raiseSeq = 0
    this.raisesThisRound = 0
    this.lastResult = null
  }

  _newSeat(i) {
    return {
      seat: i, kind: 'empty', name: '', chips: 0, hole: [], folded: false, allIn: false, inHand: false,
      roundBet: 0, handBet: 0, acted: false, actedSeq: -1, style: 0, lastAction: '',
    }
  }

  /** 사람 1 + AI k 명으로 좌석 구성(AI 는 내 좌석 다음부터 시계 방향으로 채움). 나머지는 빈 좌석 */
  setAiCount(k) {
    const aiCount = Math.max(1, Math.min(this.n - 1, k))
    const keepHeroChips = this.seats[this.heroSeat] && this.seats[this.heroSeat].kind === 'human' ? this.seats[this.heroSeat].chips : this.startChips
    this.seats = Array.from({ length: this.n }, (_, i) => this._newSeat(i))
    const hero = this.seats[this.heroSeat]
    hero.kind = 'human'; hero.name = '나'; hero.chips = keepHeroChips
    // 좌석 간격을 고르게: 총 인원 m=aiCount+1 을 n 개 좌석에 균등 배치
    const m = aiCount + 1
    let ai = 0
    for (let j = 1; j < m; j++) {
      const idx = (this.heroSeat + Math.round((j * this.n) / m)) % this.n
      const s = this.seats[idx]
      s.kind = 'ai'; s.name = this.names[ai % this.names.length]; s.chips = this.startChips; s.style = AI_STYLES[ai % AI_STYLES.length]
      ai++
    }
    this.phase = 'idle'; this.community = []
  }

  /* ───────── 조회 ───────── */
  get hero() { return this.seats[this.heroSeat] }
  _occupied() { return this.seats.filter((s) => s.kind !== 'empty') }
  _live() { return this.seats.filter((s) => s.inHand && !s.folded) }
  get pot() { return this.seats.reduce((a, s) => a + s.handBet, 0) }
  get toCall() { const h = this.hero; return h.inHand && !h.folded ? Math.min(h.chips, this.currentBet - h.roundBet) : 0 }
  get canAct() { return this.current === this.heroSeat && this.phase !== 'idle' && this.phase !== 'showdown' }
  _canRaiseSeat(s) {
    if (s.allIn || s.chips <= this.currentBet - s.roundBet) return false
    return s.actedSeq < this.raiseSeq || !s.acted // 완전 레이즈를 아직 보지 못했으면 재레이즈 불가(불완전 올인 뒤)
  }
  get canRaise() { return this.canAct && this._canRaiseSeat(this.hero) }
  /** 내 레이즈의 최소/최대 "총 베팅액(이번 라운드)" */
  get minRaiseTo() { const h = this.hero; return Math.min(h.roundBet + h.chips, this.currentBet + this.minRaiseSize) }
  get maxRaiseTo() { const h = this.hero; return h.roundBet + h.chips }

  snapshot() {
    return {
      phase: this.phase, button: this.button, current: this.current, pot: this.pot, community: this.community.map(clone),
      currentBet: this.currentBet, minRaiseTo: this.minRaiseTo, maxRaiseTo: this.maxRaiseTo, toCall: this.toCall, canRaise: this.canRaise,
      result: this.lastResult,
      seats: this.seats.map((s) => ({
        seat: s.seat, kind: s.kind, name: s.name, chips: s.chips, inHand: s.inHand, folded: s.folded, allIn: s.allIn,
        roundBet: s.roundBet, handBet: s.handBet, lastAction: s.lastAction,
        hole: (s.seat === this.heroSeat || (this.phase === 'showdown' && !s.folded && this.lastResult && this.lastResult.showdown)) ? s.hole.map(clone) : s.hole.map(() => null),
      })),
    }
  }

  /** 내 현재 핸드 강도(0~1): 화면의 "핸드 강도" 막대용 */
  get heroStrength() { const h = this.hero; return h.hole.length === 2 ? handStrength(h.hole, this.community) : 0 }

  /* ───────── 순서 유틸 ───────── */
  _next(from, pred) {
    for (let k = 1; k <= this.n; k++) { const s = this.seats[(from + k) % this.n]; if (pred(s)) return s.seat }
    return null
  }
  _needsAction(s) { return s.inHand && !s.folded && !s.allIn && (s.roundBet < this.currentBet || !s.acted) }

  /* ───────── 판 시작 ───────── */
  startHand() {
    if (this.phase !== 'idle' && this.phase !== 'showdown') return null
    const ev = []
    // AI 리필 (연습용), 내 칩이 BB 미만이면 시작 불가
    for (const s of this._occupied()) {
      if (s.kind === 'ai' && s.chips < this.bigBlind) { s.chips = this.startChips; ev.push({ type: 'rebuy', seat: s.seat, chips: s.chips }) }
    }
    if (this.hero.chips < this.bigBlind) return null
    const players = this._occupied().filter((s) => s.chips >= this.bigBlind)
    if (players.length < 2) return null

    for (const s of this.seats) { s.hole = []; s.folded = false; s.allIn = false; s.roundBet = 0; s.handBet = 0; s.acted = false; s.actedSeq = -1; s.lastAction = ''; s.inHand = s.kind !== 'empty' && s.chips >= this.bigBlind }
    this.community = []; this.lastResult = null
    this.deck = shuffle(makeDeck(), this.rng)
    // 버튼: 판마다 다음 참가자
    const inHand = (s) => s.inHand
    this.button = this._next(this.button < 0 ? this.n - 1 : this.button, inHand)
    const heads = this._live().length === 2
    const sb = heads ? this.button : this._next(this.button, inHand)
    const bb = this._next(sb, inHand)
    this.phase = 'preflop'; this.currentBet = 0; this.minRaiseSize = this.bigBlind; this.raiseSeq = 0; this.raisesThisRound = 0
    ev.push({ type: 'handStart', button: this.button, sb, bb, seats: this.seats.map((s) => s.inHand), chips: this.seats.map((s) => s.chips) })
    this._post(sb, this.blinds.small, ev)
    this._post(bb, this.blinds.big, ev)
    this.currentBet = Math.max(this.seats[sb].roundBet, this.seats[bb].roundBet)
    // 홀카드 2장씩 (SB 부터 시계 방향)
    const order = []
    let at = sb
    for (let k = 0; k < this._live().length; k++) { order.push(at); at = this._next(at, inHand) }
    for (let r = 0; r < 2; r++) for (const sid of order) {
      const card = this.deck.pop(); this.seats[sid].hole.push(card)
      ev.push({ type: 'deal', seat: sid, index: r, card: clone(card), hidden: sid !== this.heroSeat })
    }
    this.current = heads ? sb : this._next(bb, (s) => s.inHand && !s.allIn)
    this._settleAfterAction(ev, true)
    return ev
  }

  _post(seat, amount, ev) {
    const s = this.seats[seat]
    const a = Math.min(amount, s.chips)
    s.chips -= a; s.roundBet += a; s.handBet += a
    if (s.chips === 0) s.allIn = true
    ev.push({ type: 'blind', seat, amount: a, chips: s.chips, bet: s.roundBet, pot: this.pot })
  }

  /* ───────── 행동 ───────── */
  _apply(seat, action, raiseTo, ev) {
    const s = this.seats[seat]
    const toCall = Math.max(0, this.currentBet - s.roundBet)
    let amount = 0
    if (action === 'fold') { s.folded = true; s.lastAction = '폴드' }
    else if (action === 'check' || action === 'call') {
      amount = Math.min(toCall, s.chips)
      s.lastAction = toCall === 0 ? '체크' : (amount < toCall || amount === s.chips ? '올인' : '콜')
    } else if (action === 'raise') {
      const target = Math.max(raiseTo, this.currentBet)
      amount = Math.min(target - s.roundBet, s.chips)
      const newBet = s.roundBet + amount
      const inc = newBet - this.currentBet
      if (inc <= 0) { s.lastAction = amount === s.chips ? '올인' : '콜' }
      else {
        if (inc >= this.minRaiseSize) { this.minRaiseSize = inc; this.raiseSeq++; this.raisesThisRound++ }
        s.lastAction = newBet === s.roundBet + s.chips && amount === s.chips ? '올인' : (this.currentBet === 0 ? '베팅' : '레이즈')
        this.currentBet = newBet
      }
    } else throw new Error('unknown action ' + action)
    s.chips -= amount; s.roundBet += amount; s.handBet += amount
    if (s.chips === 0 && !s.folded) s.allIn = true
    s.acted = true; s.actedSeq = this.raiseSeq
    ev.push({ type: 'action', seat, action: s.lastAction === '올인' ? 'allin' : action, label: s.lastAction, amount, chips: s.chips, bet: s.roundBet, pot: this.pot, allIn: s.allIn })
  }

  /** 행동 이후 흐름: 다음 차례/라운드 종료/쇼다운 처리 */
  _settleAfterAction(ev, justStarted = false) {
    for (let guard = 0; guard < 400; guard++) {
      const live = this._live()
      if (live.length === 1) { this._awardUncontested(live[0], ev); return }
      // 아직 행동해야 하는 사람
      const nxt = justStarted && this.current != null && this._needsAction(this.seats[this.current]) ? this.current : this._next(this.current ?? this.button, (s) => this._needsAction(s))
      justStarted = false
      if (nxt != null) {
        this.current = nxt
        const s = this.seats[nxt]
        if (s.kind === 'human') { ev.push({ type: 'turn', seat: nxt }); return }
        this._aiAct(nxt, ev)
        continue
      }
      // 라운드 종료
      this._endRound(ev)
      if (this.phase === 'showdown') return
    }
  }

  _aiAct(seat, ev) {
    const s = this.seats[seat]
    ev.push({ type: 'thinking', seat })
    const toCall = Math.min(s.chips, this.currentBet - s.roundBet)
    const opp = this._live().length - 1
    let strength = handStrength(s.hole, this.community) + s.style - 0.02 * Math.max(0, opp - 1)
    if (this.rng() < 0.05) strength += 0.25 // 가끔 블러프성 어그레션
    strength = Math.max(0, Math.min(0.99, strength))
    const d = aiDecide(strength, toCall, this.pot, s.chips, this.bigBlind)
    let action = d.action
    let raiseTo = 0
    if (action === 'raise') {
      if (!this._canRaiseSeat(s) || this.raisesThisRound >= MAX_RAISES_PER_ROUND || s.chips <= toCall) action = toCall > 0 ? 'call' : 'check'
      else {
        const base = Math.max(s.roundBet + d.amount, this.currentBet + this.minRaiseSize)
        raiseTo = Math.min(base, s.roundBet + s.chips)
      }
    }
    if (action === 'call' && toCall === 0) action = 'check'
    if (action === 'fold' && toCall === 0) action = 'check'
    this._apply(seat, action, raiseTo, ev)
  }

  _endRound(ev) {
    const potNow = this.pot
    ev.push({ type: 'roundEnd', pot: potNow })
    for (const s of this.seats) { s.roundBet = 0; s.acted = false; s.actedSeq = -1; if (s.inHand && !s.folded && !s.allIn) s.lastAction = '' }
    this.currentBet = 0; this.minRaiseSize = this.bigBlind; this.raiseSeq = 0; this.raisesThisRound = 0
    const next = { preflop: 'flop', flop: 'turn', turn: 'river', river: 'showdown' }[this.phase]
    if (next === 'showdown') { this._showdown(ev); return }
    const cnt = next === 'flop' ? 3 : 1
    const from = this.community.length
    this.deck.pop() // 번 카드
    const cards = []
    for (let i = 0; i < cnt; i++) cards.push(this.deck.pop())
    this.community.push(...cards)
    this.phase = next
    ev.push({ type: 'community', phase: next, from, cards: cards.map(clone) })
    // 첫 행동자: 버튼 다음 생존·비올인
    this.current = this.button
    const canBet = this._live().filter((s) => !s.allIn)
    if (canBet.length <= 1) {
      // 더 이상 베팅할 사람이 없으면 남은 보드를 모두 깔고 쇼다운
      this._endRound(ev)
    }
  }

  _awardUncontested(winner, ev) {
    const pot = this.pot
    winner.chips += pot
    const pots = [{ amount: pot, winners: [winner.seat], eligible: [winner.seat] }]
    ev.push({ type: 'roundEnd', pot })
    this._finish(ev, { pots, showdown: false, reveals: [] })
  }

  _showdown(ev) {
    this.phase = 'showdown'
    const live = this._live()
    const scores = new Map()
    const reveals = live.map((s) => { const sc = bestHand7([...s.hole, ...this.community]); scores.set(s.seat, sc); return { seat: s.seat, hole: s.hole.map(clone), score: sc, name: handName(sc) } })
    ev.push({ type: 'showdown', reveals: reveals.map((r) => ({ seat: r.seat, hole: r.hole, name: r.name })) })
    const pots = this._buildPots()
    // 승자 결정
    const order = []
    let at = this.button
    for (let k = 0; k < this.n; k++) { at = (at + 1) % this.n; order.push(at) }
    for (const p of pots) {
      let best = null; let winners = []
      for (const sid of p.eligible) {
        const sc = scores.get(sid)
        if (!best || compareScore(sc, best) > 0) { best = sc; winners = [sid] } else if (compareScore(sc, best) === 0) winners.push(sid)
      }
      const share = Math.floor(p.amount / winners.length)
      let rest = p.amount - share * winners.length
      const sorted = order.filter((sid) => winners.includes(sid))
      p.winners = sorted
      p.shares = Object.fromEntries(sorted.map((sid) => [sid, share]))
      for (const sid of sorted) { if (rest > 0) { p.shares[sid] += 1; rest-- } }
      for (const sid of sorted) this.seats[sid].chips += p.shares[sid]
      p.handName = best ? handName(best) : ''
    }
    this._finish(ev, { pots, showdown: true, reveals: reveals.map((r) => ({ seat: r.seat, name: r.name })) })
  }

  /** 총 투입액 기준 사이드 팟 구성 */
  _buildPots() {
    const contrib = this.seats.filter((s) => s.handBet > 0)
    const live = this._live()
    const levels = [...new Set(live.map((s) => s.handBet))].sort((a, b) => a - b)
    const pots = []
    let prev = 0
    levels.forEach((lvl, i) => {
      let amount = 0
      for (const s of contrib) amount += Math.max(0, Math.min(s.handBet, lvl) - Math.min(s.handBet, prev))
      const eligible = live.filter((s) => s.handBet >= lvl).map((s) => s.seat)
      if (i === levels.length - 1) {
        // 마지막 층 위로 낸 폴드자의 초과분(드문 경우)은 마지막 팟에 포함
        for (const s of contrib) amount += Math.max(0, s.handBet - Math.max(lvl, prev)) * (s.folded ? 1 : 0)
      }
      if (amount > 0) pots.push({ amount, eligible })
      prev = lvl
    })
    return pots
  }

  _finish(ev, { pots, showdown, reveals }) {
    this.phase = 'showdown'
    this.current = null
    const chipsAfter = this.seats.map((s) => s.chips)
    const heroWon = pots.reduce((a, p) => a + ((p.shares && p.shares[this.heroSeat]) || (p.winners.includes(this.heroSeat) && !p.shares ? p.amount : 0)), 0)
    const heroPaid = this.hero.handBet
    this.lastResult = { showdown, pots: pots.map((p) => ({ amount: p.amount, winners: p.winners, shares: p.shares || null, handName: p.handName || '' })), heroNet: heroWon - heroPaid, reveals }
    ev.push({ type: 'payout', pots: this.lastResult.pots, chipsAfter, reveals })
    ev.push({ type: 'end', ...this.lastResult, chipsAfter, community: this.community.map(clone) })
    for (const s of this.seats) { if (s.inHand && !s.folded && showdown) s.lastAction = '' }
  }

  /* ───────── 내 행동 ───────── */
  _heroAct(action, raiseTo) {
    if (!this.canAct) return null
    const ev = []
    const h = this.hero
    if (action === 'raise') {
      if (!this._canRaiseSeat(h)) action = this.toCall > 0 ? 'call' : 'check'
      else raiseTo = Math.max(this.minRaiseTo, Math.min(this.maxRaiseTo, Math.floor(raiseTo)))
    }
    if (action === 'call' && this.currentBet - h.roundBet <= 0) action = 'check'
    this._apply(this.heroSeat, action, raiseTo, ev)
    this._settleAfterAction(ev)
    return ev
  }
  fold() { return this._heroAct('fold') }
  call() { return this._heroAct('call') }
  raise(to) { return this._heroAct('raise', to) }

  /** 연습 칩 리셋(내 칩만): 내 칩을 시작 칩으로, AI 도 시작 칩으로 */
  reset(chips = this.startChips) {
    for (const s of this._occupied()) s.chips = s.kind === 'human' ? chips : this.startChips
    this.phase = 'idle'; this.community = []; this.current = null; this.lastResult = null; this.button = -1
    for (const s of this.seats) { s.hole = []; s.inHand = false; s.folded = false; s.allIn = false; s.roundBet = 0; s.handBet = 0; s.lastAction = '' }
  }
}

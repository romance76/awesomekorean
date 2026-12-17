/**
 * 블랙잭 N좌석 테이블 엔진 (최대 6좌석, 순수 JS — Vue/Three.js/네트워크/지갑 의존 없음)
 *
 * 규칙은 기존 engine.js(1인용)와 동일하다:
 *   52장 단일 덱 매 라운드 셔플, A=11/1, 딜러 16 이하 히트·17 이상 스탠드(소프트 17 포함), 블랙잭 3:2(소수점 버림),
 *   더블 다운(첫 두 장·잔액 ≥ 베팅×2·정확히 1장), 스플릿/인슈어런스/딜러 피크 없음, 히트 후 21 이어도 자동 스탠드 없음.
 *   첫 두 장이 21 이면 그 좌석은 "블랙잭": 딜러도 첫 두 장이 21 이면 push, 아니면 3:2.
 *
 * 다인 테이블 추가 규칙:
 *   - 좌석마다 독립적인 베팅/손패/정산. 좌석 번호 순서대로 차례를 진행한다.
 *   - 딜러는 "스탠드한 좌석이 하나라도 있을 때만" 히트한다 (전원 버스트/블랙잭이면 홀카드만 공개).
 *   - [카드 독립성] 라운드 시작 때 덱을 이렇게 나눈다:  초기 딜 → 좌석별 히트 큐(좌석당 4장) → 딜러 큐(6장) → 예비.
 *     좌석의 히트/더블 카드와 딜러 카드는 각자의 큐에서만 나오므로, 다른 좌석(AI 포함)의 행동이 내 카드나 결과를
 *     바꾸지 못한다. (큐가 바닥나는 극히 드문 경우에만 예비 덱에서 가져온다 — 그 경우만 독립성이 깨질 수 있음)
 *   - AI 는 별도 RNG(aiRng)를 쓰므로 AI 결정이 덱 셔플에 영향을 주지 않는다.
 *
 * 이 엔진은 결과를 동기적으로 확정하고 이벤트 목록을 반환한다. 3D 는 이벤트를 재생만 한다.
 */
import { buildDeck, shuffle, handScore, MIN_BET } from './engine.js'
import { decideAction, decideBet } from './ai/basicStrategy.js'

export const SEAT_COUNT = 6
export const SEAT_QUEUE_LEN = 4
export const DEALER_QUEUE_LEN = 6

const clone = (c) => ({ rank: c.rank, suit: c.suit })

export class BlackjackTableEngine {
  /**
   * @param {object} o
   * @param {Array<{name:string, controller:'human'|'ai'|'empty', chips?:number, style?:string}>} o.seats 길이 6
   */
  constructor({ seats, rng = Math.random, aiRng = Math.random, deck = null, deckPlan = null, minBet = MIN_BET, aiMistake = 0.06 } = {}) {
    if (!seats || seats.length !== SEAT_COUNT) throw new Error('seats must have length ' + SEAT_COUNT)
    this.rng = rng
    this.aiRng = aiRng
    this._fixedDeck = deck
    this._plan = deckPlan
    this.minBet = minBet
    this.aiMistake = aiMistake
    this.seats = seats.map((s, i) => ({
      index: i, name: s.name || `Seat ${i + 1}`, controller: s.controller || 'empty', style: s.style || 'basic',
      chips: Math.max(0, Math.floor(s.chips || 0)), bet: 0, lastBet: 0, hand: [], status: 'idle', doubled: false, result: null, delta: 0,
    }))
    this.dealer = { hand: [], holeHidden: false }
    this.phase = 'betting' // betting | playing | settled
    this.current = null
    this.round = 0
    this.queues = null
  }

  /* ───────── 조회 ───────── */
  seat(i) { return this.seats[i] }
  playerScore(i) { return handScore(this.seats[i].hand) }
  get dealerScore() { return handScore(this.dealer.holeHidden ? this.dealer.hand.slice(0, 1) : this.dealer.hand) }
  activeSeats() { return this.seats.filter((s) => s.bet >= this.minBet && s.status !== 'idle') }
  canDouble(i) { const s = this.seats[i]; return this.phase === 'playing' && this.current === i && s.status === 'playing' && s.hand.length === 2 && s.chips >= s.bet * 2 }
  canAct(i) { return this.phase === 'playing' && this.current === i && this.seats[i].status === 'playing' }

  snapshot() {
    return {
      phase: this.phase, current: this.current, round: this.round,
      dealer: { hand: this.dealer.hand.map(clone), holeHidden: this.dealer.holeHidden, score: this.dealerScore },
      seats: this.seats.map((s) => ({ index: s.index, name: s.name, controller: s.controller, chips: s.chips, bet: s.bet, status: s.status, hand: s.hand.map(clone), score: handScore(s.hand), result: s.result, delta: s.delta })),
    }
  }

  /* ───────── 베팅 ───────── */
  setBet(i, amount) {
    const s = this.seats[i]
    if (this.phase !== 'betting' || !s || s.controller === 'empty') return false
    const a = Math.floor(Number(amount))
    if (!Number.isFinite(a) || a < 0 || a > s.chips) return false
    s.bet = a
    return true
  }
  addBet(i, amount) { return this.setBet(i, this.seats[i].bet + Math.floor(Number(amount) || 0)) }
  repeatBet(i) { const s = this.seats[i]; return this.setBet(i, Math.min(s.lastBet, s.chips)) }

  /** AI 좌석 자동 베팅 (별도 RNG — 셔플과 무관) */
  placeAiBets() {
    for (const s of this.seats) if (s.controller === 'ai') { s.bet = 0; s.bet = decideBet({ chips: s.chips, minBet: this.minBet, rng: this.aiRng }) }
  }

  /* ───────── 딜 ───────── */
  _drawFrom(list) {
    const c = list && list.length ? list.shift() : this.queues.reserve.pop()
    if (!c) throw new Error('deck exhausted')
    return clone(c)
  }
  _seatCard(i) { return this._drawFrom(this.queues.seat[i]) }
  _dealerCard() { return this._drawFrom(this.queues.dealer) }

  _buildQueues(active) {
    const plan = this._plan; this._plan = null
    if (plan) {
      return { initial: plan.initial.map(clone), seat: Object.fromEntries(Object.entries(plan.seatHits || {}).map(([k, v]) => [Number(k), v.map(clone)])), dealer: (plan.dealerHits || []).map(clone), reserve: (plan.reserve || []).map(clone).reverse() }
    }
    const d = this._fixedDeck ? this._fixedDeck.map(clone) : shuffle(buildDeck(), this.rng)
    this._fixedDeck = null
    const pop = () => d.pop()
    const nInitial = active.length * 2 + 2
    const initial = Array.from({ length: nInitial }, pop)
    const seat = {}
    for (const s of active) seat[s.index] = Array.from({ length: SEAT_QUEUE_LEN }, pop)
    const dealer = Array.from({ length: DEALER_QUEUE_LEN }, pop)
    return { initial, seat, dealer, reserve: d }
  }

  deal() {
    if (this.phase !== 'betting') return null
    const active = this.seats.filter((s) => s.controller !== 'empty' && s.bet >= this.minBet && s.bet <= s.chips)
    if (!active.length) return null
    this.round++
    for (const s of this.seats) { s.hand = []; s.status = (active.includes(s)) ? 'ready' : 'idle'; s.doubled = false; s.result = null; s.delta = 0 }
    this.dealer = { hand: [], holeHidden: false }
    this.queues = this._buildQueues(active)
    const events = [{ type: 'roundStart', bets: Object.fromEntries(active.map((s) => [s.index, s.bet])) }]
    let k = 0
    const next = () => this.queues.initial[k++]
    for (let r = 0; r < 2; r++) {
      for (const s of active) {
        const c = next(); s.hand.push(c)
        events.push({ type: 'deal', who: 'seat', seat: s.index, index: r, card: clone(c), faceUp: true })
      }
      const dc = next(); this.dealer.hand.push(dc)
      const hole = r === 1
      if (hole) this.dealer.holeHidden = true
      events.push({ type: 'deal', who: 'dealer', index: r, card: clone(dc), faceUp: !hole })
    }
    this.phase = 'playing'
    for (const s of active) s.status = handScore(s.hand) === 21 ? 'blackjack' : 'playing'
    this.current = null
    events.push(...this._advance(-1))
    return events
  }

  /** from 다음 좌석부터 차례가 필요한 좌석을 찾고, 없으면 딜러 단계로 */
  _advance(from) {
    const nx = this.seats.find((s) => s.index > from && s.status === 'playing')
    if (nx) { this.current = nx.index; return [{ type: 'turn', seat: nx.index }] }
    this.current = null
    return this._dealerPhase()
  }

  /* ───────── 좌석 액션 ───────── */
  act(i, action) {
    if (!this.canAct(i)) return null
    const s = this.seats[i]
    const events = [{ type: 'action', seat: i, action }]
    if (action === 'stand') {
      s.status = 'stood'
      return events.concat(this._advance(i))
    }
    if (action === 'hit') {
      const c = this._seatCard(i); s.hand.push(c)
      events.push({ type: 'deal', who: 'seat', seat: i, index: s.hand.length - 1, card: clone(c), faceUp: true })
      if (handScore(s.hand) > 21) { s.status = 'bust'; return events.concat(this._advance(i)) }
      return events // 같은 좌석이 계속 (21 이어도 자동 스탠드 없음: 기존 규칙)
    }
    if (action === 'double') {
      if (!this.canDouble(i)) return null
      s.bet *= 2; s.doubled = true
      events[0].bet = s.bet
      const c = this._seatCard(i); s.hand.push(c)
      events.push({ type: 'deal', who: 'seat', seat: i, index: s.hand.length - 1, card: clone(c), faceUp: true })
      s.status = handScore(s.hand) > 21 ? 'bust' : 'stood'
      return events.concat(this._advance(i))
    }
    return null
  }

  /** 현재 차례가 AI 좌석이면 그 좌석의 액션 하나를 수행 */
  aiAct() {
    const i = this.current
    if (i == null || this.seats[i].controller !== 'ai') return null
    const s = this.seats[i]
    const action = decideAction({ cards: s.hand, upcard: this.dealer.hand[0], canDouble: this.canDouble(i), style: s.style, rng: this.aiRng, mistake: this.aiMistake })
    return this.act(i, action)
  }

  /* ───────── 딜러/정산 ───────── */
  _dealerPhase() {
    const events = []
    if (this.dealer.holeHidden) { this.dealer.holeHidden = false; events.push({ type: 'reveal', index: 1, card: clone(this.dealer.hand[1]) }) }
    const anyStood = this.seats.some((s) => s.status === 'stood')
    if (anyStood) {
      while (handScore(this.dealer.hand) < 17) {
        const c = this._dealerCard(); this.dealer.hand.push(c)
        events.push({ type: 'deal', who: 'dealer', index: this.dealer.hand.length - 1, card: clone(c), faceUp: true })
      }
    }
    const ds = handScore(this.dealer.hand)
    const dealerNatural = this.dealer.hand.length === 2 && ds === 21
    for (const s of this.seats) {
      if (s.status === 'idle') continue
      const before = s.chips
      let res
      if (s.status === 'blackjack') res = dealerNatural ? 'push' : 'blackjack'
      else if (s.status === 'bust') res = 'bust'
      else {
        const ps = handScore(s.hand)
        res = ds > 21 ? 'win' : ps > ds ? 'win' : ps === ds ? 'push' : 'lose'
      }
      if (res === 'blackjack') s.chips += Math.floor(s.bet * 1.5)
      else if (res === 'win') s.chips += s.bet
      else if (res === 'lose' || res === 'bust') s.chips -= s.bet
      if (s.chips <= 0) s.chips = 0
      s.delta = s.chips - before; s.result = res
      events.push({ type: 'seatResult', seat: s.index, result: res, bet: s.bet, delta: s.delta, chipsAfter: s.chips, score: handScore(s.hand) })
    }
    for (const s of this.seats) if (s.status !== 'idle') s.lastBet = s.doubled ? Math.floor(s.bet / 2) : s.bet
    this.phase = 'settled'
    events.push({ type: 'roundEnd', dealerScore: ds })
    return events
  }

  /** 다음 라운드 준비. 파산한 AI 는 다시 10,000 으로 합류, 사람 좌석은 호출 측이 리셋 여부를 결정 */
  nextRound({ aiRebuy = 10000 } = {}) {
    if (this.phase !== 'settled') return false
    this.phase = 'betting'
    this.current = null
    this.dealer = { hand: [], holeHidden: false }
    for (const s of this.seats) {
      s.hand = []; s.status = 'idle'; s.doubled = false; s.bet = 0; s.result = null; s.delta = 0
      if (s.controller === 'ai' && s.chips < this.minBet) s.chips = aiRebuy
      if (s.controller === 'human') this.repeatBet(s.index)
    }
    return true
  }
}

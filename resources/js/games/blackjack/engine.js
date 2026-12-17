/**
 * Blackjack 규칙 엔진 (순수 JS — Vue/Three.js/네트워크/지갑 의존 없음)
 *
 * 기존 pages/games/Blackjack.vue 의 규칙을 그대로 옮긴 것이다.
 *   - 52장 단일 덱, 매 판 Fisher–Yates 셔플, deck.pop() 순서로 배분
 *   - 딜 순서: 플레이어 → 딜러 → 플레이어 → 딜러
 *   - A=11(필요 시 1), J/Q/K=10
 *   - 딜러는 16 이하 히트, 17 이상(소프트 17 포함) 스탠드
 *   - 처음 두 장이 21 이면 즉시 정산: 딜러도 21 → push, 아니면 blackjack(3:2, 소수점 버림)
 *   - 더블 다운: 첫 두 장일 때만, 잔액 ≥ 베팅×2, 정확히 1장 받고 자동 스탠드(버스트 시 즉시 패배)
 *   - 칩은 정산 시점에만 증감(push 는 변동 없음), 0 미만으로는 내려가지 않음
 *   - 스플릿/인슈어런스/서렌더/딜러 피크 없음 (기존과 동일)
 *
 * 문서화된 차이(필수 차이, 결과에 영향 없음):
 *   1) 기존 UI 는 딜러 카드 2장을 모두 뒷면으로 깔았지만, 여기서는 첫 장을 공개(upcard)하고
 *      두 번째 장만 뒷면(hole card)으로 둔다. 규칙·결과는 동일하다.
 *   2) 베팅은 고정 4종 버튼 대신 임의 금액(MIN_BET 단위)을 허용한다.
 *   3) 더블 다운 후 다음 판의 기본 베팅은 "더블 이전 금액"으로 복귀한다
 *      (기존은 두 배가 된 값이 그대로 남던 부수 동작).
 *
 * 이 엔진은 결과를 동기적으로 전부 확정하고 "이벤트 목록"을 반환한다.
 * 3D 연출은 이벤트를 재생할 뿐이며, 연출 타이밍은 결과에 어떤 영향도 주지 않는다.
 */

export const SUITS = ['♠', '♥', '♦', '♣']
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']

export const PRACTICE_START_CHIPS = 10000
export const MIN_BET = 100

export function buildDeck() {
  const d = []
  for (const suit of SUITS) for (const rank of RANKS) d.push({ suit, rank })
  return d
}

export function shuffle(arr, rng = Math.random) {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export function cardValue(rank) {
  if (rank === 'J' || rank === 'Q' || rank === 'K') return 10
  if (rank === 'A') return 11
  return parseInt(rank, 10)
}

/** 카드 배열의 점수. 뒷면 카드는 호출 측이 미리 제외해서 넘긴다. */
export function handScore(cards) {
  let score = 0
  let aces = 0
  for (const c of cards) {
    score += cardValue(c.rank)
    if (c.rank === 'A') aces++
  }
  while (score > 21 && aces > 0) { score -= 10; aces-- }
  return score
}

const clone = (c) => ({ suit: c.suit, rank: c.rank })

export class BlackjackEngine {
  /**
   * @param {object} o
   * @param {number} [o.chips]   연습용 가상 칩 (실제 포인트와 무관)
   * @param {() => number} [o.rng]
   * @param {Array|null} [o.deck] 테스트용: 고정 덱 (pop 순서로 사용, 마지막 원소가 첫 카드)
   */
  constructor({ chips = PRACTICE_START_CHIPS, rng = Math.random, deck = null } = {}) {
    this.rng = rng
    this._fixedDeck = deck
    this.chips = Math.max(0, Math.floor(chips))
    this.bet = 0
    this.lastBet = Math.min(500, this.chips)
    this.phase = 'betting' // betting | player | done
    this.deck = []
    this.player = []
    this.dealer = []
    this.holeHidden = false
    this.result = null // blackjack | win | push | lose | bust
    this.delta = 0
    this.doubled = false
  }

  /* ───────── 조회 ───────── */
  get playerScore() { return handScore(this.player) }
  /** 뒷면 카드를 제외한 딜러 점수 (기존 UI 와 같은 표시 규칙) */
  get dealerScore() { return handScore(this.holeHidden ? this.dealer.slice(0, 1) : this.dealer) }
  /** 화면에 보여줄 사용 가능 잔액: 라운드 진행 중에는 베팅액이 묶여 있다 */
  get available() { return this.phase === 'player' ? this.chips - this.bet : this.chips }
  get canDouble() {
    return this.phase === 'player' && this.player.length === 2 && this.chips >= this.bet * 2
  }
  get canHit() { return this.phase === 'player' }
  get canStand() { return this.phase === 'player' }
  get canDeal() { return this.phase === 'betting' && this.bet >= MIN_BET && this.bet <= this.chips }

  snapshot() {
    return {
      phase: this.phase,
      chips: this.chips,
      available: this.available,
      bet: this.bet,
      player: this.player.map(clone),
      dealer: this.dealer.map(clone),
      holeHidden: this.holeHidden,
      playerScore: this.playerScore,
      dealerScore: this.dealerScore,
      result: this.result,
      delta: this.delta,
      canDouble: this.canDouble,
      canDeal: this.canDeal,
    }
  }

  /* ───────── 베팅 ───────── */
  setBet(amount) {
    if (this.phase !== 'betting') return false
    const a = Math.floor(Number(amount))
    if (!Number.isFinite(a) || a < 0 || a > this.chips) return false
    this.bet = a
    return true
  }
  addBet(amount) {
    return this.setBet(this.bet + Math.floor(Number(amount) || 0))
  }
  clearBet() { return this.setBet(0) }

  /** 이전 판 베팅 복원 (잔액 한도 안에서) */
  repeatBet() {
    return this.setBet(Math.min(this.lastBet, this.chips))
  }

  /** 정산 후 다음 판 준비 */
  nextRound() {
    if (this.phase !== 'done') return false
    this.phase = 'betting'
    this.result = null
    this.delta = 0
    this.player = []
    this.dealer = []
    this.holeHidden = false
    this.doubled = false
    this.bet = 0
    this.repeatBet()
    return true
  }

  reset(chips = PRACTICE_START_CHIPS) {
    this.chips = Math.max(0, Math.floor(chips))
    this.lastBet = Math.min(500, this.chips)
    this.phase = 'betting'
    this.result = null
    this.delta = 0
    this.player = []
    this.dealer = []
    this.holeHidden = false
    this.doubled = false
    this.bet = 0
    this.repeatBet()
  }

  /* ───────── 진행 ───────── */
  _draw() {
    const c = this.deck.pop()
    if (!c) throw new Error('deck exhausted')
    return { suit: c.suit, rank: c.rank }
  }

  /** 딜 시작. 이벤트 배열 반환 (실패 시 null) */
  deal() {
    if (!this.canDeal) return null
    this.deck = this._fixedDeck ? this._fixedDeck.map(clone) : shuffle(buildDeck(), this.rng)
    this._fixedDeck = null
    this.player = []
    this.dealer = []
    this.result = null
    this.delta = 0
    this.doubled = false
    this.phase = 'player'
    this.lastBet = this.bet
    const events = [{ type: 'roundStart', bet: this.bet }]

    const order = ['player', 'dealer', 'player', 'dealer']
    order.forEach((who, i) => {
      const card = this._draw()
      const hand = who === 'player' ? this.player : this.dealer
      hand.push(card)
      const hole = who === 'dealer' && hand.length === 2
      if (hole) this.holeHidden = true
      events.push({ type: 'deal', who, card: clone(card), index: hand.length - 1, faceUp: !hole, step: i })
    })

    if (this.playerScore === 21) {
      events.push(...this._revealDealer())
      events.push(this._settle(this.dealerScore === 21 ? 'push' : 'blackjack'))
    }
    return events
  }

  hit() {
    if (!this.canHit) return null
    const card = this._draw()
    this.player.push(card)
    const events = [{ type: 'deal', who: 'player', card: clone(card), index: this.player.length - 1, faceUp: true }]
    if (this.playerScore > 21) events.push(this._settle('bust'))
    return events
  }

  stand() {
    if (!this.canStand) return null
    const events = this._revealDealer()
    events.push(...this._dealerPlay())
    return events
  }

  doubleDown() {
    if (!this.canDouble) return null
    this.bet *= 2
    this.doubled = true
    const events = [{ type: 'double', bet: this.bet }]
    const card = this._draw()
    this.player.push(card)
    events.push({ type: 'deal', who: 'player', card: clone(card), index: this.player.length - 1, faceUp: true })
    if (this.playerScore > 21) {
      events.push(this._settle('bust'))
      return events
    }
    events.push(...this._revealDealer())
    events.push(...this._dealerPlay())
    return events
  }

  _revealDealer() {
    if (!this.holeHidden) return []
    this.holeHidden = false
    return [{ type: 'reveal', who: 'dealer', index: 1, card: clone(this.dealer[1]) }]
  }

  _dealerPlay() {
    const events = []
    while (this.dealerScore < 17) {
      const card = this._draw()
      this.dealer.push(card)
      events.push({ type: 'deal', who: 'dealer', card: clone(card), index: this.dealer.length - 1, faceUp: true })
    }
    const ps = this.playerScore
    const ds = this.dealerScore
    let res
    if (ds > 21) res = 'win'
    else if (ps > ds) res = 'win'
    else if (ps === ds) res = 'push'
    else res = 'lose'
    events.push(this._settle(res))
    return events
  }

  _settle(res) {
    const before = this.chips
    this.result = res
    this.phase = 'done'
    if (res === 'blackjack') this.chips += Math.floor(this.bet * 1.5)
    else if (res === 'win') this.chips += this.bet
    else if (res === 'lose' || res === 'bust') this.chips -= this.bet
    if (this.chips <= 0) this.chips = 0
    this.delta = this.chips - before
    if (this.doubled) this.lastBet = Math.floor(this.bet / 2)
    this.lastBet = Math.min(this.lastBet, this.chips)
    return {
      type: 'settle',
      result: res,
      bet: this.bet,
      delta: this.delta,
      chipsBefore: before,
      chipsAfter: this.chips,
      playerScore: this.playerScore,
      dealerScore: handScore(this.dealer),
    }
  }
}

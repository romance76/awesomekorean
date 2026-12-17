/**
 * Texas Hold'em (1:1 헤즈업 vs AI) 규칙 엔진 — 순수 JS (Vue/Three.js/네트워크/지갑 의존 없음)
 *
 * 기존 pages/games/HoldemSolo.vue 의 규칙·AI·핸드 평가를 그대로 옮긴 것이다.
 *   - 52장 덱, 매 판 Fisher–Yates 셔플, deck.pop() 순서: 내 홀카드 2장 → AI 홀카드 2장 → (번 1장 + 플랍 3) → (번+턴) → (번+리버)
 *   - 나 = 스몰블라인드(프리플랍 선행동), AI = 빅블라인드(포스트플랍 선행동). 버튼은 고정(기존과 동일)
 *   - 핸드 평가 7장 중 최고 5장, AI 의사결정(aiDecide)과 강도(handStrength) 공식 동일
 *   - 승자가 팟 전체를 가져감, 동점이면 floor(팟/2) 를 나에게
 *   - 칩이 0 인 쪽이 있으면 다음 startHand() 는 스택 리셋만 수행 (기존 동작)
 *
 * 문서화된 차이 (연습 모드 전환에 필요한 것만):
 *   1) 시작 스택/블라인드: 기존 1,500 / 20·40 (실제 게임머니 잔액으로 시드) → 연습용 가상 칩 10,000 / 블라인드 100·200
 *      (같은 비율 대신 연습 모드 가상 칩 규칙에 맞춤; 값은 생성자 옵션으로 조정 가능)
 *   2) AI 가 "생각하는 시간"(setTimeout)은 엔진에 없다. AI 행동은 이벤트(aiThinking → aiAction)로 즉시 확정되고,
 *      화면이 지연을 연출한다.
 *   3) [버그 수정] AI 의 "추가 칩 0 레이즈"는 콜/체크로 취급한다. 기존 구현은 이 경우 다시 플레이어 차례를 만들어
 *      AI 핸드가 강하면(>0.75) 프리플랍·올인 상황에서 체크/콜을 눌러도 진행되지 않는 무한 루프가 발생했다.
 *
 * 기존 규칙의 알려진 특성(수정하지 않고 보존, 보고서에 명시):
 *   - 포스트플랍에서 AI 가 중간 강도일 때 aiDecide 가 'call'(0 콜)을 반환하면 플레이어에게 차례가 오지 않고 바로 다음 스트리트로 진행
 *   - 올인 금액이 서로 다를 때 사이드 팟 없이 팟 전체를 승자가 가져감
 *   - 블라인드 버튼이 판마다 교대하지 않음
 */

export const SUITS = ['♠', '♥', '♦', '♣']
export const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A']
const RANK_VAL = { 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9, 10: 10, J: 11, Q: 12, K: 13, A: 14 }

export const HOLDEM_START_CHIPS = 10000
export const HOLDEM_BLINDS = { small: 100, big: 200 }

export function makeDeck() {
  const deck = []
  for (const suit of SUITS) for (const rank of RANKS) deck.push({ rank, suit, val: RANK_VAL[rank] })
  return deck
}

export function shuffle(arr, rng = Math.random) {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/* ───────── 핸드 평가 (기존과 동일) ───────── */
function eval5(cards) {
  const vals = cards.map((c) => c.val).sort((a, b) => b - a)
  const suits = cards.map((c) => c.suit)
  const flush = suits.every((s) => s === suits[0])
  const uniqueVals = [...new Set(vals)].sort((a, b) => b - a)
  let straight = false
  let straightHigh = 0
  if (uniqueVals.length >= 5) {
    for (let i = 0; i <= uniqueVals.length - 5; i++) {
      if (uniqueVals[i] - uniqueVals[i + 4] === 4) { straight = true; straightHigh = uniqueVals[i]; break }
    }
  }
  if (!straight && vals.includes(14) && vals.includes(2) && vals.includes(3) && vals.includes(4) && vals.includes(5)) {
    straight = true; straightHigh = 5
  }
  const freq = {}
  for (const v of vals) freq[v] = (freq[v] || 0) + 1
  const counts = Object.entries(freq).map(([v, c]) => [Number(v), c]).sort((a, b) => b[1] - a[1] || b[0] - a[0])
  const c0 = counts[0][1]
  const c1 = counts.length > 1 ? counts[1][1] : 0
  if (flush && straight) {
    if (straightHigh === 14 && vals[4] === 10) return [8, 14]
    return [7, straightHigh]
  }
  if (c0 === 4) return [6, counts[0][0], counts[1][0]]
  if (c0 === 3 && c1 === 2) return [5, counts[0][0], counts[1][0]]
  if (flush) return [4, ...vals]
  if (straight) return [3, straightHigh]
  if (c0 === 3) return [2, counts[0][0], counts[1][0], counts[2][0]]
  if (c0 === 2 && c1 === 2) return [1, counts[0][0], counts[1][0], counts[2][0]]
  if (c0 === 2) return [0.5, counts[0][0], ...counts.slice(1).map((x) => x[0])]
  return [0, ...vals]
}

function combos5(cards) {
  const result = []
  for (let a = 0; a < cards.length - 4; a++)
    for (let b = a + 1; b < cards.length - 3; b++)
      for (let c = b + 1; c < cards.length - 2; c++)
        for (let d = c + 1; d < cards.length - 1; d++)
          for (let e = d + 1; e < cards.length; e++)
            result.push([cards[a], cards[b], cards[c], cards[d], cards[e]])
  return result
}

export function compareScore(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const av = a[i] ?? 0
    const bv = b[i] ?? 0
    if (av > bv) return 1
    if (av < bv) return -1
  }
  return 0
}

export function bestHand7(cards) {
  let best = null
  for (const combo of combos5(cards)) {
    const score = eval5(combo)
    if (!best || compareScore(score, best) > 0) best = score
  }
  return best
}

export function handName(score) {
  const rank = score[0]
  if (rank === 8) return '로열 플러시'
  if (rank === 7) return '스트레이트 플러시'
  if (rank === 6) return '포 오브 어 카인드'
  if (rank === 5) return '풀 하우스'
  if (rank === 4) return '플러시'
  if (rank === 3) return '스트레이트'
  if (rank === 2) return '쓰리 오브 어 카인드'
  if (rank === 1) return '투 페어'
  if (rank === 0.5) return '원 페어'
  return '하이 카드'
}

export function preflopStrength(hole) {
  const [a, b] = hole.map((c) => c.val).sort((x, y) => y - x)
  const suited = hole[0].suit === hole[1].suit
  if (a === b) {
    if (a >= 14) return 0.92
    if (a >= 13) return 0.85
    if (a >= 11) return 0.80
    if (a >= 9) return 0.70
    if (a >= 7) return 0.58
    return 0.45
  }
  const gap = a - b
  let base = 0
  if (a === 14 && b >= 13) base = 0.65
  else if (a === 14 && b >= 11) base = 0.55
  else if (a === 14) base = 0.35
  else if (a >= 13 && b >= 12) base = 0.52
  else if (a >= 12 && b >= 11) base = 0.45
  else if (a >= 11) base = 0.38
  else if (a >= 9) base = 0.28
  else base = 0.15
  if (suited) base += 0.04
  if (gap <= 1) base += 0.03
  return Math.min(base, 0.95)
}

export function handStrength(hole, community) {
  if (community.length === 0) return preflopStrength(hole)
  const score = bestHand7([...hole, ...community])
  const rank = score[0]
  if (rank === 8) return 0.99
  if (rank === 7) return 0.97
  if (rank === 6) return 0.95
  if (rank === 5) return 0.88
  if (rank === 4) return 0.80
  if (rank === 3) return 0.70
  if (rank === 2) return 0.58
  if (rank === 1) return 0.45
  if (rank === 0.5) return 0.30
  return 0.10 + (score[1] - 2) / 12 * 0.15
}

export function aiDecide(strength, toCall, potSize, chips, bigBlind) {
  if (strength > 0.75) {
    const raise = Math.min(Math.max(toCall * 2, bigBlind * 2), chips)
    return { action: 'raise', amount: raise }
  }
  if (strength > 0.5) {
    if (toCall <= potSize * 0.5 && toCall <= chips) return { action: 'call' }
    if (toCall === 0) return { action: 'check' }
    return { action: 'fold' }
  }
  if (strength > 0.3) {
    if (toCall <= bigBlind && toCall <= chips) return { action: 'call' }
    if (toCall === 0) return { action: 'check' }
    return { action: 'fold' }
  }
  if (toCall === 0) return { action: 'check' }
  return { action: 'fold' }
}

const clone = (c) => ({ rank: c.rank, suit: c.suit, val: c.val })

export class HoldemEngine {
  constructor({ chips = HOLDEM_START_CHIPS, blinds = HOLDEM_BLINDS, rng = Math.random, deck = null } = {}) {
    this.rng = rng
    this._fixedDeck = deck
    this.startChips = Math.max(0, Math.floor(chips))
    this.smallBlind = blinds.small
    this.bigBlind = blinds.big
    this.myChips = this.startChips
    this.aiChips = this.startChips
    this._clear()
    this.phase = 'idle'
  }

  _clear() {
    this.deck = []
    this.myHole = []
    this.aiHole = []
    this.community = []
    this.pot = 0
    this.myRoundBet = 0
    this.aiRoundBet = 0
    this.currentBet = 0
    this.myTurn = false
    this.playerActed = false
    this.result = null // { kind, winner, myHandName, aiHandName, pot, delta }
  }

  /* ───────── 조회 ───────── */
  get toCall() { return Math.max(0, this.currentBet - this.myRoundBet) }
  get minRaise() { return Math.max(this.bigBlind * 2, this.toCall * 2) }
  get maxRaise() { return this.myChips }
  get canRaise() { return this.myTurn && this.myChips > this.toCall }
  get inHand() { return this.phase !== 'idle' && this.phase !== 'showdown' }
  get canAct() { return this.inHand && this.myTurn }
  get playerStrength() { return this.myHole.length < 2 ? 0 : handStrength(this.myHole, this.community) }

  snapshot() {
    return {
      phase: this.phase, myChips: this.myChips, aiChips: this.aiChips, pot: this.pot,
      myRoundBet: this.myRoundBet, aiRoundBet: this.aiRoundBet, currentBet: this.currentBet,
      myTurn: this.myTurn, toCall: this.toCall, minRaise: this.minRaise,
      myHole: this.myHole.map(clone), aiHole: this.aiHole.map(clone), community: this.community.map(clone),
      result: this.result,
    }
  }

  reset(chips = this.startChips) {
    this.startChips = Math.max(0, Math.floor(chips))
    this.myChips = this.startChips
    this.aiChips = this.startChips
    this._clear()
    this.phase = 'idle'
  }

  /* ───────── 진행 ───────── */
  startHand() {
    if (this.phase !== 'idle' && this.phase !== 'showdown') return null
    if (this.myChips === 0 || this.aiChips === 0) { this.reset(); return [{ type: 'reset' }] }
    this._clear()
    this.deck = this._fixedDeck ? this._fixedDeck.map((c) => ({ ...c, val: c.val ?? RANK_VAL[c.rank] })) : shuffle(makeDeck(), this.rng)
    this._fixedDeck = null
    this.myHole = [this.deck.pop(), this.deck.pop()]
    this.aiHole = [this.deck.pop(), this.deck.pop()]
    const events = [{ type: 'handStart', myChips: this.myChips, aiChips: this.aiChips }]
    // 연출 순서: 나, AI, 나, AI (카드 배정은 기존 그대로)
    events.push({ type: 'deal', to: 'my', index: 0, card: clone(this.myHole[0]) })
    events.push({ type: 'deal', to: 'ai', index: 0, card: clone(this.aiHole[0]) })
    events.push({ type: 'deal', to: 'my', index: 1, card: clone(this.myHole[1]) })
    events.push({ type: 'deal', to: 'ai', index: 1, card: clone(this.aiHole[1]) })
    const sb = Math.min(this.smallBlind, this.myChips)
    const bb = Math.min(this.bigBlind, this.aiChips)
    this.myChips -= sb
    this.aiChips -= bb
    this.pot = sb + bb
    this.myRoundBet = sb
    this.aiRoundBet = bb
    this.currentBet = bb
    events.push({ type: 'blind', who: 'my', amount: sb, ...this._amounts() }, { type: 'blind', who: 'ai', amount: bb, ...this._amounts() })
    this.phase = 'preflop'
    this.playerActed = false
    this.myTurn = true
    events.push({ type: 'turn' })
    return events
  }

  _placeBet(events, who, amount, action) {
    let actual
    if (who === 'my') {
      actual = Math.min(amount, this.myChips)
      this.myChips -= actual
      this.myRoundBet += actual
      this.pot += actual
      if (this.myRoundBet > this.currentBet) this.currentBet = this.myRoundBet
    } else {
      actual = Math.min(amount, this.aiChips)
      this.aiChips -= actual
      this.aiRoundBet += actual
      this.pot += actual
      if (this.aiRoundBet > this.currentBet) this.currentBet = this.aiRoundBet
    }
    events.push({ type: 'bet', who, amount: actual, action, ...this._amounts() })
  }

  _amounts() {
    return { myChips: this.myChips, aiChips: this.aiChips, pot: this.pot, myRoundBet: this.myRoundBet, aiRoundBet: this.aiRoundBet }
  }

  fold() {
    if (!this.canAct) return null
    const events = []
    this.aiChips += this.pot
    const pot = this.pot
    this._finish(events, { kind: 'fold', winner: 'ai', myHandName: '폴드', aiHandName: '', pot, delta: -this.myRoundBet })
    return events
  }

  /** 체크 또는 콜 */
  call() {
    if (!this.canAct) return null
    const events = []
    this.playerActed = true
    if (this.toCall === 0) {
      events.push({ type: 'bet', who: 'my', amount: 0, action: 'check', ...this._amounts() })
      this.myTurn = false
      if (this.phase === 'preflop') this._aiTurn(events); else this._advance(events)
    } else {
      this._placeBet(events, 'my', this.toCall, 'call')
      this.myTurn = false
      if (this.phase === 'preflop') this._aiTurn(events); else this._advance(events)
    }
    return events
  }

  /** target: 이번 베팅 라운드에서 내가 맞출 총 금액 (기존 raiseAmount 와 동일 의미) */
  raise(target) {
    if (!this.canAct || !this.canRaise) return null
    const t = Math.floor(Number(target))
    if (!Number.isFinite(t)) return null
    const events = []
    this.playerActed = true
    const extra = t - this.myRoundBet
    this._placeBet(events, 'my', Math.max(0, extra), 'raise')
    this.myTurn = false
    this._aiTurn(events)
    return events
  }

  _aiTurn(events) {
    events.push({ type: 'aiThinking' })
    const strength = handStrength(this.aiHole, this.community)
    const aiToCall = Math.max(0, this.currentBet - this.aiRoundBet)
    const d = aiDecide(strength, aiToCall, this.pot, this.aiChips, this.bigBlind)

    if (d.action === 'fold') {
      const pot = this.pot
      this.myChips += this.pot
      events.push({ type: 'aiAction', action: 'fold', amount: 0 })
      this._finish(events, { kind: 'fold', winner: 'my', myHandName: '', aiHandName: '폴드', pot, delta: pot - this.myRoundBet })
      return
    }
    if (d.action === 'raise' && d.amount - this.aiRoundBet <= 0) {
      // 필수 차이(#3): 기존에는 "0칩 레이즈"가 다시 플레이어 차례를 만들어, AI 가 강한 핸드일 때
      // 프리플랍/올인 상황에서 체크·콜을 눌러도 영원히 진행되지 않는 무한 루프가 생겼다.
      // 추가 칩이 없는 레이즈는 콜(또는 체크)로 취급해 정상 진행시킨다.
      events.push({ type: 'aiAction', action: 'call', amount: aiToCall })
      this._placeBet(events, 'ai', aiToCall, 'call')
      this._advance(events)
      return
    }
    if (d.action === 'raise') {
      const extra = d.amount - this.aiRoundBet
      events.push({ type: 'aiAction', action: 'raise', amount: Math.max(0, extra) })
      this._placeBet(events, 'ai', Math.max(0, extra), 'raise')
      this.myTurn = true
      events.push({ type: 'turn' })
      return
    }
    if (d.action === 'call') {
      events.push({ type: 'aiAction', action: 'call', amount: aiToCall })
      this._placeBet(events, 'ai', aiToCall, 'call')
      this._advance(events)
      return
    }
    events.push({ type: 'aiAction', action: 'check', amount: 0 })
    if (!this.playerActed) {
      this.myTurn = true
      events.push({ type: 'turn' })
    } else {
      this._advance(events)
    }
  }

  _advance(events) {
    this.myRoundBet = 0
    this.aiRoundBet = 0
    this.currentBet = 0
    this.playerActed = false
    events.push({ type: 'roundEnd', pot: this.pot, myChips: this.myChips, aiChips: this.aiChips })
    if (this.phase === 'preflop') {
      this.deck.pop()
      this.community = [this.deck.pop(), this.deck.pop(), this.deck.pop()]
      this.phase = 'flop'
      events.push({ type: 'community', phase: 'flop', cards: this.community.map(clone), from: 0 })
      this._aiTurn(events)
    } else if (this.phase === 'flop') {
      this.deck.pop()
      this.community.push(this.deck.pop())
      this.phase = 'turn'
      events.push({ type: 'community', phase: 'turn', cards: [clone(this.community[3])], from: 3 })
      this._aiTurn(events)
    } else if (this.phase === 'turn') {
      this.deck.pop()
      this.community.push(this.deck.pop())
      this.phase = 'river'
      events.push({ type: 'community', phase: 'river', cards: [clone(this.community[4])], from: 4 })
      this._aiTurn(events)
    } else if (this.phase === 'river') {
      this._showdown(events)
    }
  }

  _showdown(events) {
    const myScore = bestHand7([...this.myHole, ...this.community])
    const aiScore = bestHand7([...this.aiHole, ...this.community])
    const cmp = compareScore(myScore, aiScore)
    const pot = this.pot
    const base = { kind: 'showdown', myHandName: handName(myScore), aiHandName: handName(aiScore), pot }
    if (cmp > 0) {
      this.myChips += pot
      this._finish(events, { ...base, winner: 'my', delta: pot - this.myRoundBet })
    } else if (cmp < 0) {
      this.aiChips += pot
      this._finish(events, { ...base, winner: 'ai', delta: -this.myRoundBet })
    } else {
      const half = Math.floor(pot / 2)
      this.myChips += half
      this.aiChips += pot - half
      this._finish(events, { ...base, winner: 'split', delta: 0 })
    }
  }

  _finish(events, res) {
    this.result = res
    this.phase = 'showdown'
    this.myTurn = false
    this.pot = 0
    events.push({
      type: 'end', ...res,
      aiHole: this.aiHole.map(clone),
      myChipsAfter: this.myChips, aiChipsAfter: this.aiChips,
    })
  }
}

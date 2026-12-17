// 실행: node --test resources/js/games/blackjack/__tests__/engineTable.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { BlackjackTableEngine, SEAT_COUNT } from '../engineTable.js'
import { BlackjackEngine, handScore, shuffle, buildDeck } from '../engine.js'
import { decideAction } from '../ai/basicStrategy.js'

const C = (s) => ({ rank: s.slice(0, -1), suit: s.slice(-1) })
const cards = (...a) => a.map(C)
function lcg(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32) }

function seatsOf(def) { // def: {i:{controller,chips,name}}
  return Array.from({ length: SEAT_COUNT }, (_, i) => def[i] ? { name: 'P' + i, chips: 10000, ...def[i] } : { controller: 'empty', name: '-' })
}
// deckPlan 으로 정확한 카드 지정 (initial 은 라운드1: 좌석들, 딜러업, 라운드2: 좌석들, 딜러홀 순서)
function mk(def, plan, bets) {
  const e = new BlackjackTableEngine({ seats: seatsOf(def), deckPlan: plan })
  for (const [i, b] of Object.entries(bets)) e.setBet(Number(i), b)
  return e
}

test('좌석 6개 고정, 빈 좌석은 베팅 불가', () => {
  assert.equal(SEAT_COUNT, 6)
  assert.throws(() => new BlackjackTableEngine({ seats: [] }))
  const e = new BlackjackTableEngine({ seats: seatsOf({ 0: { controller: 'human' } }) })
  assert.equal(e.setBet(3, 100), false)
  assert.equal(e.setBet(0, 100), true)
})

test('딜 순서: 좌석 순서대로 1장 → 딜러 업카드 → 좌석 순서 2장 → 딜러 홀카드(뒷면)', () => {
  const e = mk({ 1: { controller: 'human' }, 4: { controller: 'ai' } },
    { initial: cards('5♠', '9♥', 'K♦', '6♣', '7♥', '2♦') , seatHits: {}, dealerHits: [] }, { 1: 500, 4: 500 })
  // initial: s1c1, s4c1, dealerUp, s1c2, s4c2, dealerHole
  const ev = e.deal()
  const d = ev.filter((x) => x.type === 'deal')
  assert.deepEqual(d.map((x) => (x.who === 'dealer' ? 'D' : 'S' + x.seat)), ['S1', 'S4', 'D', 'S1', 'S4', 'D'])
  assert.deepEqual(d.map((x) => x.faceUp), [true, true, true, true, true, false])
  assert.equal(e.dealerScore, 10) // 홀카드 제외
  assert.equal(e.seats[1].hand.map((c) => c.rank).join(), '5,6'); assert.equal(e.seats[4].hand.map((c) => c.rank).join(), '9,7')
  assert.equal(e.phase, 'playing'); assert.equal(e.current, 1)
})

test('차례: 좌석 번호 순서, 자기 차례가 아니면 행동 거부', () => {
  const e = mk({ 0: { controller: 'human' }, 2: { controller: 'ai' }, 5: { controller: 'ai' } },
    { initial: cards('5♠', '5♥', '5♦', '9♣', '6♠', '6♥', '6♦', '7♣', '4♣'), seatHits: {}, dealerHits: [] }, { 0: 100, 2: 100, 5: 100 })
  e.deal(); assert.equal(e.current, 0)
  assert.equal(e.act(2, 'stand'), null); assert.equal(e.act(5, 'hit'), null)
  e.act(0, 'stand'); assert.equal(e.current, 2)
  e.act(2, 'stand'); assert.equal(e.current, 5)
})

test('히트 카드는 해당 좌석 큐에서만, 딜러 카드는 딜러 큐에서만 나온다 (카드 독립성)', () => {
  const e = mk({ 0: { controller: 'human' }, 1: { controller: 'ai' } },
    { initial: cards('5♠', '5♥', '9♦', '4♣', '6♠', '10♦'), seatHits: { 0: cards('2♠', '3♠'), 1: cards('K♠') }, dealerHits: cards('A♣', 'Q♣') }, { 0: 100, 1: 100 })
  e.deal()
  e.act(0, 'hit'); assert.equal(e.seats[0].hand.at(-1).rank, '2')
  e.act(0, 'hit'); assert.equal(e.seats[0].hand.at(-1).rank, '3')
  e.act(0, 'stand'); e.act(1, 'hit'); assert.equal(e.seats[1].hand.at(-1).rank, 'K') // 다른 좌석이 먼저 히트해도 영향 없음
})

test('블랙잭 3:2(소수점 버림), 딜러 블랙잭이면 push, 딜러 블랙잭 시 일반 좌석은 패배', () => {
  // 좌석0 블랙잭(A K), 좌석1 20, 딜러 A K(블랙잭)
  let e = mk({ 0: { controller: 'human' }, 1: { controller: 'ai' } }, { initial: cards('A♠', 'K♥', 'A♦', 'K♣', '10♣', 'K♦'), seatHits: {}, dealerHits: [] }, { 0: 100, 1: 100 })
  let ev = e.deal()
  assert.equal(e.seats[0].status, 'blackjack'); assert.equal(e.current, 1)
  e.act(1, 'stand')
  let res = ev.concat([]) // deal events only
  assert.equal(e.seats[0].result, 'push'); assert.equal(e.seats[0].delta, 0)
  assert.equal(e.seats[1].result, 'lose'); assert.equal(e.seats[1].chips, 9900) // 딜러 블랙잭 vs 20
  // 딜러 일반 → 좌석0 3:2
  e = mk({ 0: { controller: 'human' } }, { initial: cards('A♠', '9♥', 'K♦', '7♣'), seatHits: {}, dealerHits: [] }, { 0: 501 })
  e.deal(); assert.equal(e.phase, 'settled'); assert.equal(e.seats[0].delta, Math.floor(501 * 1.5)); assert.equal(e.seats[0].result, 'blackjack')
})

test('딜러: 스탠드한 좌석이 있으면 17 이상까지 히트(소프트 17 스탠드), 전원 버스트/블랙잭이면 히트하지 않음', () => {
  // 딜러 6+10=16 → A 받아 17
  let e = mk({ 0: { controller: 'human' } }, { initial: cards('10♠', '6♥', '9♦', '10♣'), seatHits: {}, dealerHits: cards('A♠') }, { 0: 100 })
  e.deal(); e.act(0, 'stand'); assert.equal(e.dealer.hand.length, 3); assert.equal(handScore(e.dealer.hand), 17); assert.equal(e.seats[0].result, 'win')
  // 소프트 17(A+6): 스탠드
  e = mk({ 0: { controller: 'human' } }, { initial: cards('10♠', 'A♥', '8♦', '6♣'), seatHits: {}, dealerHits: cards('5♠') }, { 0: 100 })
  e.deal(); e.act(0, 'stand'); assert.equal(e.dealer.hand.length, 2); assert.equal(e.seats[0].result, 'win')
  // 전원 버스트 → 딜러 홀카드만 공개
  e = mk({ 0: { controller: 'human' } }, { initial: cards('10♠', '6♥', '6♦', '5♣'), seatHits: { 0: cards('K♠') }, dealerHits: cards('9♠') }, { 0: 100 })
  e.deal(); e.act(0, 'hit'); assert.equal(e.seats[0].status, 'bust'); assert.equal(e.dealer.hand.length, 2); assert.equal(e.seats[0].chips, 9900)
})

test('더블 다운: 2장·잔액 조건, 정확히 1장, 버스트/스탠드 처리, 다음 판 기본 베팅은 더블 이전 금액', () => {
  const e = mk({ 0: { controller: 'human', chips: 1500 } }, { initial: cards('5♠', '6♥', '6♦', '10♣'), seatHits: { 0: cards('10♠') }, dealerHits: cards('3♠') }, { 0: 500 })
  e.deal(); assert.equal(e.canDouble(0), true)
  e.act(0, 'double'); assert.equal(e.seats[0].hand.length, 3); assert.equal(e.seats[0].bet, 1000)
  assert.equal(e.phase, 'settled'); assert.equal(e.seats[0].result, 'win'); assert.equal(e.seats[0].chips, 2500)
  e.nextRound(); assert.equal(e.seats[0].bet, 500)
  const e2 = mk({ 0: { controller: 'human', chips: 700 } }, { initial: cards('5♠', '6♥', '6♦', '10♣'), seatHits: {}, dealerHits: [] }, { 0: 400 })
  e2.deal(); assert.equal(e2.canDouble(0), false); assert.equal(e2.act(0, 'double'), null)
})

test('히트 후 21 이어도 자동 스탠드가 아니다 (기존 규칙)', () => {
  const e = mk({ 0: { controller: 'human' } }, { initial: cards('5♠', '9♥', '6♦', '9♣'), seatHits: { 0: cards('10♠') }, dealerHits: [] }, { 0: 100 })
  e.deal(); e.act(0, 'hit'); assert.equal(e.playerScore(0), 21); assert.equal(e.current, 0); assert.equal(e.phase, 'playing')
})

test('칩 보존/무음수: 6좌석 AI 5,000 라운드, 모든 좌석 칩 ≥ 0, 정산 합계 일치', () => {
  const rng = lcg(11), aiRng = lcg(99)
  const e = new BlackjackTableEngine({ seats: seatsOf({ 0: { controller: 'ai' }, 1: { controller: 'ai' }, 2: { controller: 'ai', style: 'cautious' }, 3: { controller: 'human' }, 4: { controller: 'ai', style: 'aggressive' }, 5: { controller: 'ai' } }), rng, aiRng })
  for (let r = 0; r < 5000; r++) {
    e.placeAiBets(); e.setBet(3, Math.min(e.seats[3].chips, 500))
    const before = e.seats.map((s) => s.chips)
    let ev = e.deal(); let g = 0
    while (e.phase === 'playing' && g++ < 200) {
      if (e.seats[e.current].controller === 'human') e.act(e.current, decideAction({ cards: e.seats[e.current].hand, upcard: e.dealer.hand[0], canDouble: e.canDouble(e.current), mistake: 0 }))
      else e.aiAct()
    }
    assert.equal(e.phase, 'settled', 'round ' + r)
    e.seats.forEach((s, i) => { assert.ok(s.chips >= 0); assert.equal(s.chips, before[i] + s.delta, 'delta mismatch seat ' + i) })
    e.nextRound(); if (e.seats[3].chips < 100) e.seats[3].chips = 10000
  }
})

test('[핵심] AI 의 행동/스타일/RNG 가 달라져도 사람 좌석의 카드와 결과는 동일하다 (3,000 라운드)', () => {
  for (let r = 0; r < 3000; r++) {
    const seed = 1000 + r
    const run = (aiSeed, style, mistake) => {
      const e = new BlackjackTableEngine({ seats: seatsOf({ 0: { controller: 'ai', style }, 1: { controller: 'ai', style }, 2: { controller: 'human' }, 3: { controller: 'ai', style }, 5: { controller: 'ai', style } }), rng: lcg(seed), aiRng: lcg(aiSeed), aiMistake: mistake })
      for (const s of e.seats) if (s.controller === 'ai') s.bet = 500
      e.setBet(2, 500); e.deal(); let g = 0
      while (e.phase === 'playing' && g++ < 200) {
        if (e.current === 2) e.act(2, e.playerScore(2) < 15 ? 'hit' : 'stand') // 사람 전략 고정
        else e.aiAct()
      }
      const h = e.seats[2]
      return JSON.stringify({ hand: h.hand, result: h.result, delta: h.delta, dealerUp: e.dealer.hand[0], dealerHole: e.dealer.hand[1] })
    }
    const a = run(1, 'basic', 0.06), b = run(777, 'aggressive', 0.5), c = run(31337, 'cautious', 0)
    assert.equal(a, b, `round ${r}: aggressive AI changed human outcome`)
    assert.equal(a, c, `round ${r}: cautious AI changed human outcome`)
  }
})

test('[패리티] 한 좌석만 있을 때 기존 1인용 엔진(engine.js)과 결과·칩이 동일 (3,000 라운드, 랜덤 전략 + 더블)', () => {
  const rnd = lcg(5)
  for (let r = 0; r < 3000; r++) {
    const rng = lcg(5000 + r)
    const bet = [100, 500, 1000][Math.floor(rnd() * 3)]
    const chips0 = 4000 + Math.floor(rnd() * 6000)
    const multi = new BlackjackTableEngine({ seats: seatsOf({ 3: { controller: 'human', chips: chips0 } }), rng })
    multi.setBet(3, bet); multi.deal()
    const decisions = []; const heroHits = []
    let g = 0
    while (multi.phase === 'playing' && g++ < 30) {
      const x = rnd(); const sc = multi.playerScore(3)
      const act = (x < 0.15 && multi.canDouble(3)) ? 'double' : (sc < 12 || (sc < 17 && x < 0.6)) ? 'hit' : 'stand'
      decisions.push(act)
      const ev = multi.act(3, act)
      for (const e of ev) if (e.type === 'deal' && e.who === 'seat') heroHits.push(e.card)
    }
    const dealerDraws = multi.dealer.hand.slice(2)
    // 단일 엔진용 덱(pop 순서의 역순 배열): P1 D1 P2 D2 + 히트들 + 딜러 추가
    const init = [multi.seats[3].hand[0], multi.dealer.hand[0], multi.seats[3].hand[1], multi.dealer.hand[1]]
    const order = [...init, ...heroHits, ...dealerDraws]
    const single = new BlackjackEngine({ chips: chips0, deck: order.slice().reverse() })
    single.setBet(bet)
    single.deal()
    for (const d of decisions) { if (single.phase !== 'player') break; if (d === 'hit') single.hit(); else if (d === 'stand') single.stand(); else single.doubleDown() }
    assert.equal(single.phase, 'done', `r${r} single not done`)
    assert.equal(single.result, multi.seats[3].result, `r${r} result`)
    assert.equal(single.chips, multi.seats[3].chips, `r${r} chips`)
  }
})

test('AI 기본 전략: 대표 상황', () => {
  const D = (r) => ({ rank: r, suit: '♠' })
  const base = { rng: () => 1, mistake: 0 }
  assert.equal(decideAction({ ...base, cards: cards('10♠', '6♥'), upcard: D('10'), canDouble: true }), 'hit')       // 하드16 vs 10
  assert.equal(decideAction({ ...base, cards: cards('10♠', '6♥'), upcard: D('5'), canDouble: true }), 'stand')      // 하드16 vs 5
  assert.equal(decideAction({ ...base, cards: cards('5♠', '6♥'), upcard: D('6'), canDouble: true }), 'double')      // 11
  assert.equal(decideAction({ ...base, cards: cards('5♠', '6♥'), upcard: D('6'), canDouble: false }), 'hit')
  assert.equal(decideAction({ ...base, cards: cards('A♠', '7♥'), upcard: D('9'), canDouble: true }), 'hit')         // 소프트18 vs 9
  assert.equal(decideAction({ ...base, cards: cards('A♠', '7♥'), upcard: D('6'), canDouble: true }), 'stand')
  assert.equal(decideAction({ ...base, cards: cards('K♠', 'Q♥'), upcard: D('10'), canDouble: true }), 'stand')      // 20
})

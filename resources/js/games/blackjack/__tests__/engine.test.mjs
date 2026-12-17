// 실행: node --test resources/js/games/blackjack/__tests__/engine.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { BlackjackEngine, buildDeck, shuffle, handScore, cardValue, PRACTICE_START_CHIPS, MIN_BET } from '../engine.js'

// 고정 덱: "먼저 뽑히는 순서"로 적고 내부에서 뒤집어 pop 순서를 맞춘다.
const D = (...pairs) => pairs.map(p => ({ rank: p.slice(0, -1), suit: p.slice(-1) })).reverse()
// 딜 순서: P1, D1(upcard), P2, D2(hole), 그 뒤 hit/dealer draw …
function mk(deckSeq, chips = 10000, bet = 500) {
  const e = new BlackjackEngine({ chips, deck: D(...deckSeq) })
  e.setBet(bet)
  return e
}
const last = (ev) => ev[ev.length - 1]

test('초기 연습 칩은 10,000, 최소 베팅은 100', () => {
  assert.equal(PRACTICE_START_CHIPS, 10000)
  assert.equal(new BlackjackEngine().chips, 10000)
  assert.equal(MIN_BET, 100)
})

test('덱은 52장, 셔플해도 장수·구성 유지', () => {
  const d = buildDeck(); assert.equal(d.length, 52)
  const s = shuffle(d, Math.random)
  assert.equal(s.length, 52)
  assert.equal(new Set(s.map(c => c.rank + c.suit)).size, 52)
})

test('점수 계산: A 는 11→1, 페이스 카드 10', () => {
  assert.equal(cardValue('K'), 10)
  assert.equal(handScore([{ rank: 'A' }, { rank: 'K' }]), 21)
  assert.equal(handScore([{ rank: 'A' }, { rank: 'A' }, { rank: '9' }]), 21)
  assert.equal(handScore([{ rank: 'A' }, { rank: '9' }, { rank: '9' }]), 19)
  assert.equal(handScore([{ rank: 'K' }, { rank: 'Q' }, { rank: '5' }]), 25)
})

test('딜 순서 player→dealer→player→dealer, 딜러 두 번째 카드만 뒷면', () => {
  const e = mk(['5♠', '9♥', '6♦', '7♣', '2♠'])
  const ev = e.deal()
  const deals = ev.filter(x => x.type === 'deal')
  assert.deepEqual(deals.map(d => d.who), ['player', 'dealer', 'player', 'dealer'])
  assert.deepEqual(deals.map(d => d.faceUp), [true, true, true, false])
  assert.equal(e.holeHidden, true)
  assert.equal(e.dealerScore, 9) // 뒷면 카드는 점수 제외 (기존 UI 규칙)
  assert.equal(e.playerScore, 11)
  assert.equal(e.phase, 'player')
})

test('스탠드: 딜러 16 이하 히트, 17 스탠드(소프트 17 포함) — 플레이어 승리', () => {
  // P: 10,9 = 19 / D: 6,10=16 → 히트 A → 17 (soft? 6+10+A = 17 hard) 스탠드
  const e = mk(['10♠', '6♥', '9♦', '10♣', 'A♠'])
  e.deal()
  const ev = e.stand()
  assert.equal(ev[0].type, 'reveal')
  assert.equal(ev.filter(x => x.type === 'deal').length, 1)
  assert.equal(last(ev).result, 'win')
  assert.equal(e.chips, 10500)
})

test('딜러 소프트 17(A+6)은 스탠드', () => {
  const e = mk(['10♠', 'A♥', '8♦', '6♣', '5♠'])
  e.deal()
  const ev = e.stand()
  assert.equal(ev.filter(x => x.type === 'deal').length, 0)
  assert.equal(last(ev).dealerScore, 17)
  assert.equal(last(ev).result, 'win') // 18 > 17
})

test('push: 점수 동일하면 칩 변동 없음', () => {
  const e = mk(['10♠', '10♥', '8♦', '8♣'])
  e.deal(); const ev = e.stand()
  assert.equal(last(ev).result, 'push'); assert.equal(e.chips, 10000); assert.equal(e.delta, 0)
})

test('패배: 칩 차감', () => {
  const e = mk(['10♠', '10♥', '7♦', '9♣'])
  e.deal(); const ev = e.stand()
  assert.equal(last(ev).result, 'lose'); assert.equal(e.chips, 9500)
})

test('히트로 버스트 → 즉시 정산 bust, 칩 차감', () => {
  const e = mk(['10♠', '5♥', '6♦', '9♣', 'K♠'])
  e.deal()
  const ev = e.hit()
  assert.equal(last(ev).result, 'bust'); assert.equal(e.phase, 'done'); assert.equal(e.chips, 9500)
})

test('히트 후 21 이어도 자동 스탠드 아님 (기존 규칙)', () => {
  const e = mk(['5♠', '9♥', '6♦', '9♣', '10♠'])
  e.deal(); e.hit()
  assert.equal(e.playerScore, 21); assert.equal(e.phase, 'player')
})

test('내추럴 블랙잭: 3:2 지급(소수점 버림)', () => {
  const e = mk(['A♠', '9♥', 'K♦', '7♣'], 10000, 100)
  const ev = e.deal()
  assert.equal(last(ev).result, 'blackjack'); assert.equal(e.chips, 10150)
  const e2 = mk(['A♠', '9♥', 'K♦', '7♣'], 10000, 500 + 1 - 1)
  e2.setBet(501) // 임의 금액 허용
  e2.deal(); assert.equal(e2.chips, 10000 + Math.floor(501 * 1.5))
})

test('양쪽 모두 블랙잭이면 push', () => {
  const e = mk(['A♠', 'A♥', 'K♦', 'K♣'])
  const ev = e.deal(); assert.equal(last(ev).result, 'push'); assert.equal(e.chips, 10000)
})

test('딜러가 블랙잭이어도 플레이어가 아니면 라운드 계속 (기존: 피크 없음)', () => {
  const e = mk(['10♠', 'A♥', '5♦', 'K♣'])
  e.deal(); assert.equal(e.phase, 'player')
  assert.equal(last(e.stand()).result, 'lose')
})

test('더블 다운: 베팅 2배, 정확히 1장, 자동 스탠드', () => {
  const e = mk(['5♠', '6♥', '6♦', '10♣', '10♠', '3♠'])
  e.deal(); assert.equal(e.canDouble, true)
  const ev = e.doubleDown()
  assert.equal(ev[0].type, 'double'); assert.equal(e.bet, 1000)
  assert.equal(e.player.length, 3)
  assert.equal(e.playerScore, 21)
  assert.equal(last(ev).result, 'win'); assert.equal(e.chips, 11000)
  // 다음 판 기본 베팅은 더블 이전 금액
  e.nextRound(); assert.equal(e.bet, 500)
})

test('더블 다운 버스트 시 2배 금액 차감', () => {
  const e = mk(['10♠', '6♥', '6♦', '10♣', 'K♠'])
  e.deal(); const ev = e.doubleDown()
  assert.equal(last(ev).result, 'bust'); assert.equal(e.chips, 9000)
})

test('더블 다운 불가: 3장 이상, 또는 잔액 < 베팅×2', () => {
  const e = mk(['2♠', '6♥', '3♦', '10♣', '2♦'])
  e.deal(); e.hit(); assert.equal(e.canDouble, false); assert.equal(e.doubleDown(), null)
  const e2 = mk(['5♠', '6♥', '6♦', '10♣'], 700, 400)
  e2.deal(); assert.equal(e2.canDouble, false)
})

test('베팅 검증: 잔액 초과/음수/범위 밖 거부, 최소 베팅 미만 딜 불가', () => {
  const e = new BlackjackEngine({ chips: 1000 })
  assert.equal(e.setBet(1001), false)
  assert.equal(e.setBet(-5), false)
  assert.equal(e.addBet(300), true); assert.equal(e.bet, 300)
  e.clearBet(); assert.equal(e.canDeal, false); assert.equal(e.deal(), null)
})

test('라운드 중에는 베팅 변경 불가, 정산 후 nextRound 에서만 가능', () => {
  const e = mk(['10♠', '10♥', '7♦', '9♣'])
  e.deal(); assert.equal(e.setBet(100), false); e.stand()
  assert.equal(e.setBet(100), false)
  assert.equal(e.nextRound(), true); assert.equal(e.setBet(100), true)
})

test('칩이 0 이하로 내려가지 않는다', () => {
  const e = mk(['10♠', '10♥', '7♦', '9♣'], 500, 500)
  e.deal(); e.stand(); assert.equal(e.chips, 0)
})

test('엔진은 동일 입력에 동일 결과를 낸다 (연출 시간과 무관)', () => {
  const run = () => { const e = mk(['10♠', '6♥', '9♦', '10♣', 'A♠']); e.deal(); return JSON.stringify(e.stand()) }
  assert.equal(run(), run())
})

/* ───────── 기존 Blackjack.vue 규칙과의 패리티(랜덤) ─────────
   아래 legacy() 는 기존 파일의 handScore/startRound/hit/stand/doubleDown/dealerPlay/settle 를
   그대로 옮긴 참조 구현이다. 같은 덱·같은 전략이면 결과와 칩이 같아야 한다. */
function legacy(deckArr, chips0, bet0, strategy) {
  const val = (r) => ['J', 'Q', 'K'].includes(r) ? 10 : r === 'A' ? 11 : parseInt(r)
  const score = (h) => { let s = 0, a = 0; for (const c of h) { if (c.hidden) continue; s += val(c.rank); if (c.rank === 'A') a++ } while (s > 21 && a > 0) { s -= 10; a-- } return s }
  let chips = chips0, bet = bet0
  const deck = deckArr.map(c => ({ ...c }))
  const pop = (hidden = false) => { const c = deck.pop(); c.hidden = hidden; return c }
  const cards = [pop(), pop(true), pop(), pop(true)]
  const P = [cards[0], cards[2]]; let Dh = [cards[1], cards[3]]
  let res = null
  const settle = (r) => {
    res = r
    if (r === 'blackjack') chips += Math.floor(bet * 1.5); else if (r === 'win') chips += bet; else if (r === 'lose' || r === 'bust') chips -= bet
    if (chips <= 0) chips = 0
  }
  const reveal = () => { Dh = Dh.map(c => ({ ...c, hidden: false })) }
  const dealerPlay = () => {
    while (score(Dh) < 17) Dh.push(pop())
    const ps = score(P), ds = score(Dh)
    if (ds > 21) settle('win'); else if (ps > ds) settle('win'); else if (ps === ds) settle('push'); else settle('lose')
  }
  const stand = () => { reveal(); dealerPlay() }
  if (score(P) === 21) { reveal(); settle(score(Dh) === 21 ? 'push' : 'blackjack'); return { res, chips } }
  let guard = 0
  while (res === null && guard++ < 30) {
    const act = strategy(score(P), P.length, chips >= bet * 2)
    if (act === 'hit') { P.push(pop()); if (score(P) > 21) settle('bust') }
    else if (act === 'double' && P.length === 2 && chips >= bet * 2) {
      bet *= 2; P.push(pop()); if (score(P) > 21) settle('bust'); else stand()
    } else stand()
  }
  return { res, chips }
}

function lcg(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32) }

test('기존 규칙 대비 패리티: 5,000 판 랜덤 덱·랜덤 전략', () => {
  const rnd = lcg(12345)
  for (let i = 0; i < 5000; i++) {
    const deck = shuffle(buildDeck(), rnd)
    const bet = [100, 500, 1000, 2500][Math.floor(rnd() * 4)]
    const chips0 = 3000 + Math.floor(rnd() * 8000)
    const strat = (score, n, canD) => {
      const r = rnd()
      if (n === 2 && canD && r < 0.15) return 'double'
      if (score < 12 || (score < 17 && r < 0.6)) return 'hit'
      return 'stand'
    }
    // 두 구현이 같은 난수열을 쓰도록 전략 결정을 미리 기록
    const log = []
    const recStrat = (s, n, c) => { const a = strat(s, n, c); log.push(a); return a }
    const ref = legacy(deck.slice().reverse().reverse(), chips0, bet, recStrat)
    const e = new BlackjackEngine({ chips: chips0, deck })
    e.setBet(bet)
    const ev = e.deal()
    let k = 0, guard = 0
    while (e.phase === 'player' && guard++ < 30) {
      const a = log[k++] ?? 'stand'
      if (a === 'hit') e.hit(); else if (a === 'double' && e.canDouble) e.doubleDown(); else e.stand()
    }
    assert.equal(e.result, ref.res, `#${i} result`)
    assert.equal(e.chips, ref.chips, `#${i} chips`)
    assert.ok(ev.length >= 5)
  }
})

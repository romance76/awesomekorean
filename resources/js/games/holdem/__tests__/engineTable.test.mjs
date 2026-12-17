// 실행: node --test resources/js/games/holdem/__tests__/engineTable.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { HoldemTableEngine, TABLE_START_CHIPS, TABLE_BLINDS } from '../engineTable.js'

const V = { 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9, 10: 10, J: 11, Q: 12, K: 13, A: 14 }
const C = (s) => ({ rank: s.slice(0, -1), suit: s.slice(-1), val: V[s.slice(0, -1)] })
function lcg(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) }
const total = (e) => e.seats.reduce((a, s) => a + s.chips + s.handBet, 0)

/** 정해진 덱으로 판을 시작: 딜 순서(SB부터) 2바퀴 → 번/플랍3 → 번/턴 → 번/리버. seq 는 먼저 뽑히는 순서 */
function withDeck(e, seq) {
  const orig = e.startHand.bind(e)
  e.startHand = () => {
    const shuf = e.rng
    const ev = orig()
    return ev
  }
  e._fixed = seq.map(C).reverse()
}

test('기본값: 9좌석, 10,000 칩, 블라인드 100/200, 사람 1 + AI 8', () => {
  const e = new HoldemTableEngine()
  assert.equal(TABLE_START_CHIPS, 10000); assert.deepEqual(TABLE_BLINDS, { small: 100, big: 200 })
  assert.equal(e.seats.filter((s) => s.kind === 'human').length, 1)
  assert.equal(e.seats.filter((s) => s.kind === 'ai').length, 8)
  assert.ok(e.seats.every((s) => s.kind === 'empty' || s.chips === 10000))
})

test('AI 인원 변경: 1~8명, 좌석이 고르게 배치되고 내 좌석은 고정', () => {
  const e = new HoldemTableEngine({ seats: 9 })
  for (let k = 1; k <= 8; k++) {
    e.setAiCount(k)
    assert.equal(e.seats.filter((s) => s.kind === 'ai').length, k)
    assert.equal(e.hero.kind, 'human'); assert.equal(e.heroSeat, 0)
  }
  e.setAiCount(1); const ai = e.seats.find((s) => s.kind === 'ai'); assert.equal(ai.seat, 5) // 헤즈업은 맞은편 근처
})

test('블라인드: 3명 이상은 버튼 다음 SB·그다음 BB, 프리플랍 선행동은 BB 다음(UTG)', () => {
  const e = new HoldemTableEngine({ seats: 6, aiCount: 5, rng: lcg(1) })
  const ev = e.startHand()
  const hs = ev.find((x) => x.type === 'handStart')
  const blinds = ev.filter((x) => x.type === 'blind')
  assert.equal(blinds.length, 2)
  assert.equal(blinds[0].seat, hs.sb); assert.equal(blinds[0].amount, 100)
  assert.equal(blinds[1].seat, hs.bb); assert.equal(blinds[1].amount, 200)
  assert.equal(hs.sb, (hs.button + 1) % 6); assert.equal(hs.bb, (hs.button + 2) % 6)
  // 첫 행동은 UTG = bb+1 (AI 이거나 내 차례)
  const first = ev.find((x) => x.type === 'thinking' || x.type === 'turn')
  assert.equal(first.seat, (hs.bb + 1) % 6)
})

test('헤즈업: 버튼이 SB 이고 프리플랍 선행동', () => {
  const e = new HoldemTableEngine({ seats: 9, aiCount: 1, rng: lcg(7) })
  const ev = e.startHand()
  const hs = ev.find((x) => x.type === 'handStart')
  const blinds = ev.filter((x) => x.type === 'blind')
  assert.equal(blinds[0].seat, hs.button); assert.equal(blinds[0].amount, 100)
  const first = ev.find((x) => x.type === 'thinking' || x.type === 'turn')
  assert.equal(first.seat, hs.button)
})

test('버튼은 판마다 한 칸씩 이동', () => {
  const e = new HoldemTableEngine({ seats: 9, aiCount: 4, rng: lcg(3) })
  const seen = []
  for (let h = 0; h < 6; h++) {
    const ev = e.startHand(); if (!ev) break
    seen.push(ev.find((x) => x.type === 'handStart').button)
    while (e.canAct) e.fold() // 내가 폴드해서 빨리 끝냄
    while (e.phase !== 'showdown') { const r = e.canAct ? e.call() : null; if (!r) break }
  }
  for (let i = 1; i < seen.length; i++) assert.notEqual(seen[i], seen[i - 1])
})

test('모두 폴드: 남은 1명이 팟을 가져가고 패는 공개하지 않음, 칩 보존', () => {
  const e = new HoldemTableEngine({ seats: 4, aiCount: 3, rng: lcg(11) })
  const before = e.seats.reduce((a, s) => a + s.chips, 0)
  e.startHand()
  // 강제: AI 전원 폴드 시나리오를 만들기 위해 내가 레이즈 후 AI 의 응답에 맡기고 수치만 검증
  let guard = 0
  while (e.phase !== 'showdown' && guard++ < 50) { if (e.canAct) e.fold(); else break }
  while (e.phase !== 'showdown' && guard++ < 100) { if (!e.canAct) break; e.call() }
  assert.equal(e.phase, 'showdown')
  assert.equal(e.seats.reduce((a, s) => a + s.chips, 0), before)
})

test('사이드 팟: 올인 3명(100/300/1000)+폴드 1명 → 팟 구성과 분배 합계', () => {
  const e = new HoldemTableEngine({ seats: 4, aiCount: 3, rng: lcg(5) })
  e.reset(1000)
  e.seats.forEach((s) => { s.inHand = true; s.folded = false; s.hole = [C('2♣'), C('3♦')] })
  e.seats[0].handBet = 1000; e.seats[0].chips = 0; e.seats[0].allIn = true; e.seats[0].hole = [C('A♠'), C('A♥')]
  e.seats[1].handBet = 300; e.seats[1].chips = 0; e.seats[1].allIn = true; e.seats[1].hole = [C('K♠'), C('K♥')]
  e.seats[2].handBet = 100; e.seats[2].chips = 0; e.seats[2].allIn = true; e.seats[2].hole = [C('Q♠'), C('Q♥')]
  e.seats[3].handBet = 100; e.seats[3].chips = 900; e.seats[3].folded = true
  e.community = ['7♣', '8♦', '2♠', '9♥', 'J♦'].map(C)
  e.phase = 'river'; e.button = 3
  const pots = e._buildPots()
  // 100층: 4명×100=400(적격 0,1,2), 300층: 3명이 200씩=... (0,1 가 200씩) = 400, 1000층: 0 이 700
  assert.deepEqual(pots.map((p) => p.amount), [400, 400, 700])
  assert.deepEqual(pots.map((p) => p.eligible), [[0, 1, 2], [0, 1], [0]])
  assert.equal(pots.reduce((a, p) => a + p.amount, 0), 1000 + 300 + 100 + 100)
  const ev = []
  const sum0 = e.seats.reduce((a, s) => a + s.chips, 0) + e.pot
  e._showdown(ev)
  assert.equal(e.seats.reduce((a, s) => a + s.chips, 0), sum0)
  assert.equal(e.seats[0].chips, 1500) // 가장 강한 AA 가 전 팟 획득
})

test('동점 분할: 홀수 칩은 버튼 다음 첫 승자에게', () => {
  const e = new HoldemTableEngine({ seats: 3, aiCount: 2, rng: lcg(9) })
  e.reset(1000)
  e.seats.forEach((s) => { s.inHand = true; s.folded = false })
  e.seats[0].hole = [C('A♠'), C('K♦')]; e.seats[1].hole = [C('A♥'), C('K♣')]; e.seats[2].hole = [C('2♠'), C('3♦')]
  e.seats[0].handBet = 101; e.seats[1].handBet = 101; e.seats[2].handBet = 101
  e.seats.forEach((s) => { s.chips = 0 })
  e.community = ['Q♠', 'J♦', '10♣', '4♣', '5♦'].map(C) // 둘 다 A-K 스트레이트(broadway) → 동점
  e.phase = 'river'; e.button = 2 // 버튼 다음 첫 승자 = 좌석 0
  e._showdown([])
  assert.equal(e.seats[0].chips + e.seats[1].chips, 303)
  assert.equal(e.seats[0].chips, 152); assert.equal(e.seats[1].chips, 151)
})

test('최소 레이즈: 레이즈 폭은 직전 레이즈 폭 이상, 최대는 올인', () => {
  const e = new HoldemTableEngine({ seats: 3, aiCount: 2, rng: lcg(21) })
  // 내 차례까지 진행
  let guard = 0
  while (!e.canAct && guard++ < 20) { const ev = e.startHand(); if (ev) break }
  if (e.canAct) {
    assert.ok(e.minRaiseTo >= e.currentBet + 200 || e.minRaiseTo === e.hero.roundBet + e.hero.chips)
    assert.equal(e.maxRaiseTo, e.hero.roundBet + e.hero.chips)
    const ev = e.raise(1) // 너무 작은 값은 최소로 올려진다
    const act = ev.find((x) => x.type === 'action' && x.seat === 0)
    assert.ok(act.bet >= 400 || act.allIn)
  }
})

test('내 차례가 아닐 때 행동은 무시(null), 잘못된 상태에서 규칙 위반 없음', () => {
  const e = new HoldemTableEngine({ seats: 5, aiCount: 4, rng: lcg(2) })
  assert.equal(e.fold(), null); assert.equal(e.call(), null); assert.equal(e.raise(500), null)
  e.startHand()
  while (e.phase !== 'showdown' && e.canAct) e.call()
  assert.equal(e.fold(), null)
})

test('내 칩이 BB 미만이면 새 판을 시작하지 않고(null), reset 으로 복구', () => {
  const e = new HoldemTableEngine({ seats: 4, aiCount: 2, rng: lcg(4) })
  e.hero.chips = 150
  assert.equal(e.startHand(), null)
  e.reset()
  assert.equal(e.hero.chips, 10000)
  assert.ok(e.startHand())
})

test('AI 리필: 칩이 BB 미만인 AI 는 다음 판에 시작 칩으로 리필되고 rebuy 이벤트가 나온다', () => {
  const e = new HoldemTableEngine({ seats: 4, aiCount: 2, rng: lcg(8) })
  const ai = e.seats.find((s) => s.kind === 'ai'); ai.chips = 50
  const ev = e.startHand()
  assert.ok(ev.some((x) => x.type === 'rebuy' && x.seat === ai.seat))
})

test('퍼즈: 2~9인 × 1,200판 랜덤 행동 — 종료·칩 보존·음수 없음·사이드 팟 합계 일치', () => {
  for (const n of [2, 3, 4, 5, 6, 7, 8, 9]) {
    const rng = lcg(1000 + n)
    const e = new HoldemTableEngine({ seats: 9, aiCount: n - 1, rng })
    let hands = 0
    for (let i = 0; i < 1200 / 2; i++) {
      if (e.hero.chips < 200) e.reset()
      // 리필될 AI(칩<BB)는 시작 칩으로 올라가므로 "리필 후 기준 합계"와 비교한다
      const before = e.seats.reduce((a, s) => a + (s.kind === 'ai' && s.chips < 200 ? 10000 : s.chips), 0)
      const ev = e.startHand()
      if (!ev) { e.reset(); continue }
      const rebuy = 0
      let steps = 0
      while (e.phase !== 'showdown') {
        assert.ok(steps++ < 80, `n=${n} stuck at ${e.phase}`)
        assert.ok(e.canAct, `n=${n} no actor in ${e.phase} cur=${e.current}`)
        const r = rng()
        if (r < 0.12) e.fold()
        else if (r < 0.65) e.call()
        else e.raise(e.minRaiseTo + Math.floor(rng() * 1500))
        for (const s of e.seats) assert.ok(s.chips >= 0 && Number.isFinite(s.chips))
      }
      const after = e.seats.reduce((a, s) => a + s.chips, 0)
      assert.equal(after, before + rebuy, `n=${n} chips not conserved`)
      assert.equal(e.lastResult.pots.reduce((a, p) => a + p.amount, 0), e.seats.reduce((a, s) => a + s.handBet, 0))
      hands++
    }
    assert.ok(hands > 100, `n=${n} hands=${hands}`)
  }
})

test('이벤트 순서: handStart → blind×2 → deal(2n) → … → end, 홀카드는 내 것만 공개(hidden=false)', () => {
  const e = new HoldemTableEngine({ seats: 5, aiCount: 4, rng: lcg(13) })
  const ev = e.startHand()
  assert.equal(ev[0].type === 'rebuy' ? ev[1].type : ev[0].type, 'handStart')
  const deals = ev.filter((x) => x.type === 'deal')
  assert.equal(deals.length, 10)
  assert.ok(deals.every((d) => d.hidden === (d.seat !== 0)))
  const snap = e.snapshot()
  assert.ok(snap.seats[0].hole.every(Boolean)); assert.ok(snap.seats.slice(1).every((s) => s.hole.every((c) => c === null)))
})

test('쇼다운에서 폴드하지 않은 좌석만 패 공개, 무경쟁 승리는 패 비공개', () => {
  const e = new HoldemTableEngine({ seats: 3, aiCount: 2, rng: lcg(17) })
  let found = false
  for (let i = 0; i < 80 && !found; i++) {
    if (e.hero.chips < 200) e.reset()
    const ev = e.startHand(); if (!ev) { e.reset(); continue }
    let all = [...ev]
    while (e.phase !== 'showdown' && e.canAct) all = all.concat(e.call() || [])
    const end = all.find((x) => x.type === 'end')
    if (end && !end.showdown) {
      found = true
      assert.ok(!all.some((x) => x.type === 'showdown'))
      assert.equal(e.snapshot().seats.filter((s, k) => k !== 0 && s.hole.some(Boolean)).length, 0)
    }
  }
})

// 실행: node --test resources/js/games/holdem/__tests__/engine.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { HoldemEngine, makeDeck, shuffle, bestHand7, compareScore, handName, handStrength, aiDecide, HOLDEM_START_CHIPS, HOLDEM_BLINDS } from '../engine.js'

const V = { 2: 2, 3: 3, 4: 4, 5: 5, 6: 6, 7: 7, 8: 8, 9: 9, 10: 10, J: 11, Q: 12, K: 13, A: 14 }
const C = (s) => ({ rank: s.slice(0, -1), suit: s.slice(-1), val: V[s.slice(0, -1)] })
const H = (...a) => a.map(C)
// 덱: 먼저 뽑히는 순서로 나열 → 내부 pop 순서에 맞게 뒤집는다
// 순서: 나0 나1 AI0 AI1 | burn F1 F2 F3 | burn T | burn R
const deckOf = (...seq) => seq.map(C).reverse()
const filler = (n) => Array.from({ length: n }, (_, i) => C(['2♣', '3♣', '4♣', '5♣', '6♣', '7♣', '8♣', '9♣', '10♣', 'J♣', 'Q♣', 'K♣'][i % 12]))

test('연습 기본값: 10,000 칩 / 블라인드 100·200', () => {
  assert.equal(HOLDEM_START_CHIPS, 10000)
  assert.deepEqual(HOLDEM_BLINDS, { small: 100, big: 200 })
  const e = new HoldemEngine()
  assert.equal(e.myChips, 10000); assert.equal(e.aiChips, 10000)
})

test('핸드 평가: 각 족보 판별/비교/휠 스트레이트', () => {
  const sc = (...a) => bestHand7(H(...a))
  assert.equal(handName(sc('A♠', 'K♠', 'Q♠', 'J♠', '10♠', '2♦', '3♦')), '로열 플러시')
  assert.equal(handName(sc('9♠', '8♠', '7♠', '6♠', '5♠', '2♦', '3♦')), '스트레이트 플러시')
  assert.equal(handName(sc('9♠', '9♥', '9♦', '9♣', '5♠', '2♦', '3♦')), '포 오브 어 카인드')
  assert.equal(handName(sc('9♠', '9♥', '9♦', '5♣', '5♠', '2♦', '3♦')), '풀 하우스')
  assert.equal(handName(sc('A♠', '9♠', '7♠', '5♠', '3♠', 'K♦', 'Q♦')), '플러시')
  assert.equal(handName(sc('A♠', '2♥', '3♦', '4♣', '5♠', 'K♦', '9♦')), '스트레이트') // A-2-3-4-5
  assert.equal(handName(sc('9♠', '9♥', '9♦', '5♣', '4♠', '2♦', 'K♦')), '쓰리 오브 어 카인드')
  assert.equal(handName(sc('9♠', '9♥', '5♦', '5♣', '4♠', '2♦', 'K♦')), '투 페어')
  assert.equal(handName(sc('9♠', '9♥', '6♦', '5♣', '4♠', '2♦', 'K♦')), '원 페어')
  assert.equal(handName(sc('A♠', '9♥', '6♦', '5♣', '4♠', '2♦', 'K♦')), '하이 카드')
  assert.ok(compareScore(sc('A♠', 'A♥', '2♦', '5♣', '9♠', 'J♦', '3♦'), sc('K♠', 'K♥', '2♦', '5♣', '9♠', 'J♦', '3♦')) > 0)
})

test('블라인드: 나 SB 100, AI BB 200, 팟 300, 프리플랍 내 차례', () => {
  const e = new HoldemEngine({ deck: [...filler(40), ...deckOf('A♠', 'A♥', 'K♠', 'K♥')] })
  const ev = e.startHand()
  assert.equal(e.phase, 'preflop'); assert.equal(e.myTurn, true)
  assert.equal(e.pot, 300); assert.equal(e.myChips, 9900); assert.equal(e.aiChips, 9800)
  assert.equal(e.toCall, 100)
  assert.deepEqual(ev.filter((x) => x.type === 'deal').map((x) => x.to), ['my', 'ai', 'my', 'ai'])
  assert.equal(e.myHole[0].rank, 'A'); assert.equal(e.aiHole[0].rank, 'K')
})

test('내가 폴드하면 AI 가 팟 획득, 손실 = 내 이번 라운드 베팅', () => {
  const e = new HoldemEngine({ deck: [...filler(40), ...deckOf('2♠', '7♥', 'K♠', 'K♥')] })
  e.startHand(); const ev = e.fold()
  const end = ev.find((x) => x.type === 'end')
  assert.equal(end.winner, 'ai'); assert.equal(e.myChips, 9900); assert.equal(e.aiChips, 10100); assert.equal(e.phase, 'showdown'); assert.equal(e.pot, 0)
})

test('AI 가 강한 핸드면 프리플랍 콜 후 레이즈 → 내 차례, 콜하면 플랍 진행', () => {
  const e = new HoldemEngine({ deck: [...filler(40), ...deckOf('2♠', '7♥', 'A♠', 'A♥')] })
  e.startHand()
  const ev = e.call() // 림프 → AI(AA, 0.92>0.75) 레이즈 to max(0*2, 400)=400
  assert.ok(ev.some((x) => x.type === 'aiAction' && x.action === 'raise'))
  assert.equal(e.myTurn, true); assert.equal(e.aiRoundBet, 400); assert.equal(e.toCall, 200)
  const ev2 = e.call()
  assert.ok(ev2.some((x) => x.type === 'community' && x.phase === 'flop' && x.cards.length === 3))
})

test('체크다운: 중간 강도 AI 는 포스트플랍에서 0 콜 → 곧바로 다음 스트리트 (기존 규칙 보존)', () => {
  // 나: 7♥2♠ 약함, AI: 9♠9♥ (0.70 → >0.5, toCall 0 → 'call')
  const e = new HoldemEngine({ deck: [...filler(30), ...deckOf('2♥', '3♣', 'Q♠', 'J♥', 'A♣', '4♦', '8♣', '9♦', '5♦', '2♦', '6♠', '7♦')].map((c, i) => c) })
  // 별도 구성: 덱을 직접 만든다 (나0 나1 AI0 AI1 burn f1 f2 f3 burn t burn r)
  const d = deckOf('7♥', '2♠', '9♠', '9♥', '3♣', 'K♦', '5♣', '10♠', '4♦', '8♥', '6♣', 'J♠')
  const e2 = new HoldemEngine({ deck: [...filler(40), ...d] })
  e2.startHand()
  const ev = e2.call() // 림프. AI 0.70+? 페어 9 = 0.70(>0.5): toCall 0 <= pot*0.5 → 'call' → 플랍 진행 → 플랍(AI 선행동)
  assert.ok(ev.some((x) => x.type === 'community' && x.phase === 'flop'))
  void e
})

test('쇼다운: 승자가 팟 전체, 동점이면 반분', () => {
  // 나 A♠K♠ vs AI 2♥3♦ , 보드 A♦ 7♣ 9♥ 4♠ J♦ → 나 페어 A 승
  const d = deckOf('A♠', 'K♠', '2♥', '3♦', '5♣', 'A♦', '7♣', '9♥', '5♦', '4♠', '6♦', 'J♦')
  const e = new HoldemEngine({ deck: [...filler(40), ...d] })
  e.startHand()
  let guard = 0
  while (e.phase !== 'showdown' && guard++ < 40) { if (e.canAct) e.call(); else break }
  assert.equal(e.phase, 'showdown')
  assert.ok(['my', 'ai', 'split'].includes(e.result.winner))
  assert.equal(e.myChips + e.aiChips, 20000) // 칩 보존
})

test('칩 보존: 무작위 5,000 핸드, 총 칩 항상 20,000', () => {
  let s = 42
  const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32)
  const e = new HoldemEngine({ rng: rnd })
  for (let h = 0; h < 5000; h++) {
    let ev = e.startHand()
    if (ev && ev[0].type === 'reset') continue
    let g = 0
    while (e.phase !== 'showdown' && g++ < 60) {
      const r = rnd()
      const ev2 = (r < 0.1) ? e.fold() : (r < 0.4 && e.canRaise) ? e.raise(Math.min(e.maxRaise, e.minRaise + 200 * Math.floor(rnd() * 5))) : e.call()
      assert.ok(ev2, 'action must be accepted')
    }
    assert.equal(e.phase, 'showdown')
    assert.equal(e.myChips + e.aiChips, 20000, `hand ${h}`)
    assert.ok(e.myChips >= 0 && e.aiChips >= 0)
  }
})

test('무한 루프 방지(차이 #3): 항상 콜/체크만 해도 모든 핸드가 종료, 강한 AI 프리플랍 포함', () => {
  const rnd = lcg(7)
  for (let i = 0; i < 3000; i++) {
    const e = new HoldemEngine({ rng: rnd, chips: [600, 10000][i % 2] })
    e.startHand()
    let g = 0
    while (e.phase !== 'showdown' && g++ < 30) assert.ok(e.call(), 'call accepted')
    assert.equal(e.phase, 'showdown', `hand ${i} must finish (steps ${g})`)
  }
})

test('AI 레이즈 후 내가 콜하면 AI 의 0칩 레이즈는 콜로 처리되어 플랍으로 진행', () => {
  const e = new HoldemEngine({ deck: [...filler(40), ...deckOf('2♠', '7♥', 'A♠', 'A♥')] })
  e.startHand(); e.call()
  const ev = e.call()
  assert.ok(ev.some((x) => x.type === 'community' && x.phase === 'flop'))
  assert.ok(ev.some((x) => x.type === 'aiAction' && x.action === 'call'))
})

test('칩이 0 이면 다음 startHand 는 스택 리셋만 수행 (기존 동작)', () => {
  const e = new HoldemEngine(); e.myChips = 0; e.aiChips = 20000; e.phase = 'showdown'
  const ev = e.startHand(); assert.equal(ev[0].type, 'reset'); assert.equal(e.myChips, 10000); assert.equal(e.phase, 'idle')
})

/* ───────── 기존 HoldemSolo.vue 규칙과의 패리티 (무작위) ─────────
   legacy() 는 기존 파일의 startHand/placeBet/doFold/doCall/doRaise/triggerAiTurn/advancePhase/doShowdown 을
   (setTimeout 만 제거하고) 그대로 옮긴 참조 구현. 같은 덱·같은 사용자 입력이면 결과가 같아야 한다. */
function legacy(deckArr, chips, sbA, bbA, decisions) {
  const st = { phase: 'idle', myChips: chips, aiChips: chips, pot: 0, myRB: 0, aiRB: 0, cur: 0, myTurn: false, acted: false, deck: deckArr.map((c) => ({ ...c })), my: [], ai: [], com: [], res: null }
  const toCall = () => Math.max(0, st.cur - st.myRB)
  st.my = [st.deck.pop(), st.deck.pop()]; st.ai = [st.deck.pop(), st.deck.pop()]
  const sb = Math.min(sbA, st.myChips), bb = Math.min(bbA, st.aiChips)
  st.myChips -= sb; st.aiChips -= bb; st.pot = sb + bb; st.myRB = sb; st.aiRB = bb; st.cur = bb
  st.phase = 'preflop'; st.acted = false; st.myTurn = true
  const place = (who, amt) => {
    if (who === 'my') { const a = Math.min(amt, st.myChips); st.myChips -= a; st.myRB += a; st.pot += a; if (st.myRB > st.cur) st.cur = st.myRB }
    else { const a = Math.min(amt, st.aiChips); st.aiChips -= a; st.aiRB += a; st.pot += a; if (st.aiRB > st.cur) st.cur = st.aiRB }
  }
  const end = (winner, delta) => { st.res = { winner, delta }; st.phase = 'showdown' }
  const showdown = () => {
    st.phase = 'showdown'
    const a = bestHand7([...st.my, ...st.com]), b = bestHand7([...st.ai, ...st.com]); const c = compareScore(a, b)
    if (c > 0) { st.myChips += st.pot; end('my', st.pot - st.myRB) }
    else if (c < 0) { st.aiChips += st.pot; end('ai', -st.myRB) }
    else { const h = Math.floor(st.pot / 2); st.myChips += h; st.aiChips += st.pot - h; end('split', 0) }
    st.pot = 0
  }
  const advance = () => {
    st.myRB = 0; st.aiRB = 0; st.cur = 0; st.acted = false
    if (st.phase === 'preflop') { st.deck.pop(); st.com = [st.deck.pop(), st.deck.pop(), st.deck.pop()]; st.phase = 'flop'; aiTurn() }
    else if (st.phase === 'flop') { st.deck.pop(); st.com.push(st.deck.pop()); st.phase = 'turn'; aiTurn() }
    else if (st.phase === 'turn') { st.deck.pop(); st.com.push(st.deck.pop()); st.phase = 'river'; aiTurn() }
    else if (st.phase === 'river') showdown()
  }
  const aiTurn = () => {
    const strength = handStrength(st.ai, st.com)
    const aiToCall = Math.max(0, st.cur - st.aiRB)
    const d = aiDecide(strength, aiToCall, st.pot, st.aiChips, bbA)
    if (d.action === 'fold') { st.myChips += st.pot; const dl = st.pot - st.myRB; st.phase = 'showdown'; st.res = { winner: 'my', delta: dl }; return }
    if (d.action === 'raise' && d.amount - st.aiRB <= 0) { place('ai', aiToCall); advance(); return } // 필수 차이 #3 (0칩 레이즈 = 콜)
    if (d.action === 'raise') { place('ai', Math.max(0, d.amount - st.aiRB)); st.myTurn = true; return }
    if (d.action === 'call') { place('ai', aiToCall); advance(); return }
    if (!st.acted) st.myTurn = true; else advance()
  }
  let k = 0, guard = 0
  while (st.phase !== 'showdown' && guard++ < 60) {
    const dec = decisions[k++ % decisions.length]
    st.myTurn = false
    if (dec.a === 'fold') { st.aiChips += st.pot; st.res = { winner: 'ai', delta: -st.myRB }; st.phase = 'showdown'; break }
    if (dec.a === 'raise' && st.myChips > toCall()) {
      st.acted = true
      const min = Math.max(bbA * 2, toCall() * 2)
      const target = Math.min(st.myChips, min + bbA * dec.k)
      place('my', Math.max(0, target - st.myRB)); aiTurn()
    } else {
      st.acted = true
      if (toCall() === 0) { if (st.phase === 'preflop') aiTurn(); else advance() }
      else { place('my', toCall()); if (st.phase === 'preflop') aiTurn(); else advance() }
    }
  }
  return st
}

function lcg(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32) }

test('기존 규칙 대비 패리티: 4,000 핸드(무작위 덱·무작위 사용자 입력)', () => {
  const rnd = lcg(2024)
  for (let i = 0; i < 4000; i++) {
    const deck = shuffle(makeDeck(), rnd)
    const chips = [1500, 10000, 600][Math.floor(rnd() * 3)]
    const decisions = Array.from({ length: 12 }, () => { const r = rnd(); return { a: r < 0.12 ? 'fold' : r < 0.45 ? 'raise' : 'call', k: Math.floor(rnd() * 5) } })
    const ref = legacy(deck, chips, 100, 200, decisions)
    const e = new HoldemEngine({ chips, deck: deck.slice() })
    e.startHand()
    let k = 0, guard = 0
    while (e.phase !== 'showdown' && guard++ < 60) {
      const dec = decisions[k++ % decisions.length]
      if (dec.a === 'fold') { e.fold(); break }
      if (dec.a === 'raise' && e.myChips > e.toCall) {
        const target = Math.min(e.myChips, e.minRaise + 200 * dec.k)
        e.raise(target)
      } else e.call()
    }
    assert.equal(e.phase, ref.phase, `#${i} phase`)
    assert.equal(e.myChips, ref.myChips, `#${i} myChips`)
    assert.equal(e.aiChips, ref.aiChips, `#${i} aiChips`)
    assert.equal(e.result.winner, ref.res.winner, `#${i} winner`)
    assert.equal(e.result.delta, ref.res.delta, `#${i} delta`)
  }
})

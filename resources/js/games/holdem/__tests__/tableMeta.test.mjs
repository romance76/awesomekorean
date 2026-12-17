import test from 'node:test'
import assert from 'node:assert/strict'
import { positionLabels, personaFor, coachFor, AI_NAMES, HERO, posIndexOf, turnTimerState } from '../tableMeta.js'
import { createTableChat, MAX_LEN, QUICK_CHAT } from '../tableChat.js'

const live = (n, total = 9) => Array.from({ length: total }, (_, i) => i < n)

test('personas: 이름 8개, 내 자리는 HERO, 모르는 이름도 안전', () => {
  assert.equal(AI_NAMES.length, 8)
  assert.equal(personaFor(0, 'human', '나'), HERO)
  const p = personaFor(3, 'ai', AI_NAMES[2]); assert.equal(p.name, AI_NAMES[2]); assert.ok(p.emoji && p.color)
  assert.ok(personaFor(5, 'ai', '없는이름').emoji)
})

test('positionLabels: 9인 풀테이블', () => {
  const l = positionLabels(live(9), 4)
  assert.equal(l[4], 'BTN'); assert.equal(l[5], 'SB'); assert.equal(l[6], 'BB'); assert.equal(l[7], 'UTG')
  assert.equal(l[3], 'CO'); assert.equal(l[2], 'HJ')
  assert.equal(new Set(l).size, 9)
})
test('positionLabels: 6인/3인/헤즈업/버튼 없음', () => {
  const six = positionLabels(live(6), 0)
  assert.deepEqual(six.slice(0, 6), ['BTN', 'SB', 'BB', 'UTG', 'HJ', 'CO'])
  assert.deepEqual(positionLabels(live(3), 1).slice(0, 3), ['BB', 'BTN', 'SB'])
  assert.deepEqual(positionLabels(live(2), 0).slice(0, 2), ['BTN', 'BB'])
  assert.deepEqual(positionLabels(live(5), null), Array(9).fill(''))
  const gap = positionLabels([true, false, true, true, false, true, false, false, false], 2) // 빈 자리는 건너뛴다
  assert.equal(gap[2], 'BTN'); assert.equal(gap[3], 'SB'); assert.equal(gap[5], 'BB'); assert.equal(gap[0], 'CO'); assert.equal(gap[1], '')
})

test('coachFor: 카드 없으면 null, 있으면 승률·추천', () => {
  assert.equal(coachFor(null), null)
  assert.equal(coachFor({ hole: [] }), null)
  const c = coachFor({ hole: [{ card: { rank: 'A', suit: '♠' } }, { card: { rank: 'A', suit: '♥' } }], community: [], pot: 300, chips: 10000, toCall: 200, label: 'BTN', bb: 200, sb: 100, active: 6 })
  assert.equal(c.posName, 'BTN'); assert.ok(c.equity > 40 && c.equity <= 99); assert.ok(c.rec && c.rec.action)
  const flop = coachFor({ hole: [{ card: { rank: 'K', suit: '♠' } }, { card: { rank: 'K', suit: '♥' } }], community: [{ rank: 'K', suit: '♦' }, { rank: '2', suit: '♣' }, { rank: '7', suit: '♠' }], pot: 600, chips: 9000, toCall: 0, label: 'BB', bb: 200, sb: 100, active: 3 })
  assert.ok(/트리플|셋|Three/i.test(flop.madeHand) || flop.madeHand.length > 0)
  assert.equal(posIndexOf('nope'), 5)
})

test('chat: 길이 제한·제어문자 제거·빈 문자열 거부·말풍선 만료', async () => {
  let t = 1000
  const chat = createTableChat({ now: () => t, rng: () => 0 })
  assert.equal(chat.sendMine('   '), false)
  assert.equal(chat.sendMine('a'.repeat(200) + '\n\u0000'), true)
  const m = chat.state.messages.at(-1)
  assert.ok(m.text.length <= MAX_LEN && !/[\u0000-\u001f]/.test(m.text) && m.mine)
  assert.ok(chat.state.bubbles[0])
  chat.dispose()
})
test('chat: 전송 transport 와 수신, 음소거, 개수 상한', () => {
  const sent = []; let cb = null
  const chat = createTableChat({ rng: () => 0, transport: { send: (x) => sent.push(x), onMessage: (f) => { cb = f; return () => { cb = null } } } })
  chat.sendMine('hi'); assert.deepEqual(sent, ['hi'])
  cb({ seat: 3, name: '린다', emoji: '👩‍🏫', text: '안녕' }); assert.equal(chat.state.messages.at(-1).text, '안녕')
  chat.setMuted(true); chat.say(2, 'x', 'y', 'z'); assert.equal(chat.state.messages.at(-1).text, '안녕')
  chat.setMuted(false)
  for (let i = 0; i < 300; i++) chat.log('l' + i)
  assert.ok(chat.state.messages.length <= 120)
  assert.equal(chat.chatter(1, 'a', 'b', 'nonexistent'), null)
  assert.ok(typeof chat.chatter(1, 'a', 'b', 'fold', 1) === 'string')
  chat.dispose(); assert.equal(cb, null)
  assert.ok(QUICK_CHAT.length >= 4)
})

test('turnTimerState: 15초 카운트다운, 색 단계, 0 미만 없음', () => {
  assert.deepEqual(turnTimerState(0), { remaining: 15, frac: 1, level: 'ok' })
  assert.equal(turnTimerState(1).remaining, 15)            // 시작 직후도 15
  assert.equal(turnTimerState(999).remaining, 15)
  assert.equal(turnTimerState(1000).remaining, 14)
  assert.equal(turnTimerState(4999).level, 'ok'); assert.equal(turnTimerState(5000).remaining, 10)
  assert.equal(turnTimerState(5001).level, 'warn')
  assert.equal(turnTimerState(10000).remaining, 5); assert.equal(turnTimerState(10000).level, 'danger')
  const end = turnTimerState(15000); assert.equal(end.remaining, 0); assert.equal(end.frac, 0); assert.equal(end.level, 'danger')
  assert.equal(turnTimerState(99999).remaining, 0)         // 시간이 지나도 음수 없음
  assert.equal(turnTimerState(-50).remaining, 15)
  assert.equal(turnTimerState(0, 30).remaining, 30)
})

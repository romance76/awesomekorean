// 실행: node --test resources/js/game3d/__tests__/seatLayout.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { createSeatLayout, minPairDistance } from '../seats/SeatLayout.js'

const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps
// 볼록 다각형 분리축 정리(SAT): 겹치면 true
function polysOverlap(A, B) {
  for (const P of [A, B]) {
    for (let i = 0; i < P.length; i++) {
      const p1 = P[i], p2 = P[(i + 1) % P.length]
      const ax = -(p2.z - p1.z), az = p2.x - p1.x
      const proj = (Q) => { let mn = Infinity, mx = -Infinity; for (const q of Q) { const d = q.x * ax + q.z * az; mn = Math.min(mn, d); mx = Math.max(mx, d) } return [mn, mx] }
      const [a0, a1] = proj(A), [b0, b1] = proj(B)
      if (a1 <= b0 || b1 <= a0) return false
    }
  }
  return true
}

for (const preset of ['blackjack6', 'holdem8']) {
  test(`${preset}: 슬롯 수와 좌우 대칭`, () => {
    const L = createSeatLayout(preset)
    assert.equal(L.slots.length, preset === 'blackjack6' ? 6 : 8)
    const N = L.count
    for (let i = 0; i < N; i++) {
      const a = L.slots[i].pos, b = L.slots[N - 1 - i].pos
      assert.ok(near(a.x, -b.x, 1e-9) && near(a.z, b.z, 1e-9), `slot ${i} mirror`)
    }
  })

  test(`${preset}: 카드 방향 — 모든 좌석의 카드 "위쪽"이 테이블 중심을 향함(오차 < 5°)`, () => {
    for (const portrait of [false, true]) {
      const L = createSeatLayout(preset, { portrait })
      for (const s of L.slots) {
        // 로컬 -z 를 y 회전한 벡터
        const dirx = -Math.sin(s.facing), dirz = -Math.cos(s.facing)
        const dot = dirx * s.toCenter.x + dirz * s.toCenter.z
        const err = Math.acos(Math.min(1, dot)) * 180 / Math.PI
        assert.ok(err < 5, `${preset} slot ${s.slot} portrait=${portrait} err=${err.toFixed(2)}°`)
      }
    }
  })

  test(`${preset}: 서버 좌석 ↔ 화면 슬롯 회전은 역함수이고 내 좌석은 heroSlot`, () => {
    const L = createSeatLayout(preset)
    for (let my = 0; my < L.count; my++) {
      assert.equal(L.viewSlot(my, my), L.heroSlot)
      for (let seat = 0; seat < L.count; seat++) assert.equal(L.seatOfSlot(L.viewSlot(seat, my), my), seat)
      // 모든 좌석이 서로 다른 슬롯
      assert.equal(new Set(Array.from({ length: L.count }, (_, s) => L.viewSlot(s, my))).size, L.count)
    }
  })

  test(`${preset}: 가로·세로 레이아웃 모두 좌석 손패 사각형끼리 겹치지 않음 (세로는 카드 축소 적용)`, () => {
    for (const portrait of [false, true]) {
      const L = createSeatLayout(preset, { portrait })
      for (let i = 0; i < L.count; i++) for (let j = i + 1; j < L.count; j++) {
        assert.ok(!polysOverlap(L.handFootprint(i), L.handFootprint(j)), `${preset} portrait=${portrait} hand footprints ${i}/${j} overlap`)
      }
    }
  })

  test(`${preset}: 카드/베팅/스택 앵커는 펠트(x∈[-8,8], z∈[-4.2,4.4]) 안, 정보 HUD 앵커는 레일 포함 테이블 안`, () => {
    for (const portrait of [false, true]) {
      const L = createSeatLayout(preset, { portrait })
      for (const s of L.slots) {
        for (const k of ['cards', 'bet', 'stack']) {
          const p = s.anchors[k]
          assert.ok(p.x >= -8 && p.x <= 8 && p.z >= -4.2 && p.z <= 4.4, `${k} out of felt ${p.x.toFixed(2)},${p.z.toFixed(2)} slot ${s.slot} portrait=${portrait}`)
        }
        const i = s.anchors.info
        assert.ok(Math.abs(i.x) <= 9.2 && i.z >= -4.9 && i.z <= 5.2, `info off table ${i.x.toFixed(2)},${i.z.toFixed(2)}`)
      }
    }
  })
}

test('홀덤 8좌석: 위쪽 중앙(딜러 자리)이 비어 있음 — 위쪽 두 좌석 사이 거리 ≥ 4', () => {
  const L = createSeatLayout('holdem8')
  const a = L.slots[0].pos, b = L.slots[7].pos
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= 4)
  // 위쪽 중앙(0,-3.5 부근)에서 가장 가까운 좌석까지 거리
  const d = Math.min(...L.slots.map(s => Math.hypot(s.pos.x, s.pos.z + 3.5)))
  assert.ok(d > 1.8, 'dealer spot clearance ' + d.toFixed(2))
})

test('관전(mySeat=null)은 서버 좌석 번호를 그대로 슬롯으로 사용', () => {
  const L = createSeatLayout('holdem8')
  for (let s = 0; s < 8; s++) assert.equal(L.viewSlot(s, null), s)
})

// 베팅 링/칩 스택이 어떤 좌석의 손패(카드)와도 겹치지 않는다 — 카드와 칩/컨트롤이 서로 가리지 않게 (카메라·가독성 재설계)
function circleHitsPoly(c, r, P) {
  let inside = true, md = Infinity
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length], ex = b.x - a.x, ez = b.z - a.z
    const t = Math.max(0, Math.min(1, ((c.x - a.x) * ex + (c.z - a.z) * ez) / (ex * ex + ez * ez)))
    md = Math.min(md, Math.hypot(c.x - (a.x + t * ex), c.z - (a.z + t * ez)))
    if (ex * (c.z - a.z) - ez * (c.x - a.x) < 0) inside = false
  }
  return inside || md < r
}
test('blackjack6(가로): 베팅 링(r=0.78)·칩 스택(r=0.55)이 모든 좌석 손패와 겹치지 않고, 베팅 링끼리도 겹치지 않음', () => {
  const L = createSeatLayout('blackjack6')
  for (let i = 0; i < L.count; i++) {
    for (let j = 0; j < L.count; j++) {
      const fp = L.handFootprint(j)
      assert.ok(!circleHitsPoly(L.slots[i].anchors.bet, 0.78, fp), `bet ${i} overlaps hand ${j}`)
      assert.ok(!circleHitsPoly(L.slots[i].anchors.stack, 0.55, fp), `stack ${i} overlaps hand ${j}`)
      if (i < j) {
        const a = L.slots[i].anchors.bet, b = L.slots[j].anchors.bet
        assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= 2 * 0.78, `bet rings ${i}/${j} overlap`)
      }
    }
  }
})
test('blackjack6: 내 카드가 가장 크고(1.0) 다른 좌석은 0.85, 세로 화면은 추가 축소', () => {
  const L = createSeatLayout('blackjack6')
  assert.equal(L.scaleOf(L.heroSlot), 1)
  for (let i = 0; i < L.count; i++) if (i !== L.heroSlot) assert.equal(L.scaleOf(i), 0.85)
  const P = createSeatLayout('blackjack6', { portrait: true })
  assert.ok(P.scaleOf(P.heroSlot) < 1)
})

test('holdem9: 9좌석, 내 좌석=슬롯0(아래 중앙)·가장 큰 카드, 가로·세로 모두 손패 겹침 없음, 베팅 링이 어떤 손패와도 겹치지 않음', () => {
  for (const portrait of [false, true]) {
    const L = createSeatLayout('holdem9', { portrait })
    assert.equal(L.count, 9); assert.equal(L.heroSlot, 0)
    assert.ok(L.slots[0].pos.z > 3 && Math.abs(L.slots[0].pos.x) < 1e-9, 'hero at bottom center')
    for (let i = 1; i < 9; i++) assert.ok(L.scaleOf(0) > L.scaleOf(i))
    for (let i = 0; i < 9; i++) for (let j = i + 1; j < 9; j++) assert.ok(!polysOverlap(L.handFootprint(i), L.handFootprint(j)), `holdem9 portrait=${portrait} hands ${i}/${j}`)
    for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) assert.ok(!circleHitsPoly(L.slots[i].anchors.bet, 0.45, L.handFootprint(j)), `holdem9 portrait=${portrait} bet ${i} overlaps hand ${j}`)
    // 커뮤니티 카드 줄(x∈[-4.0,4.0], z∈[-1.3,0.7]) 안에 AI 베팅 링 중심이 들어오지 않는다(가로, 가장자리 접촉은 허용)
    if (!portrait) for (let i = 1; i < 9; i++) { const b = L.slots[i].anchors.bet; assert.ok(!(Math.abs(b.x) < 3.9 && b.z > -1.3 && b.z < 0.7), `bet ${i} on community row ${b.x.toFixed(2)},${b.z.toFixed(2)}`) }
  }
})

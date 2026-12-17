import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveHudOverlaps } from '../seats/hudLayout.js'

test('겹치지 않는 라벨은 그대로', () => {
  const r = resolveHudOverlaps([{ id: 1, x: 50, y: 50, w: 40, h: 20 }, { id: 2, x: 150, y: 50, w: 40, h: 20 }], { w: 300, h: 200 })
  assert.equal(r.unresolved, 0); assert.ok(r.items.every((i) => i.moved === 0))
})
test('겹치는 라벨은 겹침 없이 분리되고 뷰포트 안', () => {
  const items = Array.from({ length: 8 }, (_, i) => ({ id: i, x: 150 + (i % 3) * 10, y: 100 + (i % 2) * 8, w: 70, h: 22 }))
  const r = resolveHudOverlaps(items, { w: 320, h: 376 })
  assert.equal(r.unresolved, 0)
  for (const it of r.items) { assert.ok(it.x >= 35 && it.x <= 285 && it.y >= 11 && it.y <= 365) }
})
test('공간이 부족하면 unresolved 를 보고한다', () => {
  const items = Array.from({ length: 20 }, (_, i) => ({ id: i, x: 40, y: 20, w: 70, h: 22 }))
  const r = resolveHudOverlaps(items, { w: 100, h: 60 })
  assert.ok(r.unresolved > 0)
})

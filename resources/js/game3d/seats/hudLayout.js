/**
 * hudLayout — 좌석 정보 HUD(닉네임/스택/아바타 라벨)의 화면 겹침 해소 (순수 함수, DOM 비의존)
 *
 * 입력: 투영된 라벨 중심(px)과 크기. 출력: 겹침이 없도록 최소 이동한 중심 좌표(뷰포트 안으로 클램프).
 * 좁은 화면(폰)에서 6~8좌석 라벨이 서로 겹치는 문제를 해결하기 위한 것이며,
 * 정말 자리가 부족하면 unresolved 개수를 반환해 호출 측이 라벨을 compact 모드로 전환하게 한다.
 */
export function resolveHudOverlaps(items, bounds, { iterations = 400, gap = 2 } = {}) {
  const P = items.map((it) => ({ ...it, ox: it.x, oy: it.y }))
  const clamp = (p) => {
    p.x = Math.max(p.w / 2, Math.min(bounds.w - p.w / 2, p.x))
    p.y = Math.max(p.h / 2, Math.min(bounds.h - p.h / 2, p.y))
  }
  P.forEach(clamp)
  let unresolved = 0
  for (let it = 0; it < iterations; it++) {
    let moved = false
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
      const a = P[i], b = P[j]
      const dx = b.x - a.x, dy = b.y - a.y
      const ox = (a.w + b.w) / 2 + gap - Math.abs(dx)
      const oy = (a.h + b.h) / 2 + gap - Math.abs(dy)
      if (ox > 0 && oy > 0) {
        moved = true
        // 겹침이 더 작은 축으로 밀어낸다
        if (oy <= ox) { const s = dy >= 0 ? 1 : -1; a.y -= s * oy / 2; b.y += s * oy / 2 }
        else { const s = dx >= 0 ? 1 : -1; a.x -= s * ox / 2; b.x += s * ox / 2 }
      }
    }
    P.forEach(clamp)
    if (!moved) break
  }
  for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
    const a = P[i], b = P[j]
    if ((a.w + b.w) / 2 + gap - Math.abs(b.x - a.x) > 0 && (a.h + b.h) / 2 + gap - Math.abs(b.y - a.y) > 0) unresolved++
  }
  if (unresolved > 0) {
    // 2단계: 탐욕 배치 — 원래 위치에서 가까운 순서로 겹치지 않는 자리를 나선형으로 탐색
    const placed = []
    const free = (c, w, h) => c.x - w / 2 >= 0 && c.x + w / 2 <= bounds.w && c.y - h / 2 >= 0 && c.y + h / 2 <= bounds.h &&
      placed.every((q) => !((w + q.w) / 2 + gap - Math.abs(c.x - q.x) > 0 && (h + q.h) / 2 + gap - Math.abs(c.y - q.y) > 0))
    unresolved = 0
    for (const p of P) {
      const base = { x: p.ox, y: p.oy }
      const cands = [{ x: 0, y: 0 }]
      const step = Math.max(6, Math.min(p.w, p.h) / 2)
      for (let r = 1; r <= 40; r++) for (let a = 0; a < 16; a++) cands.push({ x: Math.cos((a * Math.PI) / 8) * r * step, y: Math.sin((a * Math.PI) / 8) * r * step })
      let best = null
      for (const c of cands) {
        const pt = { x: Math.max(p.w / 2, Math.min(bounds.w - p.w / 2, base.x + c.x)), y: Math.max(p.h / 2, Math.min(bounds.h - p.h / 2, base.y + c.y)) }
        if (free(pt, p.w, p.h)) { best = pt; break }
      }
      if (best) { p.x = best.x; p.y = best.y } else { unresolved++ }
      placed.push({ x: p.x, y: p.y, w: p.w, h: p.h })
    }
  }
  return { items: P.map((p) => ({ id: p.id, x: p.x, y: p.y, moved: Math.hypot(p.x - p.ox, p.y - p.oy) })), unresolved }
}

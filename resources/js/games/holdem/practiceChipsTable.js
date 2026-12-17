/**
 * 홀덤 9인 테이블 연습 모드 가상 칩 저장소 — 실제 포인트/게임포인트/포커 지갑과 무관, 서버·지갑 호출 없음.
 * localStorage 에 { hero, aiCount } 만 저장 (사용 불가하면 메모리에서만 동작).
 */
import { TABLE_START_CHIPS } from './engineTable.js'

const KEY = 'ak_hd9_chips_v1'
const MAX = 1_000_000_000

export function loadTablePractice() {
  const def = { hero: TABLE_START_CHIPS, aiCount: 5 }
  try {
    const raw = window.localStorage.getItem(KEY)
    if (!raw) return def
    const o = JSON.parse(raw)
    const hero = Number.isInteger(o.hero) && o.hero >= 0 && o.hero <= MAX ? o.hero : def.hero
    const aiCount = Number.isInteger(o.aiCount) && o.aiCount >= 1 && o.aiCount <= 8 ? o.aiCount : def.aiCount
    return { hero, aiCount }
  } catch { return def }
}
export function saveTablePractice(hero, aiCount) {
  try { window.localStorage.setItem(KEY, JSON.stringify({ hero: Math.max(0, Math.floor(hero)), aiCount })) } catch { /* ignore */ }
}
export function resetTablePractice(aiCount = 5) {
  try { window.localStorage.removeItem(KEY) } catch { /* ignore */ }
  return { hero: TABLE_START_CHIPS, aiCount }
}

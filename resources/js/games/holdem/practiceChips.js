/**
 * 홀덤 연습 모드 가상 칩 저장소 — 실제 포인트/게임포인트/포커 지갑과 무관, 서버·지갑 호출 없음.
 * localStorage 에 { my, ai } 숫자 두 개만 저장 (사용 불가하면 메모리에서만 동작).
 */
import { HOLDEM_START_CHIPS } from './engine.js'

const KEY = 'ak_hd_practice_chips_v1'
const MAX = 1_000_000_000

export function loadPractice() {
  try {
    const raw = window.localStorage.getItem(KEY)
    if (!raw) return { my: HOLDEM_START_CHIPS, ai: HOLDEM_START_CHIPS }
    const o = JSON.parse(raw)
    const ok = (n) => Number.isInteger(n) && n >= 0 && n <= MAX
    if (!ok(o.my) || !ok(o.ai) || o.my + o.ai <= 0) return { my: HOLDEM_START_CHIPS, ai: HOLDEM_START_CHIPS }
    return { my: o.my, ai: o.ai }
  } catch {
    return { my: HOLDEM_START_CHIPS, ai: HOLDEM_START_CHIPS }
  }
}

export function savePractice(my, ai) {
  try { window.localStorage.setItem(KEY, JSON.stringify({ my: Math.max(0, Math.floor(my)), ai: Math.max(0, Math.floor(ai)) })) } catch { /* ignore */ }
}

export function resetPractice() {
  try { window.localStorage.removeItem(KEY) } catch { /* ignore */ }
  return { my: HOLDEM_START_CHIPS, ai: HOLDEM_START_CHIPS }
}

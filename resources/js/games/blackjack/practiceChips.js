/**
 * 연습 모드 전용 "가상 칩" 저장소.
 *
 * - 사이트 포인트(users.points), 게임포인트(users.game_points), 포커 지갑과 완전히 분리된다.
 * - 서버/지갑 API 를 호출하지 않는다 (axios·fetch import 없음).
 * - 브라우저 localStorage 에만 숫자 하나를 저장한다. 사용 불가(사생활 보호 모드 등)면
 *   메모리에서만 동작한다.
 * - 가상 칩은 금전적·환전 가치가 없다.
 */
import { PRACTICE_START_CHIPS } from './engine.js'

const KEY = 'ak_bj_practice_chips_v1'
const MAX_CHIPS = 1_000_000_000 // 비정상 값 방지

export function loadPracticeChips() {
  try {
    const raw = window.localStorage.getItem(KEY)
    if (raw === null) return PRACTICE_START_CHIPS
    const n = Math.floor(Number(raw))
    if (!Number.isFinite(n) || n < 0 || n > MAX_CHIPS) return PRACTICE_START_CHIPS
    return n
  } catch {
    return PRACTICE_START_CHIPS
  }
}

export function savePracticeChips(n) {
  try {
    window.localStorage.setItem(KEY, String(Math.max(0, Math.min(MAX_CHIPS, Math.floor(n)))))
  } catch { /* 저장 불가 — 무시 */ }
}

export function resetPracticeChips() {
  try { window.localStorage.removeItem(KEY) } catch { /* ignore */ }
  return PRACTICE_START_CHIPS
}

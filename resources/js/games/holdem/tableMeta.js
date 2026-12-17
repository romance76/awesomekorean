/**
 * tableMeta — 9인 테이블 화면용 순수 로직 (UI/three/axios/지갑 없음)
 *   - 페르소나: 기존 포커 화면(useAI.AI_PROFILES)의 이름·이모지·색을 좌석에 입힌다
 *   - 포지션 라벨: 버튼 기준으로 BTN/SB/BB/UTG… 를 계산 (좌석 수가 달라도 자연스러운 이름)
 *   - 코칭: 기존 코칭 엔진(useCoaching.getCoach)을 9인 엔진 상태에 연결
 * 규칙/결과는 건드리지 않는다.
 */
import { AI_PROFILES, getFoldReason } from '../../composables/useAI.js'
import { getCoach, POSITION_NAMES } from '../../composables/useCoaching.js'

/** 9인 엔진의 AI 이름 목록: 기존 화면과 같은 8명 */
export const AI_NAMES = AI_PROFILES.map((p) => p.name)
export const HERO = { name: '나', emoji: '😎', color: '#2196f3', style: 'player' }

/** 좌석 → 표시 정보. 사람(내 자리)은 HERO, AI 는 이름으로 프로필을 찾는다(없으면 순서대로). */
export function personaFor(seat, kind, name) {
  if (kind === 'human') return HERO
  const p = AI_PROFILES.find((x) => x.name === name) || AI_PROFILES[(Math.max(1, seat) - 1) % AI_PROFILES.length]
  return { name: p.name, emoji: p.emoji, color: p.color, style: p.style }
}

const TAIL = { 1: ['CO'], 2: ['HJ', 'CO'], 3: ['UTG', 'HJ', 'CO'], 4: ['UTG', 'MP', 'HJ', 'CO'], 5: ['UTG', 'UTG+1', 'MP', 'HJ', 'CO'], 6: ['UTG', 'UTG+1', 'MP', 'MP+1', 'HJ', 'CO'] }

/**
 * @param {boolean[]} live  좌석별 이번 판 참가 여부(빈 자리/탈락 false)
 * @param {number|null} button 버튼 좌석 (없으면 모두 '')
 * @returns {string[]} 좌석별 라벨 ('' 포함)
 */
export function positionLabels(live, button) {
  const n = live.length
  const out = Array(n).fill('')
  if (button == null || button < 0 || !live[button]) return out
  const order = []
  for (let k = 0; k < n; k++) { const i = (button + k) % n; if (live[i]) order.push(i) }
  const c = order.length
  if (c < 2) { out[order[0]] = 'BTN'; return out }
  if (c === 2) { out[order[0]] = 'BTN'; out[order[1]] = 'BB'; return out } // 헤즈업: 버튼이 SB 를 겸한다
  out[order[0]] = 'BTN'; out[order[1]] = 'SB'; out[order[2]] = 'BB'
  const tail = TAIL[Math.min(6, c - 3)] || []
  for (let k = 3; k < c; k++) out[order[k]] = tail[k - 3] || ''
  return out
}

/** 라벨 → 기존 코칭 엔진의 포지션 번호(0=BTN … 8=CO) */
const POS_INDEX = Object.fromEntries(Object.entries(POSITION_NAMES).map(([k, v]) => [v, Number(k)]))
export const posIndexOf = (label) => (label in POS_INDEX ? POS_INDEX[label] : 5)

/**
 * 내 차례/상황에 맞는 코칭 데이터. 카드가 없거나 판이 끝났으면 null.
 * @param {{hole:Array, community:Array, pot:number, chips:number, toCall:number, label:string, bb:number, sb:number, active:number}} s
 */
export function coachFor(s) {
  if (!s || !s.hole || s.hole.length !== 2) return null
  const cards = s.hole.map((h) => (h && h.card ? h.card : h)).filter(Boolean)
  if (cards.length !== 2) return null
  const comm = (s.community || []).filter(Boolean)
  return getCoach(cards, comm, comm.length >= 5 ? 'river' : comm.length === 4 ? 'turn' : comm.length === 3 ? 'flop' : 'preflop',
    s.pot, s.chips, posIndexOf(s.label), { sb: s.sb, bb: s.bb }, s.active, 0, s.active, s.toCall)
}

/** AI 가 폴드할 때 "왜 접었는지" 한 줄 (기존 화면의 폴드 카드 패널) */
export function foldReasonFor({ cards, community, toCall, chips, style, label, bb }) {
  try { return getFoldReason(cards, community, toCall, chips, style, posIndexOf(label), bb) } catch { return '' }
}

/**
 * 턴 타이머 표시 상태 (표시 전용: 시간이 끝나도 자동 행동은 없다).
 * @param {number} elapsedMs 내 차례가 시작된 뒤 경과 시간
 * @param {number} [total=15] 제한 표시 시간(초)
 * @returns {{remaining:number, frac:number, level:'ok'|'warn'|'danger'}} remaining: 남은 초(올림, 0 미만 없음), frac: 남은 비율 0~1
 */
export function turnTimerState(elapsedMs, total = 15) {
  const left = Math.max(0, total * 1000 - Math.max(0, elapsedMs || 0))
  const remaining = Math.ceil(left / 1000)
  return { remaining, frac: left / (total * 1000), level: remaining <= 5 ? 'danger' : remaining <= 10 ? 'warn' : 'ok' }
}

/**
 * 블랙잭 AI 의사결정 (연습 테이블 전용, 순수 함수).
 * 기본 전략표를 스플릿/인슈어런스 없는 규칙(이 프로젝트의 기존 규칙)에 맞게 단순화했다.
 * AI 는 자기 손패와 딜러 업카드만 본다 — 다른 좌석/덱/딜러 홀카드를 보지 않는다.
 * 라이브 멀티플레이에서는 같은 로직이 서버에서 실행되어야 한다(클라이언트 제출 AI 액션은 신뢰 금지).
 */
import { handScore } from '../engine.js'

export const AI_STYLES = ['basic', 'cautious', 'aggressive']

function isSoft(cards) {
  let score = 0, aces = 0
  for (const c of cards) { score += c.rank === 'A' ? 11 : ['J', 'Q', 'K'].includes(c.rank) ? 10 : parseInt(c.rank, 10); if (c.rank === 'A') aces++ }
  while (score > 21 && aces > 0) { score -= 10; aces-- }
  return aces > 0 && score <= 21 // 11 로 세는 에이스가 남아 있음
}

function upValue(card) {
  if (card.rank === 'A') return 11
  if (['J', 'Q', 'K'].includes(card.rank)) return 10
  return parseInt(card.rank, 10)
}

/**
 * @param {{cards:Array, upcard:object, canDouble:boolean, style?:string, rng?:()=>number, mistake?:number}} o
 * @returns {'hit'|'stand'|'double'}
 */
export function decideAction({ cards, upcard, canDouble, style = 'basic', rng = Math.random, mistake = 0.06 }) {
  const total = handScore(cards)
  const soft = isSoft(cards)
  const up = upValue(upcard)
  let act
  if (soft) {
    if (total >= 19) act = 'stand'
    else if (total === 18) act = (up >= 9) ? 'hit' : 'stand'
    else if (total >= 15 && up >= 4 && up <= 6) act = canDouble ? 'double' : 'hit'
    else act = 'hit'
  } else if (total >= 17) act = 'stand'
  else if (total >= 13) act = up <= 6 ? 'stand' : 'hit'
  else if (total === 12) act = (up >= 4 && up <= 6) ? 'stand' : 'hit'
  else if (total === 11) act = canDouble ? 'double' : 'hit'
  else if (total === 10) act = (canDouble && up <= 9) ? 'double' : 'hit'
  else if (total === 9) act = (canDouble && up >= 3 && up <= 6) ? 'double' : 'hit'
  else act = 'hit'

  // 스타일 보정
  if (style === 'cautious' && act === 'hit' && total >= 12 && !soft) act = 'stand'
  if (style === 'aggressive' && act === 'stand' && !soft && total === 16 && up >= 9) act = 'hit'
  // 사람다운 실수 (확률적, 별도 RNG 사용)
  if (mistake > 0 && rng() < mistake) {
    if (act === 'double') act = 'hit'
    else if (act === 'stand' && total <= 16) act = 'hit'
    else if (act === 'hit' && total >= 15 && !soft) act = 'stand'
  }
  if (act === 'double' && !canDouble) act = 'hit'
  return act
}

/** AI 베팅 정책: 잔액의 일정 비율 이내에서 면값 중 하나 */
export function decideBet({ chips, minBet = 100, rng = Math.random }) {
  if (chips < minBet) return 0
  const opts = [100, 200, 500, 1000, 2500].filter((b) => b >= minBet && b * 8 <= chips)
  if (!opts.length) return Math.min(chips, minBet)
  return opts[Math.floor(rng() * opts.length)]
}

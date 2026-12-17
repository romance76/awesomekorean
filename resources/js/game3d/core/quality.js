/**
 * 기기 성능 등급(티어) 판별 — LotteryStage3D.vue 의 판별 기준(coarse pointer, 코어 수, 메모리)을
 * 게임용으로 정리한 것. DOM/WebGL 컨텍스트 없이 호출 가능.
 */
export function detectTier() {
  try {
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
    const cores = navigator.hardwareConcurrency || 4
    const mem = navigator.deviceMemory || 4
    if (mem <= 2 || cores <= 2) return 'low'
    if (coarse || cores <= 4 || mem <= 4) return 'medium'
    return 'high'
  } catch {
    return 'medium'
  }
}

export const TIER_SETTINGS = {
  // seatHud: 좌석 정보 패널 상세도, bump: 범프맵 사용, envIntensity: 환경광 세기
  high:   { dprCap: 2,   antialias: true,  shadows: true,  shadowMap: 2048, cardTex: 512, anisotropy: 8, seatHud: 'full',    bump: true,  chipsCap: 12 },
  medium: { dprCap: 1.5, antialias: true,  shadows: true,  shadowMap: 1024, cardTex: 384, anisotropy: 4, seatHud: 'full',    bump: true,  chipsCap: 10 },
  low:    { dprCap: 1,   antialias: false, shadows: false, shadowMap: 512,  cardTex: 256, anisotropy: 1, seatHud: 'compact', bump: false, chipsCap: 6 },
}

export function prefersReducedMotion() {
  try { return matchMedia('(prefers-reduced-motion: reduce)').matches } catch { return false }
}

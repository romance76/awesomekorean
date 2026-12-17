/** 세로형(폰) 레이아웃으로 볼 화면 비율 기준: 가로/세로 < 1.05 (거의 정사각형까지 포함 — 컨트롤이 아래를 차지하는 폰 세로 화면) */
export const PORTRAIT_ASPECT = 1.05
export const isPortraitAspect = (aspect) => aspect < PORTRAIT_ASPECT

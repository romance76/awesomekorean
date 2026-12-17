<template>
  <div class="bjc" data-testid="bj-controls">
    <div class="bjc-stats">
      <div class="stat"><span class="k">가상 칩</span><span class="v gold" data-testid="bj-balance">{{ fmt(available) }}</span></div>
      <div class="stat"><span class="k">베팅</span><span class="v" data-testid="bj-bet">{{ fmt(view.bet) }}</span></div>
    </div>

    <!-- 베팅 -->
    <template v-if="view.phase === 'betting'">
      <div v-if="bankrupt" class="bjc-bankrupt">
        <p>가상 칩이 부족합니다. 연습용 칩이라 언제든 다시 시작할 수 있어요.</p>
        <button class="btn gold-btn" :disabled="busy" @click="$emit('reset')" data-testid="bj-reset">가상 칩 {{ fmt(START) }}으로 리셋</button>
      </div>
      <template v-else>
        <div class="bjc-chips" role="group" aria-label="칩 선택">
          <button v-for="c in CHIPS" :key="c" class="chip" :class="'chip-' + c"
            :disabled="c > available" :aria-label="`${fmt(c)} 칩 추가`" :data-testid="'bj-chip-' + c"
            @click="$emit('chip', c)">
            <span>{{ label(c) }}</span>
          </button>
        </div>
        <div class="bjc-row">
          <button class="btn ghost" :disabled="view.bet === 0" @click="$emit('clear')" data-testid="bj-clear">베팅 비우기</button>
          <button class="btn gold-btn grow" :disabled="!canDeal" @click="$emit('deal')" data-testid="bj-deal">
            딜 ({{ fmt(view.bet) }})
          </button>
        </div>
        <p class="hint">최소 베팅 {{ fmt(MIN) }} · 칩을 눌러 금액을 쌓으세요</p>
      </template>
    </template>

    <!-- 플레이 -->
    <div v-else-if="view.phase === 'player'" class="bjc-actions">
      <button class="btn act hit" :disabled="!canAct" @click="$emit('hit')" data-testid="bj-hit">히트</button>
      <button class="btn act stand" :disabled="!canAct" @click="$emit('stand')" data-testid="bj-stand">스탠드</button>
      <button class="btn act dbl" :disabled="!canDouble" @click="$emit('double')" data-testid="bj-double">더블 다운</button>
    </div>

    <!-- 종료 -->
    <div v-else class="bjc-row">
      <button class="btn gold-btn grow" :disabled="busy" @click="$emit('next')" data-testid="bj-next">다음 판</button>
    </div>

    <div class="bjc-foot">
      <span class="badge">연습 모드 · 가상 칩 (실제 포인트와 무관)</span>
      <button v-if="view.phase !== 'betting' || !bankrupt" class="link" :disabled="busy" @click="$emit('reset')" data-testid="bj-reset-small">칩 리셋</button>
    </div>
  </div>
</template>

<script setup>
defineProps({
  view: { type: Object, required: true },
  busy: Boolean,
  available: { type: Number, default: 0 },
  canDeal: Boolean,
  canAct: Boolean,
  canDouble: Boolean,
  bankrupt: Boolean,
})
defineEmits(['chip', 'clear', 'deal', 'hit', 'stand', 'double', 'next', 'reset'])
const CHIPS = [100, 500, 1000, 5000]
const START = 10000
const MIN = 100
const fmt = (n) => Number(n || 0).toLocaleString('en-US')
const label = (c) => (c >= 1000 ? c / 1000 + 'K' : String(c))
</script>

<style scoped>
.bjc { display: flex; flex-direction: column; gap: 10px; padding: 12px 14px calc(12px + env(safe-area-inset-bottom)); background: linear-gradient(180deg, rgba(8,12,10,.0), rgba(8,12,10,.82) 28%, #080c0a); }
.bjc-stats { display: flex; justify-content: center; gap: 28px; }
.stat { display: flex; flex-direction: column; align-items: center; line-height: 1.1; }
.stat .k { font-size: 11px; letter-spacing: .08em; color: #a8a08a; }
.stat .v { font-size: 20px; font-weight: 800; color: #f4ecd0; font-variant-numeric: tabular-nums; }
.stat .v.gold { color: #f0c862; }
.bjc-chips { display: flex; justify-content: center; gap: 12px; }
.chip { width: 56px; height: 56px; border-radius: 50%; border: 3px dashed rgba(255,255,255,.75); font-weight: 800; font-size: 14px; color: #fff; box-shadow: 0 4px 10px rgba(0,0,0,.5), inset 0 0 0 4px rgba(0,0,0,.18); transition: transform .12s, opacity .12s; touch-action: manipulation; }
.chip:active:not(:disabled) { transform: translateY(2px) scale(.96); }
.chip:disabled { opacity: .35; }
.chip-100 { background: #dcd7c8; color: #27408b; border-color: #27408b; }
.chip-500 { background: #b3122b; }
.chip-1000 { background: #1b4fa8; }
.chip-5000 { background: #16171b; color: #e9c46a; border-color: #e9c46a; }
.bjc-row { display: flex; gap: 10px; }
.grow { flex: 1; }
.btn { min-height: 48px; border-radius: 14px; font-weight: 800; font-size: 16px; padding: 0 16px; color: #fff; border: 1px solid rgba(255,255,255,.14); background: rgba(255,255,255,.08); touch-action: manipulation; transition: transform .1s, opacity .1s; }
.btn:active:not(:disabled) { transform: scale(.97); }
.btn:disabled { opacity: .4; }
.btn.ghost { background: rgba(255,255,255,.06); font-size: 14px; }
.gold-btn { background: linear-gradient(180deg, #f3d57a, #c9962b); color: #2b1c02; border-color: #f3d57a; box-shadow: 0 6px 18px rgba(201,150,43,.35); }
.bjc-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.act.hit { background: linear-gradient(180deg,#2f7bd6,#1d4f93); }
.act.stand { background: linear-gradient(180deg,#d4474f,#9a2430); }
.act.dbl { grid-column: 1 / -1; background: linear-gradient(180deg,#7c4bc4,#522d8a); min-height: 44px; }
.hint { text-align: center; font-size: 11px; color: #8d866f; margin: 0; }
.bjc-bankrupt { text-align: center; display: flex; flex-direction: column; gap: 10px; color: #e8dfc4; font-size: 13px; }
.bjc-bankrupt p { margin: 0; }
.bjc-foot { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.badge { font-size: 10.5px; color: #b9b096; background: rgba(255,255,255,.06); padding: 3px 9px; border-radius: 999px; }
.link { font-size: 12px; color: #b9b096; text-decoration: underline; background: none; border: 0; min-height: 32px; padding: 0 6px; }
.link:disabled { opacity: .4; }
@media (min-width: 900px) and (min-height: 521px) {
  /* 넓은 화면: 한 줄로 압축해 3D 테이블에 세로 공간을 더 준다 */
  .bjc { display: grid; grid-template-columns: auto 1fr; grid-auto-rows: auto; align-items: center; gap: 6px 28px; max-width: 980px; margin: 0 auto; width: 100%; padding-top: 8px; }
  .bjc-stats { grid-row: 1 / span 2; flex-direction: column; gap: 6px; }
  .hint { display: none; }
  .bjc-foot { grid-column: 1 / -1; }
}
@media (orientation: landscape) and (max-height: 520px) {
  /* 가로 모드 폰: 테이블 옆 세로 사이드바 */
  .bjc { height: 100%; overflow-y: auto; justify-content: center; gap: 8px; padding: 8px 12px calc(8px + env(safe-area-inset-bottom)) 12px; background: linear-gradient(90deg, rgba(8,12,10,.0), #080c0a 14%); }
  .bjc-stats { gap: 22px; }
  .stat .v { font-size: 17px; }
  .chip { width: 46px; height: 46px; font-size: 12px; }
  .bjc-chips { gap: 8px; }
  .btn { min-height: 42px; font-size: 15px; }
  .hint { display: none; }
  .badge { display: none; }
}
/* 세로 폰: 컨트롤을 낮춰 3D 테이블(카드)에 화면을 더 준다 — 히트/스탠드/더블 한 줄, 통계 한 줄 */
@media (orientation: portrait) and (max-width: 600px) {
  .bjc { gap: 6px; padding: 4px 10px calc(8px + env(safe-area-inset-bottom)); }
  .bjc-stats { gap: 22px; } .stat { flex-direction: row; gap: 8px; align-items: baseline; } .stat .v { font-size: 17px; }
  .chip { width: 48px; height: 48px; font-size: 12px; } .bjc-chips { gap: 9px; }
  .btn { min-height: 46px; font-size: 15px; padding: 0 8px; }
  .bjc-actions { grid-template-columns: 1fr 1fr 1fr; gap: 6px; }
  .act.dbl { grid-column: auto; min-height: 46px; }
  .badge { font-size: 10px; padding: 2px 8px; } .link { min-height: 28px; }
}
</style>

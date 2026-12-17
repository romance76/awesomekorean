<template>
  <div class="hdc" data-testid="hd9-controls">
    <div v-if="showMeter" class="meter" aria-hidden="true">
      <span class="k">핸드 강도</span>
      <div class="bar"><div class="fill" :style="{ width: Math.round(view.strength * 100) + '%', background: color }"></div></div>
      <span class="pct" :style="{ color }">{{ Math.round(view.strength * 100) }}%</span>
    </div>

    <div v-if="bankrupt" class="row bank">
      <span>가상 칩이 부족합니다. 연습용이라 언제든 다시 시작할 수 있어요.</span>
      <button class="btn gold-btn" :disabled="busy" @click="$emit('reset')" data-testid="hd9-reset-bank">가상 칩 10,000으로 리셋</button>
    </div>
    <div v-else-if="canStart" class="row">
      <button class="btn gold-btn grow" :disabled="busy" @click="$emit('start')" data-testid="hd9-start">{{ view.phase === 'idle' ? '게임 시작' : '다음 핸드' }}</button>
    </div>
    <div v-else-if="canAct" class="acts">
      <div class="row main">
        <button class="btn fold" @click="$emit('fold')" data-testid="hd9-fold">폴드</button>
        <button class="btn call" :class="{ check: view.toCall === 0 }" @click="$emit('call')" data-testid="hd9-call">{{ view.toCall === 0 ? '체크' : `콜 (${fmt(view.toCall)})` }}</button>
        <button class="btn allin" @click="doAllIn" data-testid="hd9-allin">올인</button>
        <button v-if="!wide" class="btn raise tgl" :disabled="!view.canRaise" :aria-expanded="open" @click="open = !open" data-testid="hd9-raise-toggle">레이즈 {{ open ? '▴' : '▾' }}</button>
      </div>
      <div v-if="view.canRaise && (wide || open)" class="row raise-row" data-testid="hd9-raise-panel">
        <input type="range" :min="lo" :max="hi" :step="step" v-model.number="amount" aria-label="레이즈 금액" data-testid="hd9-raise-slider" />
        <div class="presets">
          <button class="chip" @click="amount = clamp(potBet(0.5))">½팟</button>
          <button class="chip" @click="amount = clamp(potBet(1))">팟</button>
        </div>
        <button class="btn raise" @click="doRaise" data-testid="hd9-raise-confirm">레이즈 <b data-testid="hd9-raise-amount">{{ fmt(amount) }}</b></button>
      </div>
    </div>
    <div v-else class="row"><div class="wait" data-testid="hd9-wait">{{ view.thinking != null ? `${view.seats[view.thinking].name} 생각 중…` : '진행 중…' }}</div></div>

    <div class="foot">
      <span class="badge"><span class="bl">연습 모드 · </span>가상 칩 (실제 포인트와 무관)<span class="bl"> · 블라인드 {{ fmt(blinds.small) }}/{{ fmt(blinds.big) }}</span></span>
      <button class="link" :disabled="busy" @click="$emit('reset')" data-testid="hd9-reset">칩 리셋</button>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, watch, onMounted, onBeforeUnmount } from 'vue'
const props = defineProps({
  view: { type: Object, required: true }, busy: Boolean, canStart: Boolean, canAct: Boolean, bankrupt: Boolean,
  blinds: { type: Object, default: () => ({ small: 100, big: 200 }) },
})
const emit = defineEmits(['start', 'fold', 'call', 'raise', 'reset'])
const amount = ref(0)
const open = ref(false)
// 넓은 화면(코칭/채팅 패널이 보이는 폭)에서는 레이즈 슬라이더를 항상 보여주고, 좁은 화면에서는 버튼으로 펼친다(세로 공간 확보)
const wide = ref(false)
let mq = null
const onMq = () => { wide.value = !!(mq && mq.matches) }
onMounted(() => { try { mq = matchMedia('(min-width: 1100px) and (min-height: 560px)'); onMq(); mq.addEventListener('change', onMq) } catch { wide.value = false } })
onBeforeUnmount(() => { try { mq && mq.removeEventListener('change', onMq) } catch { /* ignore */ } })
const fmt = (n) => Number(n || 0).toLocaleString('en-US')
const lo = computed(() => Math.min(props.view.minRaiseTo, hi.value))
const hi = computed(() => Math.max(props.view.maxRaiseTo, 0))
const step = computed(() => props.blinds.small)
const clamp = (n) => Math.max(lo.value, Math.min(hi.value, Math.round(n / step.value) * step.value))
const potBet = (f) => props.view.seats[0].bet + props.view.toCall + (props.view.pot + props.view.toCall) * f
function doRaise() { emit('raise', amount.value); open.value = false }
// 올인: 레이즈가 가능하면 전 재산 레이즈, 칩이 콜 금액 이하이면 콜이 곧 올인
function doAllIn() { if (props.view.canRaise) emit('raise', hi.value); else emit('call') }
watch(() => [props.view.minRaiseTo, props.view.myTurn, props.view.phase], () => { amount.value = lo.value; open.value = false }, { immediate: true })
const showMeter = computed(() => props.view.phase !== 'idle' && props.view.phase !== 'showdown' && props.view.seats[0].hole.filter(Boolean).length === 2)
const color = computed(() => (props.view.strength > 0.7 ? '#4ade80' : props.view.strength > 0.4 ? '#facc15' : '#f87171'))
</script>

<style scoped>
.hdc { display: flex; flex-direction: column; gap: 8px; padding: 10px 14px calc(10px + env(safe-area-inset-bottom)); background: linear-gradient(180deg, rgba(8,12,20,0), rgba(8,12,20,.85) 26%, #080c14); max-width: 760px; margin: 0 auto; width: 100%; box-sizing: border-box; }
.meter { display: flex; align-items: center; gap: 8px; font-size: 11px; color: #9aa6bd; } .bar { flex: 1; height: 8px; border-radius: 99px; background: rgba(255,255,255,.1); overflow: hidden; } .fill { height: 100%; border-radius: 99px; transition: width .3s; } .pct { font-weight: 800; min-width: 34px; text-align: right; }
.row { display: flex; gap: 8px; align-items: center; } .grow { flex: 1; } .bank { flex-direction: column; text-align: center; font-size: 13px; gap: 8px; }
.btn { flex: 1; min-height: 46px; border-radius: 10px; font-weight: 800; font-size: 15px; padding: 0 12px; color: #fff; border: 0; background: rgba(255,255,255,.08); touch-action: manipulation; box-shadow: inset 0 -2px 0 rgba(0,0,0,.28); white-space: nowrap; }
.btn:disabled { opacity: .4; } .btn:active { filter: brightness(.9); }
.gold-btn, .raise { background: linear-gradient(180deg, #f2c94c, #d9a21b); color: #2a1c02; }
.fold { background: linear-gradient(180deg, #d8303a, #a51c26); } .call { background: linear-gradient(180deg, #25a85a, #167a3e); } .call.check { background: linear-gradient(180deg, #2f7bd6, #1d4f93); }
.allin { background: linear-gradient(180deg, #e0245e, #a8123f); }
.raise b { font-variant-numeric: tabular-nums; margin-left: 4px; }
.acts { display: flex; flex-direction: column; gap: 8px; }
.raise-row { gap: 8px; } .raise-row input[type=range] { flex: 1; min-width: 80px; accent-color: #f2c94c; min-height: 28px; }
.presets { display: flex; gap: 4px; } .chip { min-height: 34px; padding: 0 9px; border-radius: 8px; background: rgba(255,255,255,.1); border: 1px solid rgba(255,255,255,.16); color: #e6ebf5; font-size: 12px; font-weight: 700; }
.raise-row .raise { flex: 0 0 auto; min-width: 132px; } .btn.tgl { flex: 0 0 auto; min-width: 104px; }
.wait { flex: 1; text-align: center; padding: 12px; color: #9aa6bd; font-size: 14px; }
.foot { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.badge { font-size: 10.5px; color: #9aa6bd; background: rgba(255,255,255,.06); padding: 3px 9px; border-radius: 999px; }
.badge { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.link { white-space: nowrap; flex: none; font-size: 12px; color: #9aa6bd; text-decoration: underline; background: none; border: 0; min-height: 32px; padding: 0 6px; } .link:disabled { opacity: .4; }
/* 넓은 화면: 액션 한 줄 + 핸드 강도 막대는 좌측 코칭 패널의 승률과 중복이라 숨김 → 테이블이 더 크게 */
@media (min-width: 1100px) and (min-height: 560px) {
  .hdc { max-width: 1060px; gap: 4px; padding: 8px 14px calc(6px + env(safe-area-inset-bottom)); } .meter { display: none; }
  .acts { flex-direction: row; align-items: center; } .acts .main { flex: 1 1 46%; } .acts .raise-row { flex: 1 1 54%; } .btn { min-height: 42px; }
}
@media (max-width: 400px) { .badge .bl { display: none; } }
@media (orientation: portrait) and (max-width: 600px) {
  .hdc { gap: 6px; padding: 4px 10px calc(8px + env(safe-area-inset-bottom)); } .btn { min-height: 44px; font-size: 14px; padding: 0 8px; } .badge { font-size: 10px; padding: 2px 8px; }
  .raise-row { flex-wrap: wrap; } .raise-row input[type=range] { flex: 1 1 100%; order: 0; } .raise-row .presets { order: 1; } .raise-row .raise { order: 2; flex: 1; }
}
@media (orientation: landscape) and (max-height: 520px) {
  .hdc { height: 100%; overflow-y: auto; justify-content: center; gap: 8px; padding: 8px 12px calc(8px + env(safe-area-inset-bottom)); background: linear-gradient(90deg, rgba(8,12,20,0), #080c14 14%); } .btn { min-height: 42px; font-size: 14px; } .badge { display: none; }
  .acts .main { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; } .acts .main .btn { min-width: 0; } .btn.tgl { min-width: 0; }
  .raise-row { flex-wrap: wrap; } .raise-row input[type=range] { flex: 1 1 100%; } .raise-row .raise { flex: 1; min-width: 0; }
}
</style>

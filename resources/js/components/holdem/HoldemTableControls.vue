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
    <template v-else-if="canAct">
      <div class="row">
        <button class="btn fold" @click="$emit('fold')" data-testid="hd9-fold">폴드</button>
        <button class="btn call" @click="$emit('call')" data-testid="hd9-call">{{ view.toCall === 0 ? '체크' : `콜 ${fmt(view.toCall)}` }}</button>
        <button class="btn raise" :disabled="!view.canRaise" @click="open = !open" data-testid="hd9-raise-toggle">레이즈</button>
      </div>
      <div v-if="open && view.canRaise" class="panel" data-testid="hd9-raise-panel">
        <div class="amt">레이즈 금액 <b data-testid="hd9-raise-amount">{{ fmt(amount) }}</b></div>
        <input type="range" :min="lo" :max="hi" :step="step" v-model.number="amount" aria-label="레이즈 금액" data-testid="hd9-raise-slider" />
        <div class="row small">
          <button class="btn ghost" @click="amount = lo">Min</button>
          <button class="btn ghost" @click="amount = clamp(potBet(0.5))">1/2 팟</button>
          <button class="btn ghost" @click="amount = clamp(potBet(1))">팟</button>
          <button class="btn ghost" @click="amount = hi" data-testid="hd9-allin">올인</button>
          <button class="btn go" @click="doRaise" data-testid="hd9-raise-confirm">확인</button>
        </div>
      </div>
    </template>
    <div v-else class="row"><div class="wait" data-testid="hd9-wait">{{ view.thinking != null ? `${view.seats[view.thinking].name} 생각 중…` : '진행 중…' }}</div></div>

    <div class="foot">
      <span class="badge">연습 모드 · 가상 칩 (실제 포인트와 무관) · 블라인드 {{ fmt(blinds.small) }}/{{ fmt(blinds.big) }}</span>
      <button class="link" :disabled="busy" @click="$emit('reset')" data-testid="hd9-reset">칩 리셋</button>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
const props = defineProps({
  view: { type: Object, required: true }, busy: Boolean, canStart: Boolean, canAct: Boolean, bankrupt: Boolean,
  blinds: { type: Object, default: () => ({ small: 100, big: 200 }) },
})
const emit = defineEmits(['start', 'fold', 'call', 'raise', 'reset'])
const open = ref(false)
const amount = ref(0)
const fmt = (n) => Number(n || 0).toLocaleString('en-US')
const lo = computed(() => Math.min(props.view.minRaiseTo, hi.value))
const hi = computed(() => Math.max(props.view.maxRaiseTo, 0))
const step = computed(() => props.blinds.small)
const clamp = (n) => Math.max(lo.value, Math.min(hi.value, Math.round(n / step.value) * step.value))
const potBet = (f) => props.view.seats[0].bet + props.view.toCall + (props.view.pot + props.view.toCall) * f
function doRaise() { emit('raise', amount.value); open.value = false }
watch(() => [props.view.minRaiseTo, props.view.myTurn, props.view.phase], () => { amount.value = lo.value; open.value = false }, { immediate: true })
const showMeter = computed(() => props.view.phase !== 'idle' && props.view.phase !== 'showdown' && props.view.seats[0].hole.filter(Boolean).length === 2)
const color = computed(() => (props.view.strength > 0.7 ? '#4ade80' : props.view.strength > 0.4 ? '#facc15' : '#f87171'))
</script>

<style scoped>
.hdc { display: flex; flex-direction: column; gap: 8px; padding: 10px 14px calc(10px + env(safe-area-inset-bottom)); background: linear-gradient(180deg, rgba(8,12,10,0), rgba(8,12,10,.85) 26%, #080c0a); max-width: 760px; margin: 0 auto; width: 100%; box-sizing: border-box; }
.meter { display: flex; align-items: center; gap: 8px; font-size: 11px; color: #a8a08a; } .bar { flex: 1; height: 8px; border-radius: 99px; background: rgba(255,255,255,.1); overflow: hidden; } .fill { height: 100%; border-radius: 99px; transition: width .3s; } .pct { font-weight: 800; min-width: 34px; text-align: right; }
.row { display: flex; gap: 10px; align-items: center; } .row.small { gap: 6px; } .grow { flex: 1; } .bank { flex-direction: column; text-align: center; font-size: 13px; gap: 8px; }
.btn { flex: 1; min-height: 48px; border-radius: 14px; font-weight: 800; font-size: 16px; padding: 0 12px; color: #fff; border: 1px solid rgba(255,255,255,.14); background: rgba(255,255,255,.08); touch-action: manipulation; }
.btn:disabled { opacity: .4; } .btn.ghost { min-height: 38px; font-size: 13px; padding: 0 8px; }
.gold-btn { background: linear-gradient(180deg, #f3d57a, #c9962b); color: #2b1c02; border-color: #f3d57a; }
.fold { background: linear-gradient(180deg, #d4474f, #9a2430); } .call { background: linear-gradient(180deg, #2f7bd6, #1d4f93); } .raise { background: linear-gradient(180deg, #2fb36a, #1d7a47); } .go { background: linear-gradient(180deg, #f3d57a, #c9962b); color: #2b1c02; }
.panel { display: flex; flex-direction: column; gap: 8px; padding: 10px; border-radius: 14px; background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.12); }
.amt { font-size: 13px; color: #b9b096; } .amt b { color: #f0c862; font-size: 18px; margin-left: 6px; font-variant-numeric: tabular-nums; }
input[type=range] { width: 100%; accent-color: #f0c862; min-height: 28px; }
.wait { flex: 1; text-align: center; padding: 12px; color: #b9b096; font-size: 14px; }
.foot { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.badge { font-size: 10.5px; color: #b9b096; background: rgba(255,255,255,.06); padding: 3px 9px; border-radius: 999px; }
.link { font-size: 12px; color: #b9b096; text-decoration: underline; background: none; border: 0; min-height: 32px; padding: 0 6px; } .link:disabled { opacity: .4; }
@media (orientation: portrait) and (max-width: 600px) {
  .hdc { gap: 6px; padding: 4px 10px calc(8px + env(safe-area-inset-bottom)); } .btn { min-height: 46px; font-size: 15px; padding: 0 8px; } .badge { font-size: 10px; padding: 2px 8px; }
}
@media (orientation: landscape) and (max-height: 520px) {
  .hdc { height: 100%; overflow-y: auto; justify-content: center; gap: 8px; padding: 8px 12px calc(8px + env(safe-area-inset-bottom)); background: linear-gradient(90deg, rgba(8,12,10,0), #080c0a 14%); } .btn { min-height: 42px; font-size: 15px; } .badge { display: none; }
}
</style>

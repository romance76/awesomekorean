<template>
  <div class="hdc" data-testid="hd-controls">
    <div class="meter" v-if="showMeter" aria-hidden="true">
      <span class="k">핸드 강도</span>
      <div class="bar"><div class="fill" :style="{ width: Math.round(view.strength * 100) + '%', background: color }"></div></div>
      <span class="pct" :style="{ color }">{{ Math.round(view.strength * 100) }}%</span>
    </div>

    <!-- 대기 / 종료 -->
    <div v-if="canStart" class="row">
      <button class="btn gold-btn grow" :disabled="busy" @click="$emit('start')" data-testid="hd-start">
        {{ view.phase === 'idle' ? '게임 시작' : '다음 핸드' }}
      </button>
    </div>

    <!-- 내 차례 -->
    <template v-else-if="canAct">
      <div class="row">
        <button class="btn fold" @click="$emit('fold')" data-testid="hd-fold">폴드</button>
        <button class="btn call" @click="$emit('call')" data-testid="hd-call">{{ view.toCall === 0 ? '체크' : `콜 ${fmt(view.toCall)}` }}</button>
        <button class="btn raise" :disabled="!view.canRaise" @click="open = !open" data-testid="hd-raise-toggle">레이즈</button>
      </div>
      <div v-if="open && view.canRaise" class="panel" data-testid="hd-raise-panel">
        <div class="amt">레이즈 금액 <b data-testid="hd-raise-amount">{{ fmt(amount) }}</b></div>
        <input type="range" :min="lo" :max="hi" :step="step" v-model.number="amount" aria-label="레이즈 금액" data-testid="hd-raise-slider" />
        <div class="row small">
          <button class="btn ghost" @click="amount = lo">Min</button>
          <button class="btn ghost" @click="amount = clamp(Math.round((view.maxRaise + view.toCall) / 2))">1/2</button>
          <button class="btn ghost" @click="amount = hi" data-testid="hd-allin">올인</button>
          <button class="btn go" @click="doRaise" data-testid="hd-raise-confirm">확인</button>
        </div>
      </div>
    </template>

    <div v-else class="row"><div class="wait" data-testid="hd-wait">{{ view.aiThinking ? 'AI가 생각 중…' : '진행 중…' }}</div></div>

    <div class="foot">
      <span class="badge">연습 모드 · 가상 칩 (실제 포인트와 무관) · 블라인드 {{ fmt(blinds.small) }}/{{ fmt(blinds.big) }}</span>
      <button class="link" :disabled="busy" @click="$emit('reset')" data-testid="hd-reset">칩 리셋</button>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
const props = defineProps({
  view: { type: Object, required: true }, busy: Boolean, canStart: Boolean, canAct: Boolean,
  blinds: { type: Object, default: () => ({ small: 100, big: 200 }) },
})
const emit = defineEmits(['start', 'fold', 'call', 'raise', 'reset'])
const open = ref(false)
const amount = ref(0)
const fmt = (n) => Number(n || 0).toLocaleString('en-US')
const clamp = (n) => Math.max(lo.value, Math.min(hi.value, n))
const lo = computed(() => Math.min(props.view.minRaise, hi.value))
const hi = computed(() => Math.max(props.view.maxRaise, 0))
const step = computed(() => props.blinds.big)
watch(() => [props.view.minRaise, props.view.myTurn, props.view.phase], () => { amount.value = lo.value; open.value = false }, { immediate: true })
const showMeter = computed(() => props.view.phase !== 'idle' && props.view.phase !== 'showdown' && props.view.myHole.filter(Boolean).length === 2)
const color = computed(() => (props.view.strength > 0.7 ? '#4ade80' : props.view.strength > 0.4 ? '#facc15' : '#f87171'))
function doRaise() { emit('raise', amount.value); open.value = false }
</script>

<style scoped>
.hdc { display: flex; flex-direction: column; gap: 9px; padding: 10px 14px calc(10px + env(safe-area-inset-bottom)); background: linear-gradient(180deg, rgba(8,12,10,0), rgba(8,12,10,.85) 26%, #080c0a); }
.meter { display: flex; align-items: center; gap: 8px; font-size: 11px; color: #a8a08a; }
.meter .bar { flex: 1; height: 7px; border-radius: 99px; background: rgba(255,255,255,.1); overflow: hidden; }
.meter .fill { height: 100%; transition: width .4s; }
.meter .pct { width: 34px; text-align: right; font-weight: 800; }
.row { display: flex; gap: 8px; }
.row.small { margin-top: 8px; }
.grow { flex: 1; }
.btn { flex: 1; min-height: 48px; border-radius: 14px; font-weight: 800; font-size: 16px; color: #fff; border: 1px solid rgba(255,255,255,.14); background: rgba(255,255,255,.08); touch-action: manipulation; transition: transform .1s, opacity .1s; }
.btn:active:not(:disabled) { transform: scale(.97); }
.btn:disabled { opacity: .4; }
.gold-btn { background: linear-gradient(180deg, #f3d57a, #c9962b); color: #2b1c02; border-color: #f3d57a; box-shadow: 0 6px 18px rgba(201,150,43,.35); }
.fold { background: linear-gradient(180deg, #d4474f, #9a2430); }
.call { background: linear-gradient(180deg, #2f7bd6, #1d4f93); }
.raise { background: linear-gradient(180deg, #2fae6a, #1b7a47); }
.panel { background: rgba(0,0,0,.55); border: 1px solid rgba(255,255,255,.12); border-radius: 14px; padding: 10px 12px; }
.amt { font-size: 12px; color: #c9c2aa; margin-bottom: 6px; } .amt b { color: #f0c862; font-size: 16px; margin-left: 6px; }
.panel input[type=range] { width: 100%; accent-color: #4ade80; }
.btn.ghost { min-height: 38px; font-size: 13px; background: rgba(255,255,255,.08); }
.btn.go { min-height: 38px; font-size: 14px; background: rgba(34,197,94,.45); border-color: rgba(34,197,94,.7); }
.wait { flex: 1; text-align: center; padding: 14px; font-size: 14px; color: #b9b096; background: rgba(255,255,255,.05); border-radius: 14px; }
.foot { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.badge { font-size: 10.5px; color: #b9b096; background: rgba(255,255,255,.06); padding: 3px 9px; border-radius: 999px; }
.link { font-size: 12px; color: #b9b096; text-decoration: underline; background: none; border: 0; min-height: 32px; padding: 0 6px; } .link:disabled { opacity: .4; }
@media (min-width: 900px) and (min-height: 521px) { .hdc { max-width: 760px; margin: 0 auto; width: 100%; padding-top: 6px; } }
@media (orientation: landscape) and (max-height: 520px) {
  .hdc { height: 100%; overflow-y: auto; justify-content: center; gap: 7px; background: linear-gradient(90deg, rgba(8,12,10,0), #080c0a 14%); }
  .btn { min-height: 42px; font-size: 14px; } .badge { display: none; }
}
</style>

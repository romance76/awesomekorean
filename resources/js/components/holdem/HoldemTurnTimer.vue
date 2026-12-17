<template>
  <div class="tt" :class="[level, { zero: remaining === 0 }]" role="timer" :aria-label="`내 차례 ${remaining}초`" data-testid="hd9-timer">
    <svg viewBox="0 0 56 56" class="ring" aria-hidden="true">
      <circle cx="28" cy="28" r="24" fill="none" stroke="rgba(255,255,255,.12)" stroke-width="4" />
      <circle cx="28" cy="28" r="24" fill="none" class="arc" stroke-width="4" stroke-linecap="round" :stroke-dasharray="C" :stroke-dashoffset="C * (1 - frac)" />
    </svg>
    <span class="num" data-testid="hd9-timer-num">{{ remaining }}</span>
    <span class="who">{{ label }}</span>
  </div>
</template>

<script setup>
defineProps({ remaining: { type: Number, default: 15 }, frac: { type: Number, default: 1 }, level: { type: String, default: 'ok' }, label: { type: String, default: '나' } })
const C = 150.8 // 2π·24
</script>

<style scoped>
.tt { position: relative; width: 58px; display: flex; flex-direction: column; align-items: center; pointer-events: none; font-family: ui-monospace, Menlo, Consolas, monospace; }
.ring { width: 56px; height: 56px; transform: rotate(-90deg); }
.arc { stroke: #22c55e; transition: stroke-dashoffset .22s linear, stroke .3s; }
.tt.warn .arc { stroke: #f59e0b; } .tt.danger .arc { stroke: #ef4444; }
.num { position: absolute; top: 0; left: 0; width: 56px; height: 56px; display: grid; place-items: center; font-size: 19px; font-weight: 900; color: #fff; text-shadow: 0 1px 6px rgba(0,0,0,.7); font-variant-numeric: tabular-nums; }
.tt.danger .num { color: #f87171; } .tt.zero .num { animation: ttpulse .8s ease-in-out infinite; }
.who { margin-top: 1px; font-size: 9px; font-weight: 800; color: rgba(255,255,255,.6); font-family: 'Noto Sans KR', sans-serif; }
@keyframes ttpulse { 50% { opacity: .35; } }
@media (prefers-reduced-motion: reduce) { .arc { transition: none; } .tt.zero .num { animation: none; } }
</style>

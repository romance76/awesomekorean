<template>
  <div class="hs" aria-hidden="false">
    <div v-if="pot > 0 && anchors" class="hs-pot" :style="pos(anchors.pot)" data-testid="hd9-pot">POT <b>{{ fmt(pot) }}</b></div>
    <template v-for="s in resolved" :key="s.seat">
      <div v-if="s.kind !== 'empty' && !s.hidden" class="hs-seat" :class="{ me: s.seat === 0, active: s.seat === current, folded: s.folded, compact, win: s.delta > 0 && phase === 'showdown' }" :style="pos(s)" :data-testid="'hd9-seat-' + s.seat">
        <span v-if="s.label && !s.folded" class="act" :class="actClass(s.label)">{{ s.label }}</span>
        <span v-else-if="s.folded" class="act fold">폴드</span>
        <span v-else-if="thinking === s.seat" class="act think">생각 중</span>
        <span class="av" :style="{ background: s.bg }" aria-hidden="true">
          <svg viewBox="0 0 40 40" width="100%" height="100%"><circle cx="20" cy="15" r="7.5" :fill="s.skin"/><path d="M5 40c0-9.5 6.7-15 15-15s15 5.5 15 15z" :fill="s.cloth"/></svg>
          <i v-if="s.seat === button" class="dbtn">D</i>
        </span>
        <span class="cap">
          <span class="nm">{{ s.name }}</span>
          <span class="ch">{{ compact ? short(s.chips) : fmt(s.chips) }}</span>
        </span>
        <span v-if="phase === 'showdown' && s.delta !== null && s.delta !== 0" class="bd" :class="s.delta > 0 ? 'win' : 'lose'">{{ s.delta > 0 ? '+' : '−' }}{{ fmt(Math.abs(s.delta)) }}</span>
        <span v-else-if="s.reveal && !compact" class="bd hand">{{ s.reveal }}</span>
      </div>
      <div v-else-if="!compact && s.kind === 'empty' && !s.hidden" class="hs-open" :style="pos(s)" aria-hidden="true">빈 자리</div>
    </template>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { resolveHudOverlaps } from '../../game3d/seats/hudLayout.js'

const props = defineProps({
  seats: { type: Array, required: true }, anchors: { type: Object, default: null }, current: { type: Number, default: null },
  thinking: { type: Number, default: null }, button: { type: Number, default: null }, pot: { type: Number, default: 0 }, phase: { type: String, default: 'idle' }, compact: Boolean,
})
const fmt = (n) => Number(n || 0).toLocaleString('en-US')
const short = (n) => (n >= 10000 ? (n / 1000).toFixed(n % 1000 === 0 ? 0 : 1) + 'K' : fmt(n))
const pos = (p) => ({ left: (p.x ?? 0) + 'px', top: (p.y ?? 0) + 'px' })
const BG = ['#7c3aed', '#c2410c', '#0e7490', '#be185d', '#4d7c0f', '#b45309', '#1d4ed8', '#9f1239', '#0f766e']
const SKIN = ['#f1c9a5', '#e0ac84', '#f5d5b8', '#d79b72', '#eab994', '#f0c4a0', '#dba37c', '#f2cfb0', '#e6b48f']
const CLOTH = ['#1f2937', '#312e81', '#7f1d1d', '#14532d', '#44403c', '#0c4a6e', '#4a044e', '#713f12', '#1e293b']
const SIZE = computed(() => (props.compact ? { w: 76, h: 70 } : { w: 118, h: 100 }))
const actClass = (l) => ({ 콜: 'call', 체크: 'check', 레이즈: 'raise', 베팅: 'raise', 올인: 'allin' }[l] || '')

const resolved = computed(() => {
  const a = props.anchors
  if (!a) return []
  const { w, h } = SIZE.value
  const vis = props.seats.map((s, i) => a.seats[i].visible !== false)
  const items = props.seats.map((s, i) => ({ id: i, x: a.seats[i].x, y: a.seats[i].y, w, h })).filter((it) => vis[it.id])
  const out = resolveHudOverlaps(items, { w: a.w, h: a.h })
  const pos2 = Object.fromEntries(out.items.map((o) => [o.id, o]))
  return props.seats.map((s, i) => (!vis[i] ? { ...s, hidden: true, x: 0, y: 0 } : {
    ...s, hidden: false, x: pos2[i].x, y: pos2[i].y, bg: BG[i % BG.length], skin: SKIN[i % SKIN.length], cloth: CLOTH[i % CLOTH.length],
  }))
})
</script>

<style scoped>
.hs { position: absolute; inset: 0; pointer-events: none; }
.hs-pot { position: absolute; transform: translate(-50%, -50%); padding: 3px 14px; border-radius: 99px; background: rgba(8,12,10,.82); border: 1px solid rgba(240,200,98,.55); font-size: 12px; font-weight: 700; color: #cdbf95; }
.hs-pot b { color: #f0c862; font-size: 16px; margin-left: 4px; font-variant-numeric: tabular-nums; }
.hs-seat { position: absolute; transform: translate(-50%, -50%); display: flex; flex-direction: column; align-items: center; gap: 0; width: 118px; height: 100px; box-sizing: border-box; }
.hs-seat.compact { width: 76px; height: 70px; }
.av { position: relative; flex: none; width: 66px; height: 66px; border-radius: 50%; overflow: visible; border: 3px solid rgba(255,255,255,.55); background: #333; box-shadow: 0 4px 12px rgba(0,0,0,.55), inset 0 0 0 2px rgba(0,0,0,.35); z-index: 1; }
.av svg { border-radius: 50%; overflow: hidden; }
.compact .av { width: 46px; height: 46px; border-width: 2px; }
.hs-seat.me .av { border-color: #4ade80; }
.hs-seat.active .av { border-color: #fff1a8; box-shadow: 0 0 0 3px rgba(255,241,168,.5), 0 0 22px rgba(255,214,102,.85); }
.hs-seat.win .av { border-color: #86efac; box-shadow: 0 0 0 3px rgba(134,239,172,.5), 0 0 20px rgba(74,222,128,.7); }
.hs-seat.folded { opacity: .5; }
.dbtn { position: absolute; right: -6px; bottom: -4px; width: 22px; height: 22px; border-radius: 50%; background: #f4efe0; color: #b3122b; font-style: normal; font-size: 12px; font-weight: 900; display: grid; place-items: center; border: 2px solid #b3122b; }
.compact .dbtn { width: 17px; height: 17px; font-size: 10px; right: -4px; }
.cap { margin-top: -10px; padding: 12px 10px 3px; min-width: 96px; border-radius: 10px; background: linear-gradient(180deg, rgba(20,34,52,.94), rgba(8,14,24,.94)); border: 1px solid rgba(120,160,220,.35); text-align: center; line-height: 1.15; box-sizing: border-box; }
.compact .cap { min-width: 70px; padding: 9px 4px 2px; margin-top: -8px; }
.nm { display: block; font-size: 12px; font-weight: 700; color: #dbe7ff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 108px; } .compact .nm { font-size: 10px; max-width: 70px; }
.ch { display: block; font-size: 14px; color: #fff; font-variant-numeric: tabular-nums; white-space: nowrap; font-weight: 800; } .compact .ch { font-size: 11px; }
.act { position: absolute; left: 50%; top: -6px; transform: translate(-50%, -100%); font-size: 12px; font-weight: 800; padding: 2px 10px; border-radius: 10px; background: #1d2a24; border: 1px solid rgba(255,255,255,.3); white-space: nowrap; z-index: 2; }
.compact .act { font-size: 10px; padding: 1px 7px; top: -4px; }
.act.call, .act.check { background: #14405a; border-color: #60a5fa; color: #dbeafe; } .act.raise { background: #7c2d12; border-color: #fb923c; color: #ffedd5; }
.act.allin { background: #7f1d1d; border-color: #f87171; color: #fee2e2; } .act.fold { background: #292524; color: #a8a29e; } .act.think { background: #3a3220; border-color: #f0c862; color: #f0c862; }
.bd { position: absolute; left: 50%; bottom: -14px; transform: translateX(-50%); font-size: 12px; font-weight: 800; padding: 1px 10px; border-radius: 10px; background: #1d2a24; border: 1px solid rgba(255,255,255,.3); white-space: nowrap; font-variant-numeric: tabular-nums; z-index: 2; }
.compact .bd { font-size: 10px; padding: 0 6px; bottom: -11px; }
.bd.win { background: #14532d; border-color: #4ade80; color: #bbf7d0; } .bd.lose { background: #7f1d1d; border-color: #f87171; color: #fecaca; } .bd.hand { background: #2a2147; border-color: #a78bfa; color: #ede9fe; }
.hs-open { position: absolute; transform: translate(-50%, -50%); padding: 3px 10px; border-radius: 12px; border: 1px dashed rgba(255,255,255,.22); font-size: 10.5px; color: rgba(255,255,255,.35); }
</style>

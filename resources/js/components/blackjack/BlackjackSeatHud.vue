<template>
  <div class="sh" aria-hidden="false">
    <!-- 딜러 -->
    <div v-if="dealerCards.length" class="sh-dealer" :style="pos(dealerPos)" data-testid="bj6-dealer-label">
      <small>딜러</small><b>{{ dealerScore }}</b>
    </div>
    <!-- 좌석 -->
    <template v-for="s in resolved" :key="s.seat">
      <div v-if="s.controller !== 'empty' && s.controller !== 'hidden'" class="sh-seat" :class="{ me: s.seat === heroSeat, active: s.seat === current, compact }" :style="pos(s)" :data-testid="'bj6-seat-' + s.seat">
        <span class="av" :style="{ background: s.color }">{{ s.initial }}</span>
        <span class="tx">
          <span class="nm">{{ s.name }}<i v-if="s.controller === 'ai' && !compact" class="ai">AI</i></span>
          <span class="ch">{{ compact ? short(s.chips) : fmt(s.chips) }}<em v-if="s.bet > 0 && !compact" class="bt">· {{ fmt(s.bet) }}</em></span>
        </span>
        <span v-if="s.badge" class="bd" :class="s.badgeClass">{{ s.badge }}</span>
      </div>
      <div v-else-if="!compact && s.controller === 'empty'" class="sh-open" :style="pos(s)" :data-testid="'bj6-open-' + s.seat">빈 자리</div>
    </template>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { resolveHudOverlaps } from '../../game3d/seats/hudLayout.js'
import { handScore } from '../../games/blackjack/engine.js'

const props = defineProps({
  seats: { type: Array, required: true }, dealerCards: { type: Array, default: () => [] }, dealerScore: { type: Number, default: 0 },
  anchors: { type: Object, default: null }, current: { type: Number, default: null }, heroSeat: { type: Number, default: 3 }, compact: Boolean,
})
const fmt = (n) => Number(n || 0).toLocaleString('en-US')
const short = (n) => (n >= 10000 ? (n / 1000).toFixed(n % 1000 === 0 ? 0 : 1) + 'K' : fmt(n))
const pos = (p) => ({ left: (p.x ?? 0) + 'px', top: (p.y ?? 0) + 'px' })
const COLORS = ['#c0392b', '#2980b9', '#27ae60', '#8e44ad', '#d35400', '#16a085']
const SIZE = computed(() => (props.compact ? { w: 76, h: 40 } : { w: 132, h: 48 }))

function badgeOf(s) {
  const cards = s.cards.filter((c) => !c.hidden).map((c) => c.card)
  if (!cards.length) return { badge: '', badgeClass: '' }
  const sc = handScore(cards)
  if (s.result) {
    const t = { blackjack: 'BJ!', win: 'WIN', push: 'PUSH', lose: 'LOSE', bust: 'BUST' }[s.result]
    return { badge: `${t} ${s.delta > 0 ? '+' : s.delta < 0 ? '−' : ''}${s.delta ? fmt(Math.abs(s.delta)) : ''}`.trim(), badgeClass: s.delta > 0 ? 'win' : s.delta < 0 ? 'lose' : 'push' }
  }
  if (sc > 21) return { badge: `${sc} BUST`, badgeClass: 'lose' }
  if (cards.length === 2 && sc === 21) return { badge: 'BJ', badgeClass: 'win' }
  return { badge: String(sc), badgeClass: '' }
}

const resolved = computed(() => {
  const a = props.anchors
  if (!a) return []
  const { w, h } = SIZE.value
  const vis = props.seats.map((s, i) => a.seats[i].visible !== false)
  const items = props.seats.map((s, i) => ({ id: i, x: a.seats[i].x, y: a.seats[i].y, w, h })).filter((it) => vis[it.id])
  const out = resolveHudOverlaps(items, { w: a.w, h: a.h })
  const pos2 = Object.fromEntries(out.items.map((o) => [o.id, o]))
  return props.seats.map((s, i) => (!vis[i] ? { ...s, seat: i, controller: 'hidden', x: 0, y: 0 } : {
    ...s, seat: i, x: pos2[i].x, y: pos2[i].y,
    initial: s.name ? s.name.slice(0, 1) : '', color: COLORS[i % COLORS.length], ...badgeOf(s),
  }))
})
const dealerPos = computed(() => (props.anchors ? props.anchors.dealer : { x: 0, y: 0 }))
</script>

<style scoped>
.sh { position: absolute; inset: 0; pointer-events: none; }
.sh-dealer { position: absolute; transform: translate(-50%, -50%); padding: 4px 12px; border-radius: 12px; background: rgba(8,12,10,.82); border: 1px solid rgba(240,200,98,.5); text-align: center; line-height: 1.05; }
.sh-dealer small { display: block; font-size: 10px; color: #b9b096; letter-spacing: .06em; } .sh-dealer b { font-size: 20px; font-variant-numeric: tabular-nums; }
.sh-seat { position: absolute; transform: translate(-50%, -50%); display: flex; align-items: center; gap: 6px; width: 132px; height: 40px; padding: 3px 6px 3px 4px; border-radius: 20px; background: rgba(8,12,10,.82); border: 1px solid rgba(255,255,255,.18); box-sizing: border-box; overflow: visible; }
.sh-seat.compact { width: 76px; height: 32px; padding: 2px 4px 2px 3px; gap: 4px; margin-top: 4px; }
.sh-seat.me { border-color: rgba(74,222,128,.7); } .sh-seat.active { border-color: #fff1a8; box-shadow: 0 0 0 2px rgba(255,241,168,.45), 0 0 14px rgba(255,241,168,.5); }
.av { flex: none; width: 30px; height: 30px; border-radius: 50%; display: grid; place-items: center; font-weight: 800; font-size: 14px; color: #fff; border: 2px solid rgba(255,255,255,.35); }
.compact .av { width: 24px; height: 24px; font-size: 12px; }
.tx { display: flex; flex-direction: column; min-width: 0; line-height: 1.1; }
.nm { font-size: 12px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .compact .nm { font-size: 10.5px; }
.ai { font-style: normal; margin-left: 4px; font-size: 9px; padding: 0 4px; border-radius: 6px; background: rgba(255,255,255,.14); color: #cfd6d2; }
.ch { font-size: 11px; color: #f0c862; font-variant-numeric: tabular-nums; white-space: nowrap; } .compact .ch { font-size: 9.5px; }
.bt { font-style: normal; color: #cfe8d8; margin-left: 2px; }
.bd { position: absolute; right: -6px; top: -12px; font-size: 11px; font-weight: 800; padding: 1px 7px; border-radius: 9px; background: #1d2a24; border: 1px solid rgba(255,255,255,.3); white-space: nowrap; font-variant-numeric: tabular-nums; }
.compact .bd { font-size: 9px; top: -12px; right: -4px; padding: 0 5px; }
.bd.win { background: #14532d; border-color: #4ade80; color: #bbf7d0; } .bd.lose { background: #7f1d1d; border-color: #f87171; color: #fecaca; } .bd.push { background: #374151; }
.sh-open { position: absolute; transform: translate(-50%, -50%); padding: 3px 10px; border-radius: 12px; border: 1px dashed rgba(255,255,255,.25); font-size: 10.5px; color: rgba(255,255,255,.4); }
</style>

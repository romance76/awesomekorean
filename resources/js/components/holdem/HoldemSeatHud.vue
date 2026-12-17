<template>
  <div class="hs" aria-hidden="false">
    <div v-if="pot > 0 && anchors" class="hs-pot" :style="pos(anchors.pot)" data-testid="hd9-pot"><span class="pk">POT</span><b>{{ fmt(pot) }}</b></div>
    <template v-for="s in resolved" :key="s.seat">
      <div v-if="s.kind !== 'empty' && !s.hidden" class="hs-seat" :class="{ me: s.seat === 0, active: s.seat === current, folded: s.folded, compact, win: s.delta > 0 && phase === 'showdown' }" :style="pos(s)" :data-testid="'hd9-seat-' + s.seat">
        <span v-if="s.label && !s.folded" class="act" :class="actClass(s.label)">{{ s.label }}</span>
        <span v-else-if="s.folded" class="act fold">폴드</span>
        <span v-else-if="thinking === s.seat" class="act think">생각 중</span>
        <span class="av" :style="{ '--c': s.persona.color }" aria-hidden="true">
          <span class="em">{{ s.persona.emoji }}</span>
          <i v-if="s.seat === button" class="dbtn">D</i>
        </span>
        <span class="cap">
          <span class="nm-row">
            <span v-if="s.pos" class="pos" :class="posClass(s.pos)">{{ s.pos }}</span>
            <span class="nm">{{ s.name }}</span>
          </span>
          <span class="ch" :class="{ allin: s.allIn }">{{ s.allIn && !compact ? 'ALL-IN' : (compact ? short(s.chips) : fmt(s.chips)) }}</span>
        </span>
        <span v-if="phase === 'showdown' && s.delta !== null && s.delta !== 0" class="bd" :class="s.delta > 0 ? 'win' : 'lose'">{{ s.delta > 0 ? '+' : '−' }}{{ fmt(Math.abs(s.delta)) }}</span>
        <span v-else-if="s.reveal && !compact" class="bd hand">{{ s.reveal }}</span>
        <transition name="bub"><span v-if="s.bubble" class="bubble" :class="{ up: s.up }">{{ s.bubble }}</span></transition>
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
  personas: { type: Array, default: () => [] }, labels: { type: Array, default: () => [] }, bubbles: { type: Object, default: () => ({}) },
})
const fmt = (n) => Number(n || 0).toLocaleString('en-US')
const short = (n) => (n >= 10000 ? (n / 1000).toFixed(n % 1000 === 0 ? 0 : 1) + 'K' : fmt(n))
const pos = (p) => ({ left: (p.x ?? 0) + 'px', top: (p.y ?? 0) + 'px' })
const FALLBACK = { emoji: '🙂', color: '#888', style: '' }
const SIZE = computed(() => (props.compact ? { w: 80, h: 66 } : { w: 126, h: 104 }))
const actClass = (l) => ({ 콜: 'call', 체크: 'check', 레이즈: 'raise', 베팅: 'raise', 올인: 'allin' }[l] || '')
const posClass = (p) => (p === 'BTN' ? 'btn' : p === 'SB' ? 'sb' : p === 'BB' ? 'bb' : '')

const resolved = computed(() => {
  const a = props.anchors
  if (!a) return []
  const { w, h } = SIZE.value
  const vis = props.seats.map((s, i) => a.seats[i].visible !== false)
  const items = props.seats.map((s, i) => ({ id: i, x: a.seats[i].x, y: a.seats[i].y, w, h })).filter((it) => vis[it.id])
  const out = resolveHudOverlaps(items, { w: a.w, h: a.h })
  const pos2 = Object.fromEntries(out.items.map((o) => [o.id, o]))
  return props.seats.map((s, i) => (!vis[i] ? { ...s, hidden: true, x: 0, y: 0 } : {
    ...s, hidden: false, x: pos2[i].x, y: pos2[i].y, persona: props.personas[i] || FALLBACK, pos: props.labels[i] || '',
    bubble: props.bubbles[i] ? props.bubbles[i].text : '', up: a.seats[i].y > a.h * 0.55,
  }))
})
</script>

<style scoped>
.hs { position: absolute; inset: 0; pointer-events: none; font-family: 'Noto Sans KR', 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif; }
.hs-pot { position: absolute; transform: translate(-50%, -50%); display: inline-flex; align-items: center; gap: 6px; padding: 3px 14px; border-radius: 99px; background: rgba(0,0,0,.62); border: 1px solid rgba(255,255,255,.12); backdrop-filter: blur(3px); }
.pk { font-size: 11px; font-weight: 800; color: rgba(255,255,255,.5); }
.hs-pot b { color: #fbbf24; font-size: 17px; font-weight: 900; font-family: ui-monospace, Menlo, Consolas, monospace; text-shadow: 0 0 10px rgba(255,215,0,.4); font-variant-numeric: tabular-nums; }
.hs-seat { position: absolute; transform: translate(-50%, -50%); display: flex; flex-direction: column; align-items: center; gap: 0; width: 126px; height: 104px; box-sizing: border-box; }
.hs-seat.compact { width: 80px; height: 74px; }
.av { position: relative; flex: none; width: 58px; height: 58px; border-radius: 50%; display: grid; place-items: center; background: linear-gradient(135deg, var(--c), color-mix(in srgb, var(--c) 53%, transparent)); border: 2px solid color-mix(in srgb, var(--c) 55%, transparent); box-shadow: 0 2px 8px rgba(0,0,0,.45); z-index: 1; transition: box-shadow .25s, border-color .25s; }
.em { font-size: 28px; line-height: 1; }
.compact .av { width: 40px; height: 40px; } .compact .em { font-size: 20px; }
.hs-seat.me .av { width: 64px; height: 64px; border-color: #60a5fa; } .hs-seat.me .em { font-size: 31px; }
.compact.me .av { width: 44px; height: 44px; } .compact.me .em { font-size: 22px; }
.hs-seat.active .av { border: 3px solid #ffd700; box-shadow: 0 0 16px color-mix(in srgb, var(--c) 53%, transparent), 0 0 24px rgba(255,215,0,.45); }
.hs-seat.win .av { border: 3px solid #ffa000; box-shadow: 0 0 22px rgba(255,160,0,.65); }
.hs-seat.folded { opacity: .5; }
.dbtn { position: absolute; right: -14px; top: 50%; transform: translateY(-50%); width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; font-style: normal; font-size: 11px; font-weight: 900; color: #1f2937; background: linear-gradient(135deg, #fff, #e8e0d0); border: 2px solid #fbbf24; box-shadow: 0 2px 6px rgba(0,0,0,.5), 0 0 8px rgba(255,200,0,.3); }
.compact .dbtn { width: 18px; height: 18px; font-size: 9px; right: -10px; border-width: 1.5px; }
.cap { margin-top: -8px; padding: 3px 9px 3px; min-width: 88px; border-radius: 8px; background: rgba(0,0,0,.72); border: 1px solid rgba(255,255,255,.1); backdrop-filter: blur(3px); text-align: center; line-height: 1.15; box-sizing: border-box; }
.hs-seat.me .cap { min-width: 104px; border: 2px solid rgba(234,179,8,.55); box-shadow: 0 4px 14px rgba(234,179,8,.22); padding: 4px 10px; }
.compact .cap { min-width: 62px; padding: 2px 4px; margin-top: -6px; }
.nm-row { display: flex; align-items: center; justify-content: center; gap: 4px; white-space: nowrap; }
.pos { display: inline-block; padding: 1px 4px; border-radius: 4px; font-size: 9px; font-weight: 800; color: #fff; border: 1px solid rgba(255,255,255,.3); line-height: 1.15; background: #4b5563; }
.pos.btn { background: #f59e0b; } .pos.sb { background: #3b82f6; } .pos.bb { background: #dc2626; }
.compact .pos { font-size: 8px; padding: 0 3px; }
.nm { font-size: 12px; font-weight: 700; color: #fff; overflow: hidden; text-overflow: ellipsis; max-width: 80px; } .hs-seat.me .nm { color: #fde047; font-size: 14px; font-weight: 900; } .compact .nm { font-size: 10px; max-width: 48px; }
.ch { display: block; font-size: 13px; color: #fbbf24; font-weight: 800; font-family: ui-monospace, Menlo, Consolas, monospace; font-variant-numeric: tabular-nums; white-space: nowrap; } .hs-seat.me .ch { font-size: 15px; } .compact .ch { font-size: 10.5px; } .ch.allin { color: #f87171; font-size: 11px; letter-spacing: .06em; }
.act { position: absolute; left: 50%; top: -4px; transform: translate(-50%, -100%); font-size: 11.5px; font-weight: 800; padding: 2px 9px; border-radius: 8px; background: #1d2a24; border: 1px solid rgba(255,255,255,.3); white-space: nowrap; z-index: 2; }
.compact .act { font-size: 10px; padding: 1px 6px; top: -2px; }
.act.call, .act.check { background: #14405a; border-color: #60a5fa; color: #dbeafe; } .act.raise { background: #7c2d12; border-color: #fb923c; color: #ffedd5; }
.act.allin { background: #7f1d1d; border-color: #f87171; color: #fee2e2; } .act.fold { background: #292524; color: #a8a29e; } .act.think { background: #3a3220; border-color: #f0c862; color: #f0c862; }
.bd { position: absolute; left: 50%; bottom: -15px; transform: translateX(-50%); font-size: 12px; font-weight: 800; padding: 1px 10px; border-radius: 10px; background: #1d2a24; border: 1px solid rgba(255,255,255,.3); white-space: nowrap; font-variant-numeric: tabular-nums; z-index: 2; }
.compact .bd { font-size: 10px; padding: 0 6px; bottom: -12px; }
.bd.win { background: #14532d; border-color: #4ade80; color: #bbf7d0; } .bd.lose { background: #7f1d1d; border-color: #f87171; color: #fecaca; } .bd.hand { background: #2a2147; border-color: #a78bfa; color: #ede9fe; }
.bubble { position: absolute; left: 50%; top: calc(100% + 2px); transform: translateX(-50%); max-width: 150px; width: max-content; padding: 3px 8px; border-radius: 9px; background: rgba(255,255,255,.96); color: #1f2937; font-size: 11px; font-weight: 600; line-height: 1.25; text-align: center; box-shadow: 0 4px 12px rgba(0,0,0,.4); z-index: 6; }
.bubble::before { content: ''; position: absolute; left: 50%; top: -4px; width: 8px; height: 8px; background: inherit; transform: translateX(-50%) rotate(45deg); }
.bubble.up { top: auto; bottom: calc(100% + 6px); } .bubble.up::before { top: auto; bottom: -4px; }
.compact .bubble { font-size: 10px; max-width: 110px; padding: 2px 6px; }
.bub-enter-active, .bub-leave-active { transition: opacity .2s, transform .2s; } .bub-enter-from, .bub-leave-to { opacity: 0; transform: translateX(-50%) translateY(4px); }
.hs-open { position: absolute; transform: translate(-50%, -50%); padding: 3px 10px; border-radius: 12px; border: 1px dashed rgba(255,255,255,.22); font-size: 10.5px; color: rgba(255,255,255,.35); }
@media (prefers-reduced-motion: reduce) { .bub-enter-active, .bub-leave-active, .av { transition: none; } }
</style>

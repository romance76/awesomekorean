<template>
  <!-- WebGL 을 쓸 수 없을 때의 2D 폴백. 3D 와 같은 컨트롤러(view)를 사용 → 규칙·칩 동일 -->
  <div class="t2d" data-testid="hd-2d">
    <div class="seat"><div class="who">🤖 AI <b>{{ fmt(view.aiChips) }}</b><span v-if="view.aiNote" class="note">{{ view.aiNote }}</span></div>
      <div class="cards"><Card v-for="(c, i) in view.aiHole" :key="'a' + i" :c="c" /><span v-if="!view.aiHole.length" class="ph">대기 중</span></div></div>
    <div class="mid"><div class="pot">POT <b data-testid="hd-pot">{{ fmt(view.pot) }}</b></div>
      <div class="cards"><Card v-for="(c, i) in 5" :key="'c' + i" :c="view.community[i] ? { card: view.community[i], hidden: false } : null" /></div></div>
    <div class="seat"><div class="who">나 <b>{{ fmt(view.myChips) }}</b></div>
      <div class="cards"><Card v-for="(c, i) in view.myHole" :key="'m' + i" :c="c" /></div></div>
  </div>
</template>
<script setup>
import { defineComponent, h } from 'vue'
defineProps({ view: Object })
const fmt = (n) => Number(n || 0).toLocaleString('en-US')
const Card = defineComponent({
  props: { c: Object },
  setup(p) {
    return () => {
      if (!p.c) return h('div', { class: 'pc empty' }, '?')
      if (p.c.hidden) return h('div', { class: 'pc back' })
      const red = p.c.card.suit === '♥' || p.c.card.suit === '♦'
      return h('div', { class: ['pc', red ? 'red' : 'black'] }, [h('b', p.c.card.rank), h('i', p.c.card.suit)])
    }
  },
})
</script>
<style scoped>
.t2d { height: 100%; display: flex; flex-direction: column; justify-content: space-around; padding: 12px; background: radial-gradient(ellipse at 50% 40%, #0f7b5a, #063a2a 75%); }
.seat, .mid { display: flex; flex-direction: column; align-items: center; gap: 6px; }
.who { color: #f2e7c4; font-weight: 700; font-size: 14px; } .who b { color: #f0c862; margin-left: 6px; }
.note { margin-left: 8px; font-size: 12px; background: rgba(0,0,0,.4); padding: 2px 8px; border-radius: 99px; }
.pot { color: #f2e7c4; font-size: 13px; } .pot b { color: #f0c862; font-size: 16px; }
.cards { display: flex; gap: 6px; justify-content: center; min-height: 76px; align-items: center; }
.ph { color: rgba(255,255,255,.3); font-size: 12px; }
:deep(.pc) { width: 52px; height: 74px; border-radius: 8px; background: #fffdf5; display: flex; flex-direction: column; align-items: center; justify-content: center; box-shadow: 0 3px 8px rgba(0,0,0,.45); font-family: Georgia, serif; }
:deep(.pc b) { font-size: 17px; } :deep(.pc i) { font-style: normal; font-size: 20px; line-height: 1; }
:deep(.pc.red) { color: #bd1230; } :deep(.pc.black) { color: #15171d; }
:deep(.pc.back) { background: repeating-linear-gradient(45deg, #0b5a46 0 6px, #0f7a5e 6px 12px); border: 3px solid #f6f0df; }
:deep(.pc.empty) { background: rgba(0,0,0,.2); border: 1px dashed rgba(255,255,255,.2); color: rgba(255,255,255,.2); box-shadow: none; }
</style>

<template>
  <!-- WebGL 폴백: 9좌석 2D 테이블. 3D 와 같은 컨트롤러(view)를 사용 → 규칙/칩 동일 -->
  <div class="t2" data-testid="hd9-2d">
    <div class="board">
      <div class="pot">POT <b>{{ fmt(view.pot) }}</b></div>
      <div class="cards"><div v-for="i in 5" :key="i" class="pc" :class="view.community[i - 1] ? cls(view.community[i - 1]) : 'ph'"><template v-if="view.community[i - 1]"><b>{{ view.community[i - 1].rank }}</b><i>{{ view.community[i - 1].suit }}</i></template></div></div>
    </div>
    <div class="seats">
      <div v-for="s in view.seats" :key="s.seat" class="seat" :class="{ empty: s.kind === 'empty', me: s.seat === 0, active: s.seat === view.current, folded: s.folded }">
        <template v-if="s.kind !== 'empty'">
          <div class="nm">{{ s.name }}<i v-if="s.seat === view.button">D</i> <span class="ch">{{ fmt(s.chips) }}</span></div>
          <div class="cards"><div v-for="(c, i) in s.hole" :key="i" class="pc sm" :class="c && !c.hidden ? cls(c.card) : 'back'"><template v-if="c && !c.hidden"><b>{{ c.card.rank }}</b><i>{{ c.card.suit }}</i></template></div></div>
          <div class="st">{{ s.folded ? '폴드' : s.label }}<span v-if="s.bet"> · {{ fmt(s.bet) }}</span><em v-if="s.reveal"> {{ s.reveal }}</em></div>
        </template>
        <div v-else class="op">빈 자리</div>
      </div>
    </div>
  </div>
</template>
<script setup>
defineProps({ view: { type: Object, required: true } })
const fmt = (n) => Number(n || 0).toLocaleString('en-US')
const cls = (c) => (c.suit === '♥' || c.suit === '♦' ? 'red' : 'black')
</script>
<style scoped>
.t2 { height: 100%; overflow: auto; padding: 10px; background: radial-gradient(ellipse at 50% 30%, #0f7b5a, #063a2a 75%); display: flex; flex-direction: column; gap: 10px; }
.board { display: flex; flex-direction: column; align-items: center; gap: 6px; } .pot { font-weight: 700; color: #f2e7c4; font-size: 13px; } .pot b { color: #f0c862; font-size: 16px; margin-left: 4px; }
.seats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.seat { background: rgba(0,0,0,.28); border: 1px solid rgba(255,255,255,.15); border-radius: 12px; padding: 6px; min-height: 92px; display: flex; flex-direction: column; align-items: center; gap: 4px; }
.seat.me { border-color: rgba(74,222,128,.7); } .seat.active { border-color: #fff1a8; box-shadow: 0 0 10px rgba(255,241,168,.5); } .seat.empty { opacity: .45; justify-content: center; } .seat.folded { opacity: .55; }
.nm { font-size: 11.5px; font-weight: 700; } .nm i { font-style: normal; margin-left: 4px; background: #f4efe0; color: #b3122b; padding: 0 5px; border-radius: 8px; font-size: 10px; } .ch { color: #f0c862; }
.st { font-size: 11px; color: #cfe8d8; } .st em { font-style: normal; color: #ddd6fe; } .op { font-size: 11px; color: rgba(255,255,255,.4); }
.cards { display: flex; gap: 3px; justify-content: center; min-height: 20px; }
.pc { width: 42px; height: 58px; border-radius: 6px; background: #fffdf5; display: flex; flex-direction: column; align-items: center; justify-content: center; font-family: Georgia, serif; box-shadow: 0 2px 6px rgba(0,0,0,.4); }
.pc.sm { width: 30px; height: 42px; } .pc b { font-size: 14px; } .pc i { font-style: normal; font-size: 15px; line-height: 1; } .pc.sm b { font-size: 11px; } .pc.sm i { font-size: 12px; }
.pc.red { color: #bd1230; } .pc.black { color: #15171d; } .pc.ph { background: rgba(255,255,255,.08); box-shadow: none; border: 1px dashed rgba(255,255,255,.3); }
.pc.back { background: repeating-linear-gradient(45deg, #0b5a46 0 5px, #0f7a5e 5px 10px); border: 2px solid #f6f0df; }
</style>

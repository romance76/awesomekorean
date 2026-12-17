<template>
  <!-- WebGL 폴백: 6좌석 2D 테이블. 3D 와 같은 컨트롤러(view)를 사용 → 규칙/칩 동일 -->
  <div class="t2" data-testid="bj6-2d">
    <div class="dealer"><div class="who">딜러 <span class="pill" v-if="dealerCards.length">{{ dealerScore }}</span></div>
      <div class="cards"><div v-for="(c, i) in dealerCards" :key="'d' + i" class="pc" :class="cls(c)"><template v-if="!c.hidden"><b>{{ c.card.rank }}</b><i>{{ c.card.suit }}</i></template></div></div></div>
    <div class="seats">
      <div v-for="s in seats" :key="s.index" class="seat" :class="{ empty: s.controller === 'empty', me: s.index === heroSeat, active: s.index === current }">
        <template v-if="s.controller !== 'empty'">
          <div class="nm">{{ s.name }}<i v-if="s.controller === 'ai'">AI</i> <span class="ch">{{ fmt(s.chips) }}</span><span v-if="s.bet" class="bt"> · {{ fmt(s.bet) }}</span></div>
          <div class="cards"><div v-for="(c, i) in s.cards" :key="i" class="pc sm" :class="cls(c)"><b>{{ c.card.rank }}</b><i>{{ c.card.suit }}</i></div></div>
          <div class="sc" v-if="s.cards.length">{{ score(s) }}<em v-if="s.result"> · {{ label(s.result) }}</em></div>
        </template>
        <div v-else class="op">빈 자리</div>
      </div>
    </div>
  </div>
</template>
<script setup>
import { handScore } from '../../games/blackjack/engine.js'
defineProps({ seats: Array, dealerCards: Array, dealerScore: Number, current: Number, heroSeat: Number })
const fmt = (n) => Number(n || 0).toLocaleString('en-US')
const red = (s) => s === '♥' || s === '♦'
const cls = (c) => (c.hidden ? 'back' : red(c.card.suit) ? 'red' : 'black')
const score = (s) => handScore(s.cards.filter((c) => !c.hidden).map((c) => c.card))
const label = (r) => ({ blackjack: 'BJ', win: 'WIN', push: 'PUSH', lose: 'LOSE', bust: 'BUST' }[r])
</script>
<style scoped>
.t2 { height: 100%; overflow: auto; padding: 10px; background: radial-gradient(ellipse at 50% 30%, #0f7b5a, #063a2a 75%); display: flex; flex-direction: column; gap: 10px; }
.dealer { display: flex; flex-direction: column; align-items: center; gap: 6px; } .who { font-weight: 700; color: #f2e7c4; font-size: 14px; }
.pill { margin-left: 6px; background: rgba(0,0,0,.4); padding: 1px 8px; border-radius: 99px; }
.seats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.seat { background: rgba(0,0,0,.28); border: 1px solid rgba(255,255,255,.15); border-radius: 12px; padding: 6px; min-height: 96px; display: flex; flex-direction: column; align-items: center; gap: 4px; }
.seat.me { border-color: rgba(74,222,128,.7); } .seat.active { border-color: #fff1a8; box-shadow: 0 0 10px rgba(255,241,168,.5); } .seat.empty { opacity: .5; justify-content: center; }
.nm { font-size: 11.5px; font-weight: 700; } .nm i { font-style: normal; font-size: 9px; margin-left: 4px; background: rgba(255,255,255,.15); padding: 0 4px; border-radius: 6px; }
.ch { color: #f0c862; } .bt { color: #cfe8d8; } .sc { font-size: 12px; font-weight: 800; } .sc em { font-style: normal; color: #f0c862; } .op { font-size: 11px; color: rgba(255,255,255,.4); }
.cards { display: flex; gap: 3px; flex-wrap: wrap; justify-content: center; min-height: 20px; }
.pc { width: 42px; height: 58px; border-radius: 6px; background: #fffdf5; display: flex; flex-direction: column; align-items: center; justify-content: center; font-family: Georgia, serif; box-shadow: 0 2px 6px rgba(0,0,0,.4); }
.pc.sm { width: 30px; height: 42px; } .pc b { font-size: 14px; } .pc i { font-style: normal; font-size: 15px; line-height: 1; } .pc.sm b { font-size: 11px; } .pc.sm i { font-size: 12px; }
.pc.red { color: #bd1230; } .pc.black { color: #15171d; } .pc.back { background: repeating-linear-gradient(45deg, #0b5a46 0 5px, #0f7a5e 5px 10px); border: 2px solid #f6f0df; }
</style>

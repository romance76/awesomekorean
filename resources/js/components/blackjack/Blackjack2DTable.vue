<template>
  <!-- WebGL 을 쓸 수 없을 때의 2D 폴백. 3D 와 동일한 컨트롤러(view)를 그대로 사용 → 규칙·칩 동일 -->
  <div class="t2d" data-testid="bj-2d">
    <div class="row">
      <div class="who">딜러 <span v-if="view.dealer.length" class="pill" data-testid="bj-dealer-score">{{ dealerScore }}</span></div>
      <div class="cards">
        <div v-for="(c, i) in view.dealer" :key="'d' + i" class="pc" :class="cls(c)">
          <template v-if="c.hidden">&nbsp;</template>
          <template v-else><b>{{ c.card.rank }}</b><i>{{ c.card.suit }}</i></template>
        </div>
      </div>
    </div>
    <div class="row">
      <div class="who">나 <span v-if="view.player.length" class="pill" :class="{ bust: playerScore > 21 }" data-testid="bj-player-score">{{ playerScore }}{{ playerScore > 21 ? ' BUST' : '' }}</span></div>
      <div class="cards">
        <div v-for="(c, i) in view.player" :key="'p' + i" class="pc" :class="cls(c)"><b>{{ c.card.rank }}</b><i>{{ c.card.suit }}</i></div>
      </div>
    </div>
  </div>
</template>

<script setup>
defineProps({ view: Object, playerScore: Number, dealerScore: Number })
const red = (s) => s === '♥' || s === '♦'
const cls = (c) => (c.hidden ? 'back' : red(c.card.suit) ? 'red' : 'black')
</script>

<style scoped>
.t2d { height: 100%; display: flex; flex-direction: column; justify-content: space-around; padding: 16px; background: radial-gradient(ellipse at 50% 40%, #0f7b5a, #063a2a 75%); }
.row { display: flex; flex-direction: column; gap: 8px; align-items: center; }
.who { color: #f2e7c4; font-weight: 700; font-size: 14px; }
.pill { margin-left: 6px; background: rgba(0,0,0,.4); padding: 2px 9px; border-radius: 999px; font-variant-numeric: tabular-nums; }
.pill.bust { background: #a3202f; }
.cards { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; min-height: 92px; }
.pc { width: 62px; height: 88px; border-radius: 9px; background: #fffdf5; display: flex; flex-direction: column; align-items: center; justify-content: center; box-shadow: 0 4px 10px rgba(0,0,0,.45); font-family: Georgia, serif; }
.pc b { font-size: 20px; } .pc i { font-style: normal; font-size: 24px; line-height: 1; }
.pc.red { color: #bd1230; } .pc.black { color: #15171d; }
.pc.back { background: repeating-linear-gradient(45deg, #0b5a46 0 6px, #0f7a5e 6px 12px); border: 3px solid #f6f0df; }
</style>

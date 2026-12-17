<template>
  <div class="cp" data-testid="hd9-coach">
    <section class="coach">
      <template v-if="coach">
        <div class="row top">
          <div class="who"><span class="pos">{{ coach.posName }}</span><span class="full">{{ coach.posFullName }}</span></div>
          <span class="bb" :class="{ low: coach.m <= 10 }">{{ coach.m }}BB</span>
        </div>
        <div class="eq">
          <div class="row"><span class="k">승률</span><b :class="eqClass" data-testid="hd9-equity">{{ coach.equity }}%</b></div>
          <div class="track"><div class="fill" :class="eqClass" :style="{ width: coach.equity + '%' }"></div></div>
        </div>
        <div v-if="coach.toCall > 0" class="odds">팟오즈 {{ coach.potOddsPct }}% <span>({{ fmt(coach.toCall) }}/{{ fmt(coach.pot + coach.toCall) }})</span></div>
        <div class="rec" :style="{ background: coach.rec.color + '18', borderColor: coach.rec.color + '55' }">
          <b :style="{ color: coach.rec.color }" data-testid="hd9-rec">→ {{ coach.rec.action }}</b>
          <p>{{ coach.rec.reason }}</p>
        </div>
        <div v-if="coach.madeHand || coach.handDesc" class="made">{{ coach.madeHand ? '메이드: ' + coach.madeHand : coach.handDesc }}</div>
        <p v-if="coach.posTip" class="tip">{{ coach.posTip }}</p>
      </template>
      <div v-else class="idle">코칭 대기 중… 카드를 받으면 승률·추천이 표시됩니다.</div>
    </section>
    <section class="folds">
      <h4>🃏 폴드 카드</h4>
      <div v-if="!foldReveals.length" class="none">아직 없음</div>
      <div v-for="(f, i) in foldReveals.slice(-6)" :key="i" class="fr">
        <span class="e">{{ f.emoji }}</span>
        <div><b>{{ f.name }}</b> <small v-if="f.posLabel">({{ f.posLabel }})</small><p>{{ f.reason }}</p></div>
      </div>
    </section>
  </div>
</template>

<script setup>
import { computed } from 'vue'
const props = defineProps({ coach: { type: Object, default: null }, foldReveals: { type: Array, default: () => [] } })
const fmt = (n) => Number(n || 0).toLocaleString('en-US')
const eqClass = computed(() => { const e = props.coach ? props.coach.equity : 0; return e >= 60 ? 'good' : e >= 40 ? 'mid' : 'bad' })
</script>

<style scoped>
.cp { display: flex; flex-direction: column; min-height: 0; height: 100%; font-family: 'Noto Sans KR', 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif; color: #d6dcea; }
.coach { padding: 10px; border-bottom: 1px solid rgba(255,255,255,.07); min-height: 232px; }
.row { display: flex; align-items: center; justify-content: space-between; gap: 6px; } .top { margin-bottom: 6px; }
.who { display: flex; align-items: center; gap: 6px; min-width: 0; } .pos { padding: 1px 7px; border-radius: 5px; background: rgba(59,130,246,.2); border: 1px solid rgba(59,130,246,.35); color: #60a5fa; font-size: 12px; font-weight: 800; } .full { font-size: 12px; color: #aab4c8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.bb { font-family: ui-monospace, Menlo, monospace; font-size: 12px; color: #d6dcea; } .bb.low { color: #f87171; }
.eq { margin-bottom: 6px; } .k { font-size: 12px; color: #aab4c8; } .eq b { font-size: 18px; font-weight: 900; } .good { color: #34d399; } .mid { color: #fbbf24; } .bad { color: #f87171; }
.track { height: 6px; border-radius: 99px; background: rgba(255,255,255,.1); overflow: hidden; margin-top: 2px; } .fill { height: 100%; border-radius: 99px; transition: width .4s; } .fill.good { background: #10b981; } .fill.mid { background: #f59e0b; } .fill.bad { background: #ef4444; }
.odds { background: rgba(0,0,0,.3); border-radius: 6px; padding: 4px 8px; margin-bottom: 8px; font-size: 12px; color: #e5e9f4; } .odds span { color: #9aa6bd; }
.rec { border: 1px solid; border-radius: 8px; padding: 6px 9px; } .rec b { font-size: 14px; font-weight: 900; } .rec p { margin: 2px 0 0; font-size: 12px; line-height: 1.35; color: #cfd6e6; }
.made { margin-top: 6px; font-size: 12px; color: #e5e9f4; } .tip { margin: 6px 0 0; font-size: 11px; line-height: 1.4; color: #8b97ad; }
.idle { padding-top: 28px; text-align: center; font-size: 12px; color: #8b97ad; line-height: 1.5; }
.folds { flex: 1; min-height: 0; overflow-y: auto; padding: 10px; } .folds h4 { margin: 0 0 6px; font-size: 13px; font-weight: 800; color: #f59e0b; } .none { font-size: 12px; color: #8b97ad; }
.fr { display: flex; gap: 7px; margin-bottom: 8px; } .e { font-size: 15px; } .fr b { font-size: 12px; color: #fff; } .fr small { color: #8b97ad; font-size: 11px; } .fr p { margin: 1px 0 0; font-size: 11.5px; line-height: 1.35; color: #d97706; }
</style>

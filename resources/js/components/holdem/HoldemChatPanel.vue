<template>
  <div class="ch" data-testid="hd9-chat">
    <section class="info" data-testid="hd9-info">
      <div class="ttl">🎯 PRACTICE TABLE</div>
      <div class="r"><span>BLINDS</span><b>{{ fmt(blinds.small) }}/{{ fmt(blinds.big) }}</b></div>
      <div class="r"><span>HAND</span><b>#{{ handNum }}</b></div>
      <div class="r"><span>PLAYERS</span><b>{{ players }}명</b></div>
      <div class="r"><span>MY STACK</span><b :class="{ low: myStack < blinds.big * 10 }">{{ fmt(myStack) }}</b></div>
      <div class="r"><span>손익</span><b :class="profit > 0 ? 'up' : profit < 0 ? 'dn' : ''">{{ profit > 0 ? '+' : profit < 0 ? '−' : '' }}{{ fmt(Math.abs(profit)) }}</b></div>
    </section>
    <header class="hd">
      <span>💬 채팅</span>
      <button class="mute" :aria-pressed="muted" :title="muted ? '채팅 말풍선 켜기' : '채팅 말풍선 끄기'" @click="$emit('mute', !muted)" data-testid="hd9-chat-mute">{{ muted ? '🔕' : '🔔' }}</button>
    </header>
    <div ref="list" class="list" role="log" aria-live="polite" data-testid="hd9-chat-list">
      <template v-for="m in messages" :key="m.id">
        <div v-if="m.kind === 'log'" class="log">{{ m.text }}</div>
        <div v-else class="msg" :class="{ mine: m.mine }"><span class="n">{{ m.emoji }} {{ m.name }}</span><span class="t">{{ m.text }}</span></div>
      </template>
    </div>
    <div class="quick"><button v-for="q in quick" :key="q" @click="$emit('send', q)" :data-testid="'hd9-quick'">{{ q }}</button></div>
    <form class="send" @submit.prevent="submit">
      <input v-model="text" maxlength="60" placeholder="메시지 입력 (Enter)" autocomplete="off" aria-label="채팅 메시지" data-testid="hd9-chat-input" />
      <button type="submit" :disabled="!text.trim()" data-testid="hd9-chat-send">전송</button>
    </form>
  </div>
</template>

<script setup>
import { ref, watch, nextTick } from 'vue'
import { QUICK_CHAT } from '../../games/holdem/tableChat.js'
const props = defineProps({
  messages: { type: Array, default: () => [] }, muted: Boolean, handNum: { type: Number, default: 0 }, players: { type: Number, default: 0 },
  myStack: { type: Number, default: 0 }, profit: { type: Number, default: 0 }, blinds: { type: Object, default: () => ({ small: 100, big: 200 }) },
})
const emit = defineEmits(['send', 'mute'])
const quick = QUICK_CHAT
const text = ref('')
const list = ref(null)
const fmt = (n) => Number(n || 0).toLocaleString('en-US')
function submit() { const t = text.value.trim(); if (!t) return; emit('send', t); text.value = '' }
watch(() => props.messages.length, async () => { await nextTick(); const el = list.value; if (el) el.scrollTop = el.scrollHeight })
</script>

<style scoped>
.ch { display: flex; flex-direction: column; min-height: 0; height: 100%; font-family: 'Noto Sans KR', 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif; color: #d6dcea; }
.info { padding: 10px 12px; border-bottom: 1px solid rgba(255,255,255,.07); } .ttl { font-size: 13px; font-weight: 800; letter-spacing: .06em; color: #60a5fa; margin-bottom: 6px; }
.r { display: flex; justify-content: space-between; font-size: 12.5px; padding: 1.5px 0; } .r span { color: #aab4c8; } .r b { font-family: ui-monospace, Menlo, monospace; color: #fff; } .r b.low { color: #f87171; } .r b.up { color: #34d399; } .r b.dn { color: #f87171; }
.hd { display: flex; align-items: center; justify-content: space-between; padding: 6px 12px; border-bottom: 1px solid rgba(255,255,255,.07); font-size: 12px; font-weight: 800; } .mute { min-width: 32px; min-height: 28px; background: none; border: 0; font-size: 14px; }
.list { flex: 1; min-height: 60px; overflow-y: auto; padding: 8px 12px; display: flex; flex-direction: column; gap: 3px; -webkit-user-select: text; user-select: text; }
.log { font-size: 11px; color: #8b97ad; line-height: 1.35; } .msg { font-size: 12px; line-height: 1.35; } .n { font-weight: 700; color: #cbd5e6; margin-right: 6px; } .t { color: #fff; word-break: break-word; } .msg.mine .n { color: #fde047; }
.quick { display: flex; flex-wrap: wrap; gap: 4px; padding: 6px 10px 0; } .quick button { min-height: 28px; padding: 0 8px; border-radius: 99px; background: rgba(255,255,255,.07); border: 1px solid rgba(255,255,255,.13); color: #dfe6f3; font-size: 11.5px; }
.send { display: flex; gap: 6px; padding: 8px 10px calc(8px + env(safe-area-inset-bottom)); } .send input { flex: 1; min-width: 0; min-height: 36px; border-radius: 8px; padding: 0 10px; background: rgba(0,0,0,.35); border: 1px solid rgba(255,255,255,.15); color: #fff; font-size: 16px; -webkit-user-select: text; user-select: text; } .send input:focus { outline: 2px solid #3b82f6; outline-offset: 0; }
.send button { min-height: 36px; padding: 0 12px; border-radius: 8px; border: 0; background: #2563eb; color: #fff; font-weight: 700; font-size: 13px; } .send button:disabled { opacity: .4; }
@media (min-width: 1100px) { .send input { font-size: 13px; } }
@media (max-height: 520px) { .info { display: grid; grid-template-columns: 1fr 1fr; column-gap: 16px; padding: 6px 12px; } .info .ttl { grid-column: 1 / -1; margin-bottom: 2px; } .quick { flex-wrap: nowrap; overflow-x: auto; } .quick button { flex: none; } }
</style>

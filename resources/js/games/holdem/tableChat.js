/**
 * tableChat — 9인 테이블 채팅(로컬): 메시지 목록 + 좌석 말풍선 + AI 수다. 서버/지갑/axios 없음.
 * 실제 멀티플레이를 붙일 때는 `transport` 만 교체한다:
 *   transport = { send(text): void, onMessage(cb): unsubscribe }  — cb({ seat, name, emoji, text })
 * 기본 transport 는 없다(연습 모드). 내 메시지는 항상 화면에 먼저 보인다.
 */
import { CHAT_LINES } from '../../composables/useAI.js'

export const QUICK_CHAT = ['굿럭 🍀', '나이스 핸드!', 'ㅋㅋㅋ', '빨리 해요~', '아깝다 ㅠ', 'GG']
export const MAX_LEN = 60
const BUBBLE_MS = 4000
const MAX_MESSAGES = 120

const pick = (arr, rng) => arr[Math.floor(rng() * arr.length)]
const clean = (t) => String(t == null ? '' : t).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_LEN)

/**
 * @param {{rng?:()=>number, now?:()=>number, transport?:object|null, state?:object}} [o]
 * state 에 Vue reactive({messages:[],bubbles:{},muted:false}) 를 넘기면 화면이 갱신된다(기본은 일반 객체).
 */
export function createTableChat({ rng = Math.random, now = () => Date.now(), transport = null, state = { messages: [], bubbles: {}, muted: false } } = {}) {
  let seq = 0
  const timers = new Set()
  let alive = true
  let off = null

  const push = (m) => {
    state.messages.push({ id: ++seq, t: now(), ...m })
    if (state.messages.length > MAX_MESSAGES) state.messages.splice(0, state.messages.length - MAX_MESSAGES)
  }
  const bubble = (seat, text) => {
    if (state.muted || seat == null) return
    state.bubbles = { ...state.bubbles, [seat]: { text, until: now() + BUBBLE_MS } }
    const h = setTimeout(() => {
      timers.delete(h)
      if (!alive) return
      const b = state.bubbles[seat]
      if (b && b.text === text) { const n = { ...state.bubbles }; delete n[seat]; state.bubbles = n }
    }, BUBBLE_MS + 30)
    timers.add(h)
  }

  const api = {
    state,
    /** 시스템/게임 로그 한 줄 (폴드·레이즈·승패…) */
    log(text) { const t = clean(text); if (t) push({ kind: 'log', text: t }) },
    /** 좌석이 말한다 (AI 수다/상대 채팅) */
    say(seat, name, emoji, text) { const t = clean(text); if (!t || state.muted) return; push({ kind: 'chat', seat, name, emoji, text: t }); bubble(seat, t) },
    /** 내가 보낸 메시지. 성공하면 true */
    sendMine(text, mySeat = 0) {
      const t = clean(text); if (!t) return false
      push({ kind: 'chat', seat: mySeat, name: '나', emoji: '😎', text: t, mine: true }); bubble(mySeat, t)
      try { transport && transport.send && transport.send(t) } catch { /* 전송 실패는 로컬 표시에 영향 없음 */ }
      return true
    },
    /** 행동 종류('fold'|'call'|'raise'|'allin'|'check'|'win'|'lose'|'react_raise'…)에 맞는 AI 수다: 확률 p */
    chatter(seat, name, emoji, kind, p = 0.4) {
      const lines = CHAT_LINES[kind]
      if (!lines || state.muted || rng() > p) return null
      const text = pick(lines, rng)
      api.say(seat, name, emoji, text)
      return text
    },
    setMuted(v) { state.muted = !!v; if (state.muted) state.bubbles = {} },
    clear() { state.messages.splice(0); state.bubbles = {} },
    dispose() { alive = false; timers.forEach(clearTimeout); timers.clear(); try { off && off() } catch { /* ignore */ } },
  }
  if (transport && transport.onMessage) off = transport.onMessage((m) => { if (m) api.say(m.seat, m.name, m.emoji, m.text) })
  return api
}

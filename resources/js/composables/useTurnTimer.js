/**
 * useTurnTimer — 내 차례 표시용 카운트다운 (Vue). active 가 true 가 되면 total 초부터 센다.
 * 표시 전용이다: 0 이 되어도 폴드/체크 등 어떤 행동도 하지 않는다(게임 규칙·결과와 무관).
 * 탭이 숨겨져도 벽시계(Date.now) 기준이라 돌아오면 정확한 값이 보인다. 언마운트 시 타이머 정리.
 */
import { ref, computed, watch, onScopeDispose, getCurrentScope } from 'vue'
import { turnTimerState } from '../games/holdem/tableMeta.js'

export function useTurnTimer(active, total = 15, { tickMs = 200, now = () => Date.now() } = {}) {
  const elapsed = ref(0)
  const running = ref(false)
  let t0 = 0, h = 0
  const stop = () => { if (h) { clearInterval(h); h = 0 } running.value = false }
  const start = () => {
    stop(); t0 = now(); elapsed.value = 0; running.value = true
    h = setInterval(() => { elapsed.value = now() - t0 }, tickMs)
  }
  watch(active, (v) => { if (v) start(); else stop() }, { immediate: true })
  if (getCurrentScope()) onScopeDispose(stop)
  const st = computed(() => turnTimerState(elapsed.value, total))
  return { running, total, remaining: computed(() => st.value.remaining), frac: computed(() => st.value.frac), level: computed(() => st.value.level) }
}

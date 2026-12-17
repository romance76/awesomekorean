/**
 * 블랙잭 효과음 — 기존 WebAudio 합성 사운드(usePokerSound)를 재사용하고 음소거만 덧붙인다.
 * 오디오 파일 없음. 음소거 설정은 localStorage 에 저장(실패해도 동작).
 */
import { usePokerSound } from '../../composables/usePokerSound.js'

const KEY = 'ak_bj_muted_v1'
let muted = false
try { muted = window.localStorage.getItem(KEY) === '1' } catch { /* ignore */ }

export function useBlackjackSound() {
  const s = usePokerSound()
  const guard = (fn) => (...a) => { if (!muted) { try { fn(...a) } catch { /* ignore */ } } }
  return {
    isMuted: () => muted,
    setMuted(v) { muted = !!v; try { window.localStorage.setItem(KEY, muted ? '1' : '0') } catch { /* ignore */ } },
    resume: () => { try { s.resumeAudio() } catch { /* ignore */ } },
    deal: guard(s.soundDeal),
    chip: guard(s.soundBet),
    win: guard(s.soundWin),
    lose: guard(s.soundLose),
    flip: guard(s.soundCheck),
  }
}

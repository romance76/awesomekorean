<template>
  <div class="cam-ctl" role="group" aria-label="카메라 조작" data-testid="cam-controls">
    <button class="cb" type="button" @click="$emit('zoom', 0.85)" :disabled="!canZoomIn" aria-label="확대" title="확대 (마우스 휠 / 두 손가락)" data-testid="cam-zoom-in">＋</button>
    <button class="cb" type="button" @click="$emit('zoom', 1 / 0.85)" :disabled="!canZoomOut" aria-label="축소" title="축소" data-testid="cam-zoom-out">－</button>
    <button class="cb txt" type="button" :aria-pressed="view === 'hand'" @click="$emit('view', 'hand')" title="내 카드 중심으로 보기" data-testid="cam-hand">내 카드</button>
    <button class="cb txt" type="button" :aria-pressed="view === 'table'" @click="$emit('view', 'table')" title="테이블 전체 보기" data-testid="cam-table">전체</button>
    <button class="cb" type="button" @click="$emit('reset')" :disabled="!dirty" aria-label="카메라 초기화" title="카메라 초기화 (더블클릭)" data-testid="cam-reset">⟲</button>
  </div>
</template>

<script setup>
/** 세 3D 게임 공통 카메라 컨트롤. 자동 이동·회전 없이 사용자가 누를 때만 즉시 전환된다. */
defineProps({
  view: { type: String, default: 'table' },      // 'table' | 'hand'
  dirty: { type: Boolean, default: false },      // 기본 프레이밍이 아닌가(리셋 가능)
  canZoomIn: { type: Boolean, default: true },
  canZoomOut: { type: Boolean, default: true },
})
defineEmits(['zoom', 'view', 'reset'])
</script>

<style scoped>
.cam-ctl { position: absolute; right: 8px; bottom: 8px; z-index: 6; display: flex; gap: 6px; align-items: center; padding: 4px; border-radius: 12px; background: rgba(8, 12, 10, 0.72); border: 1px solid rgba(233, 196, 106, 0.28); }
.cb { min-width: 40px; height: 40px; padding: 0 10px; border-radius: 9px; border: 1px solid rgba(233, 196, 106, 0.35); background: rgba(255, 255, 255, 0.06); color: #f4ecd0; font-size: 18px; font-weight: 700; line-height: 1; cursor: pointer; }
.cb.txt { font-size: 13px; padding: 0 12px; }
.cb[aria-pressed='true'] { background: rgba(233, 196, 106, 0.22); border-color: #e9c46a; color: #ffe9a8; }
.cb:disabled { opacity: 0.38; cursor: default; }
.cb:focus-visible { outline: 2px solid #ffe9a8; outline-offset: 2px; }
@media (max-height: 520px) { .cam-ctl { padding: 3px; gap: 4px; right: 6px; bottom: 4px; } .cb { height: 34px; min-width: 34px; font-size: 16px; } .cb.txt { font-size: 12px; padding: 0 8px; } }
@media (max-width: 520px) { .cam-ctl { right: 4px; bottom: 4px; gap: 4px; } .cb { min-width: 40px; } .cb.txt { padding: 0 8px; font-size: 12px; } }
</style>

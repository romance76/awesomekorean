/**
 * zoomGestures — 사용자가 직접 하는 확대/축소 제스처만 연결한다 (휠, 두 손가락 핀치, 더블클릭/더블탭 = 리셋).
 * 한 손가락 드래그로 카메라를 돌리지 않는다(자동 이동/회전 없음, 의도치 않은 카메라 변화 방지).
 * 카메라 자체는 모른다: zoomBy(factor) / reset() 콜백만 부른다.
 * @returns {() => void} detach
 */
export function attachZoomGestures(dom, { zoomBy, reset, onChange } = {}) {
  if (!dom) return () => {}
  const pts = new Map()
  let lastPinch = 0
  const emit = () => { onChange && onChange() }
  const down = (e) => { pts.set(e.pointerId, { x: e.clientX, y: e.clientY }) }
  const move = (e) => {
    const p = pts.get(e.pointerId); if (!p) return
    p.x = e.clientX; p.y = e.clientY
    if (pts.size === 2) {
      const [a, b] = [...pts.values()]
      const dist = Math.hypot(a.x - b.x, a.y - b.y)
      if (lastPinch && dist > 0) { zoomBy(lastPinch / dist); emit() }
      lastPinch = dist
    }
  }
  const up = (e) => { pts.delete(e.pointerId); lastPinch = 0 }
  const wheel = (e) => { e.preventDefault(); zoomBy(e.deltaY > 0 ? 1.06 : 0.94); emit() }
  const dbl = () => { reset(); emit() }
  dom.addEventListener('pointerdown', down); dom.addEventListener('pointermove', move)
  dom.addEventListener('pointerup', up); dom.addEventListener('pointercancel', up)
  dom.addEventListener('wheel', wheel, { passive: false }); dom.addEventListener('dblclick', dbl)
  return () => {
    dom.removeEventListener('pointerdown', down); dom.removeEventListener('pointermove', move)
    dom.removeEventListener('pointerup', up); dom.removeEventListener('pointercancel', up)
    dom.removeEventListener('wheel', wheel); dom.removeEventListener('dblclick', dbl)
  }
}

// 실행: node --test resources/js/game3d/__tests__/cameraRig.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from 'three'
import { CameraRig } from '../core/CameraRig.js'
import { createSeatLayout } from '../seats/SeatLayout.js'

const VIEWPORTS = [
  ['desktop 1920x1080', 1920, 1080], ['laptop 1280x560(컨트롤 제외)', 1280, 560], ['tablet 768x700', 768, 700],
  ['phone portrait 390x480', 390, 480], ['phone small 320x376', 320, 376], ['phone landscape 450x299', 450, 299],
]

for (const preset of ['blackjack6', 'holdem8']) {
  test(`${preset}: 모든 화면 크기에서 ROI(좌석 앵커 전체)가 여백 안에 들어온다`, () => {
    for (const [name, w, h] of VIEWPORTS) {
      const aspect = w / h
      const layout = createSeatLayout(preset, { portrait: aspect < 0.9 })
      const rig = new CameraRig(THREE, new THREE.PerspectiveCamera(38, aspect, 0.1, 100))
      rig.setRoi(layout.roiPoints({ y: 0.4 }))
      rig.resize(w, h)
      const c = rig.coverage()
      assert.ok(c.ok, `${preset} ${name} out of frame: ${JSON.stringify(c)}`)
    }
  })

  test(`${preset}: 사용자 조작(최대 회전/기울기/줌아웃) 후에도 ROI 가 화면 안 (좌석을 가리지 않음)`, () => {
    for (const [name, w, h] of VIEWPORTS) {
      const aspect = w / h
      const layout = createSeatLayout(preset, { portrait: aspect < 0.9 })
      const rig = new CameraRig(THREE, new THREE.PerspectiveCamera(38, aspect, 0.1, 100))
      rig.setRoi(layout.roiPoints({ y: 0.4 })); rig.resize(w, h)
      for (const [dy, dp, z] of [[1, 1, 1], [-1, -1, 1.3], [0.5, -1, 1.15], [-1, 1, 1]]) {
        rig.orbit(dy, dp); rig.zoomBy(z)
        assert.ok(rig.coverage().ok, `${preset} ${name} after orbit/zoom`)
      }
      // 제한값 준수
      const lim = rig.limits
      assert.ok(Math.abs(rig.user.yaw) <= lim.yawDeg * Math.PI / 180 + 1e-9)
      assert.ok(Math.abs(rig.user.pitch) <= lim.pitchDeg * Math.PI / 180 + 1e-9)
      assert.ok(rig.user.zoom >= 1 && rig.user.zoom <= lim.zoomOutMax + 1e-9)
      // 줌인은 한계(zoomInMin)까지만 허용, reset 으로 기본 프레이밍 복귀
      rig.resetUser(); rig.zoomBy(0.1); assert.equal(rig.user.zoom, lim.zoomInMin)
      assert.ok(rig.zoomed)
      const dZoomed = rig._final.d
      rig.reset(); assert.equal(rig.user.zoom, 1); assert.ok(!rig.zoomed)
      assert.ok(rig._final.d > dZoomed && rig.coverage().ok, 'reset restores full-table framing')
      // 1.0 근처는 전체 보기로 스냅
      rig.zoomBy(0.97); rig.zoomBy(1.0); assert.equal(rig.user.zoom, 1)
    }
  })
}

test('focus 프리셋: 한 좌석 + 팟 만 화면에 보장, overview 로 복귀', () => {
  const layout = createSeatLayout('holdem8')
  const rig = new CameraRig(THREE, new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 100))
  rig.setRoi(layout.roiPoints({ y: 0.4 })); rig.resize(1280, 720)
  const dOverview = rig._final.d
  const s = layout.slots[5]
  rig.focus([{ x: s.anchors.cards.x, z: s.anchors.cards.z, y: 0.4 }, { x: s.anchors.bet.x, z: s.anchors.bet.z, y: 0.4 }, { x: 0, z: layout.center.z, y: 0.4 }], 'seat5')
  assert.ok(rig.coverage().ok, 'focus points in frame')
  assert.ok(rig._final.d < dOverview, 'focus is closer than overview')
  rig.overview()
  assert.ok(rig.coverage().ok)
})

test('화면 비율이 바뀌어도(회전) 다시 맞춤 — 세로→가로 전환', () => {
  const layout = createSeatLayout('holdem8')
  const rig = new CameraRig(THREE, new THREE.PerspectiveCamera(38, 1, 0.1, 100))
  rig.setRoi(layout.roiPoints({ y: 0.4 }))
  rig.resize(390, 600); assert.ok(rig.coverage().ok)
  rig.resize(844, 390); assert.ok(rig.coverage().ok)
})

test('데스크톱은 모바일 세로보다 테이블을 더 크게 채운다 (ROI 가로 점유율)', () => {
  const lay = createSeatLayout('holdem8')
  const rig = new CameraRig(THREE, new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 100))
  rig.setRoi(lay.roiPoints({ y: 0.4 })); rig.resize(1920, 1080)
  const bd = rig.bounds()
  assert.ok(bd.maxAbsX > 0.5, 'desktop uses horizontal space: ' + bd.maxAbsX.toFixed(2))
})

/**
 * 3D 카드 프리미티브 (게임 비종속: 어떤 카드 게임에서도 재사용 가능)
 *
 * 카드는 모서리가 둥근 얇은 판(ExtrudeGeometry)이며 세 개의 머티리얼 그룹을 갖는다:
 *   0 = 앞면(윗면, 카드별 텍스처), 1 = 뒷면(공용), 2 = 옆면(공용)
 * 로컬 좌표: 카드는 XZ 평면에 놓이고(윗면 +Y), 카드의 "위쪽"은 -Z, 두께 중심이 원점.
 * rotation.z = π 이면 뒷면이 위로 오고(face-down), 0 이면 앞면이 위(face-up).
 */
import { makeCardFace, makeCardBack } from './canvasArt.js'

// 카드 크기: 이전 1.0 x 1.4 대비 +40% (가독성). 모든 장면의 간격/배치는 이 값을 기준으로 한다.
export const CARD = { w: 1.4, h: 1.96, d: 0.018 }

function buildCardGeometry(THREE) {
  const { w, h, d } = CARD
  const r = 0.105
  const s = new THREE.Shape()
  const x0 = -w / 2, y0 = -h / 2
  s.moveTo(x0 + r, y0)
  s.lineTo(x0 + w - r, y0); s.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r)
  s.lineTo(x0 + w, y0 + h - r); s.quadraticCurveTo(x0 + w, y0 + h, x0 + w - r, y0 + h)
  s.lineTo(x0 + r, y0 + h); s.quadraticCurveTo(x0, y0 + h, x0, y0 + h - r)
  s.lineTo(x0, y0 + r); s.quadraticCurveTo(x0, y0, x0 + r, y0)
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 5 })
  const pos = g.attributes.position
  const tris = pos.count / 3
  const buckets = [[], [], []] // front(+z), back(z=0), side
  for (let t = 0; t < tris; t++) {
    const z0 = pos.getZ(t * 3), z1 = pos.getZ(t * 3 + 1), z2 = pos.getZ(t * 3 + 2)
    if (Math.abs(z0 - d) < 1e-6 && Math.abs(z1 - d) < 1e-6 && Math.abs(z2 - d) < 1e-6) buckets[0].push(t)
    else if (Math.abs(z0) < 1e-6 && Math.abs(z1) < 1e-6 && Math.abs(z2) < 1e-6) buckets[1].push(t)
    else buckets[2].push(t)
  }
  const out = { p: [], n: [], u: [] }
  const nor = g.attributes.normal
  const groups = []
  let start = 0
  buckets.forEach((list, gi) => {
    for (const t of list) {
      for (let v = 0; v < 3; v++) {
        const i = t * 3 + v
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
        out.p.push(x, y, z)
        out.n.push(nor.getX(i), nor.getY(i), nor.getZ(i))
        // 앞/뒷면 UV: 카드 전체를 0..1 로 정규화 (뒷면은 아래에서 본 방향이라 x 반전)
        out.u.push(gi === 1 ? 1 - (x / w + 0.5) : x / w + 0.5, y / h + 0.5)
      }
    }
    groups.push([start, list.length * 3, gi])
    start += list.length * 3
  })
  const ng = new THREE.BufferGeometry()
  ng.setAttribute('position', new THREE.Float32BufferAttribute(out.p, 3))
  ng.setAttribute('normal', new THREE.Float32BufferAttribute(out.n, 3))
  ng.setAttribute('uv', new THREE.Float32BufferAttribute(out.u, 2))
  groups.forEach(([s0, c, m]) => ng.addGroup(s0, c, m))
  g.dispose()
  ng.rotateX(-Math.PI / 2) // 두께축 z → y, 카드 위쪽 y → -z
  ng.translate(0, -d / 2, 0)
  return ng
}

/** 부드러운 모서리의 접촉 그림자 텍스처(알파만 사용) — 그림자 맵 대신 쓰는 가벼운 방식 */
function makeShadowTexture(size = 128) {
  const c = document.createElement('canvas'); c.width = c.height = size
  const x = c.getContext('2d')
  const g = x.createRadialGradient(size / 2, size / 2, size * 0.18, size / 2, size / 2, size * 0.5)
  g.addColorStop(0, 'rgba(0,0,0,0.85)'); g.addColorStop(0.55, 'rgba(0,0,0,0.5)'); g.addColorStop(1, 'rgba(0,0,0,0)')
  x.fillStyle = g; x.fillRect(0, 0, size, size)
  return c
}

export function createCardKit(gr) {
  const THREE = gr.THREE
  const geometry = gr.track(buildCardGeometry(THREE))
  const backTex = gr.track(new THREE.CanvasTexture(makeCardBack(gr.q.cardTex)))
  backTex.colorSpace = THREE.SRGBColorSpace
  const backMat = gr.track(new THREE.MeshStandardMaterial({ map: backTex, roughness: 0.7, metalness: 0.0 }))
  const edgeMat = gr.track(new THREE.MeshStandardMaterial({ color: 0xece4d0, roughness: 0.7 }))
  const shadows = !!gr.q.shadows

  // 카드 접촉 그림자: 카드마다 얇은 평면 하나를 테이블 위(y=0.004)에 깔고 매 프레임 카드 위치/방향/높이를 따라가게 한다.
  // (three 그림자 맵은 카드 텍스처 누수 때문에 쓰지 않는다 — 위 castShadow 주석 참고)
  const shTex = gr.track(new THREE.CanvasTexture(makeShadowTexture(gr.tier === 'low' ? 64 : 128)))
  const shGeo = gr.track(new THREE.PlaneGeometry(1, 1)); shGeo.rotateX(-Math.PI / 2)
  const shMat = gr.track(new THREE.MeshBasicMaterial({ map: shTex, transparent: true, opacity: 0.62, depthWrite: false, color: 0x000000 }))
  const shadowOf = new Map() // card mesh → shadow mesh
  const syncShadows = () => {
    for (const [card, sh] of shadowOf) {
      const lift = Math.max(0, card.position.y - 0.02)
      const sc = card.scale.x
      const grow = 1 + Math.min(0.6, lift * 0.5)
      sh.visible = card.visible && lift < 1.6
      sh.position.set(card.position.x - 0.02, 0.006, card.position.z - 0.05 + lift * 0.25)
      sh.rotation.y = card.rotation.y
      sh.scale.set((CARD.w + 0.34) * sc * grow, 1, (CARD.h + 0.34) * sc * grow)
    }
  }
  gr.frameHooks.add(syncShadows)

  return {
    geometry, syncShadows,
    /** 카드 한 장 생성. 기본은 뒷면이 위(face-down). */
    makeCard(card) {
      const tex = new THREE.CanvasTexture(makeCardFace(card, gr.q.cardTex))
      tex.colorSpace = THREE.SRGBColorSpace
      gr.track(tex)
      const front = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.78, metalness: 0.0 })
      const mesh = new THREE.Mesh(geometry, [front, backMat, edgeMat])
      mesh.rotation.z = Math.PI
      // 카드는 그림자를 "드리우지" 않는다(받기만 함). three 의 그림자 깊이 패스는 공유 깊이 머티리얼에 객체의
      // map 을 대입하는데, 해제된 카드 텍스처가 다음 프레임에 다시 업로드되는 누수가 실측으로 확인됨(리사이즈마다 +1~2).
      // 접촉 그림자는 별도 기법(Phase F)으로 처리한다.
      mesh.castShadow = false
      mesh.receiveShadow = shadows
      mesh.userData = { card, tex, front }
      const sh = new THREE.Mesh(shGeo, shMat); sh.renderOrder = -1; sh.userData.cardShadow = true
      gr.scene.add(sh); shadowOf.set(mesh, sh)
      return mesh
    },
    disposeCard(mesh) {
      if (!mesh) return
      const sh = shadowOf.get(mesh); if (sh) { gr.scene.remove(sh); shadowOf.delete(mesh) }
      if (mesh.parent) mesh.parent.remove(mesh)
      const { tex, front } = mesh.userData
      if (front) front.dispose()
      if (tex) { gr.untrack(tex); tex.dispose() }
    },
  }
}

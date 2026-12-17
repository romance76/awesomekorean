/**
 * 3D 카드 프리미티브 (게임 비종속: 어떤 카드 게임에서도 재사용 가능)
 *
 * 카드는 모서리가 둥근 얇은 판(ExtrudeGeometry)이며 세 개의 머티리얼 그룹을 갖는다:
 *   0 = 앞면(윗면, 카드별 텍스처), 1 = 뒷면(공용), 2 = 옆면(공용)
 * 로컬 좌표: 카드는 XZ 평면에 놓이고(윗면 +Y), 카드의 "위쪽"은 -Z, 두께 중심이 원점.
 * rotation.z = π 이면 뒷면이 위로 오고(face-down), 0 이면 앞면이 위(face-up).
 */
import { makeCardFace, makeCardBack } from './canvasArt.js'

export const CARD = { w: 1.0, h: 1.4, d: 0.014 }

function buildCardGeometry(THREE) {
  const { w, h, d } = CARD
  const r = 0.075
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

export function createCardKit(gr) {
  const THREE = gr.THREE
  const geometry = gr.track(buildCardGeometry(THREE))
  const backTex = gr.track(new THREE.CanvasTexture(makeCardBack(gr.q.cardTex)))
  backTex.colorSpace = THREE.SRGBColorSpace
  const backMat = gr.track(new THREE.MeshStandardMaterial({ map: backTex, roughness: 0.5, metalness: 0.02 }))
  const edgeMat = gr.track(new THREE.MeshStandardMaterial({ color: 0xece4d0, roughness: 0.7 }))
  const shadows = !!gr.q.shadows

  return {
    geometry,
    /** 카드 한 장 생성. 기본은 뒷면이 위(face-down). */
    makeCard(card) {
      const tex = new THREE.CanvasTexture(makeCardFace(card, gr.q.cardTex))
      tex.colorSpace = THREE.SRGBColorSpace
      gr.track(tex)
      const front = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.46, metalness: 0.0 })
      const mesh = new THREE.Mesh(geometry, [front, backMat, edgeMat])
      mesh.rotation.z = Math.PI
      // 카드는 그림자를 "드리우지" 않는다(받기만 함). three 의 그림자 깊이 패스는 공유 깊이 머티리얼에 객체의
      // map 을 대입하는데, 해제된 카드 텍스처가 다음 프레임에 다시 업로드되는 누수가 실측으로 확인됨(리사이즈마다 +1~2).
      // 접촉 그림자는 별도 기법(Phase F)으로 처리한다.
      mesh.castShadow = false
      mesh.receiveShadow = shadows
      mesh.userData = { card, tex, front }
      return mesh
    },
    disposeCard(mesh) {
      if (!mesh) return
      if (mesh.parent) mesh.parent.remove(mesh)
      const { tex, front } = mesh.userData
      if (front) front.dispose()
      if (tex) { gr.untrack(tex); tex.dispose() }
    },
  }
}

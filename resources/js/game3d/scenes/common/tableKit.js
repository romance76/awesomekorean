/**
 * tableKit — 카지노 테이블 장면 공용 부품 (환경광·조명·테이블 본체·카메라 맞춤).
 * 홀덤 씬이 사용한다. (블랙잭 씬은 PoC 단계라 동일 로직을 자체 보유 — 다음 단계에서 이 모듈로 통합 예정)
 * 게임 규칙을 전혀 모른다.
 */
import * as art from '../../primitives/canvasArt.js'
import { createMaterialSet } from '../../materials/presets.js'
import { isPortraitAspect } from '../../core/viewport.js'

export const FELT = { w: 16, zMin: -4.4, d: 8.8 }
/** 면값별 보관 슬롯 x 좌표 (좌 3 / 우 3) */
export const BANK_X = { 100: -3.9, 500: -3.1, 1000: -2.3, 5000: 2.3, 25000: 3.1, 100000: 3.9 }

/** 환경광(금속 반사용). 컨텍스트 복원 시 다시 호출해도 안전하다. */
export async function buildEnvironment(gr, holder) {
  const { THREE } = gr
  try {
    const { RoomEnvironment } = await import('three/examples/jsm/environments/RoomEnvironment.js')
    if (gr.disposed) return
    const pmrem = new THREE.PMREMGenerator(gr.renderer)
    const env = new RoomEnvironment()
    const rt = pmrem.fromScene(env, 0.04)
    if (holder.envRT) { gr.bag.delete(holder.envRT); holder.envRT.dispose() }
    holder.envRT = rt
    gr.bag.add(rt)
    gr.scene.environment = rt.texture
    gr.scene.environmentIntensity = 0.26
    env.dispose && env.dispose()
    pmrem.dispose()
  } catch { /* 환경맵 실패해도 직접광으로 렌더 */ }
}

export function buildLights(gr) {
  const { THREE } = gr
  const scene = gr.scene
  scene.add(new THREE.HemisphereLight(0xffe9c4, 0x14100d, 0.4))
  const key = new THREE.SpotLight(0xfff0d2, 150, 40, 0.7, 0.95, 1.4)
  key.position.set(0, 13, 3.5)
  key.target.position.set(0, 0, 0.3)
  scene.add(key, key.target)
  if (gr.q.shadows) {
    key.castShadow = true
    key.shadow.mapSize.set(gr.q.shadowMap, gr.q.shadowMap)
    key.shadow.camera.near = 6; key.shadow.camera.far = 24
    key.shadow.bias = -0.0003; key.shadow.normalBias = 0.02; key.shadow.radius = 4
  }
  const warmL = new THREE.PointLight(0xffb85c, 26, 22, 1.6); warmL.position.set(-8, 4.5, 2)
  const warmR = new THREE.PointLight(0xffb85c, 26, 22, 1.6); warmR.position.set(8, 4.5, 2)
  const rim = new THREE.PointLight(0x7fe0c0, 14, 20, 1.8); rim.position.set(0, 3.5, -7)
  scene.add(warmL, warmR, rim)
  return key
}

export function tableShape(THREE, sx = 1, sz = 1) {
  const s = new THREE.Shape() // y = -z (rotateX(-π/2) 후 월드 z)
  s.moveTo(-8, 4.2); s.lineTo(8, 4.2); s.lineTo(8, -0.8)
  s.bezierCurveTo(8, -3.6, 5, -4.4, 0, -4.4)
  s.bezierCurveTo(-5, -4.4, -8, -3.6, -8, -0.8)
  s.closePath()
  if (sx === 1 && sz === 1) return s
  const pts = s.getPoints(28).map((p) => new THREE.Vector2(p.x * sx, (p.y + 0.1) * sz - 0.1))
  return new THREE.Shape(pts)
}

/** 펠트(텍스처는 호출 측 캔버스) + 가죽 레일 + 금색 트림 + 나무 하부 + 바닥. 금색 재질을 반환 */
export function buildTable(gr, feltCanvas) {
  const { THREE } = gr
  const scene = gr.scene
  const shadows = !!gr.q.shadows
  const mats = createMaterialSet(gr)
  const useBump = gr.q.bump !== false
  const feltTex = gr.track(new THREE.CanvasTexture(feltCanvas))
  feltTex.colorSpace = THREE.SRGBColorSpace
  const feltGeo = gr.track(new THREE.ShapeGeometry(tableShape(THREE), 24))
  feltGeo.rotateX(-Math.PI / 2)
  const p = feltGeo.attributes.position, uv = feltGeo.attributes.uv
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + FELT.w / 2) / FELT.w, 1 - (p.getZ(i) - FELT.zMin) / FELT.d)
  const feltMat = mats.felt(feltTex)
  if (!useBump) feltMat.bumpMap = null
  const felt = new THREE.Mesh(feltGeo, feltMat)
  felt.receiveShadow = shadows
  scene.add(felt)

  const rail = new THREE.Shape(tableShape(THREE, 1.14, 1.2).getPoints(28))
  rail.holes.push(new THREE.Path(tableShape(THREE, 1.05, 1.07).getPoints(28)))
  const railGeo = gr.track(new THREE.ExtrudeGeometry(rail, { depth: 0.22, bevelEnabled: true, bevelThickness: 0.16, bevelSize: 0.16, bevelSegments: 5, curveSegments: 14 }))
  railGeo.rotateX(-Math.PI / 2)
  if (!useBump) mats.leather.bumpMap = null
  const railMesh = new THREE.Mesh(railGeo, mats.leather)
  railMesh.position.y = -0.02; railMesh.castShadow = shadows; railMesh.receiveShadow = shadows
  scene.add(railMesh)

  const trim = new THREE.Shape(tableShape(THREE, 1.045, 1.07).getPoints(28))
  trim.holes.push(new THREE.Path(tableShape(THREE, 1.0, 1.0).getPoints(28)))
  const trimGeo = gr.track(new THREE.ExtrudeGeometry(trim, { depth: 0.06, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 2, curveSegments: 14 }))
  trimGeo.rotateX(-Math.PI / 2)
  const goldMat = mats.brass
  const trimMesh = new THREE.Mesh(trimGeo, goldMat); trimMesh.position.y = 0.005
  scene.add(trimMesh)

  const woodTex = gr.track(new THREE.CanvasTexture(art.makeWoodTexture(512, 256)))
  woodTex.colorSpace = THREE.SRGBColorSpace; woodTex.wrapS = woodTex.wrapT = THREE.RepeatWrapping
  const baseGeo = gr.track(new THREE.ExtrudeGeometry(new THREE.Shape(tableShape(THREE, 1.2, 1.28).getPoints(28)), { depth: 0.9, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 2, curveSegments: 14 }))
  baseGeo.rotateX(-Math.PI / 2)
  const base = new THREE.Mesh(baseGeo, gr.track(new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.62, metalness: 0.05 })))
  base.position.y = -1.12; base.receiveShadow = shadows
  scene.add(base)

  const floorTex = gr.track(new THREE.CanvasTexture(art.makeFloorTexture(512)))
  floorTex.colorSpace = THREE.SRGBColorSpace
  const floorGeo = gr.track(new THREE.CircleGeometry(30, 48)); floorGeo.rotateX(-Math.PI / 2)
  const floor = new THREE.Mesh(floorGeo, gr.track(new THREE.MeshStandardMaterial({ map: floorTex, roughness: 1, metalness: 0 })))
  floor.position.y = -1.35; floor.receiveShadow = shadows
  scene.add(floor)
  return goldMat
}

/** 초타원(superellipse) 윤곽: n=2 는 타원, 클수록 스타디움(직사각 둥근 모서리)에 가깝다. 홀덤 타원 테이블용 */
export function ovalPoints(THREE, a, b, n = 2.6, steps = 96) {
  const pts = []
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * Math.PI * 2
    const c = Math.cos(t), s = Math.sin(t)
    pts.push(new THREE.Vector2(a * Math.sign(c) * Math.pow(Math.abs(c), 2 / n), -b * Math.sign(s) * Math.pow(Math.abs(s), 2 / n)))
  }
  return pts
}

/**
 * 홀덤 타원 테이블: 펠트(캔버스) + 가죽 레일 + 금색 트림 + 나무 하부 + 바닥. (블랙잭 반원 테이블 buildTable 과 같은 재질)
 * 펠트 캔버스 좌표계: x∈[-a, a], z∈[-b, b] (캔버스 전체).
 * @returns {{goldMat:object, a:number, b:number}}
 */
export function buildOvalTable(gr, feltCanvas, { a = 8.2, b = 4.8, n = 2.6, floor: floorTone = 'wine' } = {}) {
  const { THREE } = gr
  const scene = gr.scene
  const shadows = !!gr.q.shadows
  const mats = createMaterialSet(gr)
  const useBump = gr.q.bump !== false
  const feltTex = gr.track(new THREE.CanvasTexture(feltCanvas))
  feltTex.colorSpace = THREE.SRGBColorSpace
  feltTex.anisotropy = 4
  const feltGeo = gr.track(new THREE.ShapeGeometry(new THREE.Shape(ovalPoints(THREE, a, b, n, 96)), 24))
  feltGeo.rotateX(-Math.PI / 2)
  const p = feltGeo.attributes.position, uv = feltGeo.attributes.uv
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + a) / (2 * a), 1 - (p.getZ(i) + b) / (2 * b))
  const feltMat = mats.felt(feltTex)
  if (!useBump) feltMat.bumpMap = null
  const felt = new THREE.Mesh(feltGeo, feltMat); felt.receiveShadow = shadows
  scene.add(felt)

  const ring = (outerS, innerS, depth, bevel, mat, y) => {
    const sh = new THREE.Shape(ovalPoints(THREE, a * outerS[0], b * outerS[1], n, 96))
    sh.holes.push(new THREE.Path(ovalPoints(THREE, a * innerS[0], b * innerS[1], n, 96)))
    const g = gr.track(new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 12 }))
    g.rotateX(-Math.PI / 2)
    const m = new THREE.Mesh(g, mat); m.position.y = y; m.castShadow = shadows; m.receiveShadow = shadows
    scene.add(m)
  }
  if (!useBump) mats.leather.bumpMap = null
  ring([1.075, 1.13], [1.03, 1.05], 0.22, 0.16, mats.leather, -0.02)       // 가죽 레일(펠트 바깥)
  ring([1.03, 1.06], [1.0, 1.0], 0.06, 0.025, mats.brass, 0.005)           // 금색 트림(펠트 경계)

  const woodTex = gr.track(new THREE.CanvasTexture(art.makeWoodTexture(512, 256)))
  woodTex.colorSpace = THREE.SRGBColorSpace; woodTex.wrapS = woodTex.wrapT = THREE.RepeatWrapping
  const baseGeo = gr.track(new THREE.ExtrudeGeometry(new THREE.Shape(ovalPoints(THREE, a * 1.14, b * 1.22, n, 96)), { depth: 0.9, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 2, curveSegments: 12 }))
  baseGeo.rotateX(-Math.PI / 2)
  const base = new THREE.Mesh(baseGeo, gr.track(new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.62, metalness: 0.05 })))
  base.position.y = -1.12; base.receiveShadow = shadows
  scene.add(base)

  const floorTex = gr.track(new THREE.CanvasTexture(art.makeCasinoCarpet(gr.tier === 'low' ? 512 : 1024, floorTone)))
  floorTex.colorSpace = THREE.SRGBColorSpace
  const floorGeo = gr.track(new THREE.CircleGeometry(26, 64)); floorGeo.rotateX(-Math.PI / 2)
  const floor = new THREE.Mesh(floorGeo, gr.track(new THREE.MeshStandardMaterial({ map: floorTex, roughness: 1, metalness: 0 })))
  floor.position.y = -1.35; floor.receiveShadow = shadows
  scene.add(floor)
  return { goldMat: mats.brass, a, b }
}

/**
 * 카메라 사양(세 게임 공통): 긴 초점거리 원근 카메라 + 거의 수직 시점.
 *  - fov 24° (이전 38°): 원근 왜곡/카드 가장자리 찌그러짐을 줄인다. 직교(Orthographic)는 깊이감이 없고 칩/카드 두께가
 *    사라져 "3D 카지노" 느낌이 무너져서, 장초점 원근으로 직교에 가깝게(왜곡 최소) 가져간다.
 *  - 고각: 가로 77°(수직에서 13° 기울임), 세로 80°(수직에서 10° 기울임)
 */
export const CAMERA_SPEC = { fov: 24, pitchLandscapeDeg: 77, pitchPortraitDeg: 80, margin: 0.93, zoomInMin: 0.6, zoomOutMax: 1.25 }

/**
 * 관심영역(ROI) 모서리가 모두 화면에 들어오는 가장 가까운 거리를 이분탐색으로 찾아 카메라를 배치.
 * opts.zoom (0.6~1.25): 사용자 줌(1=전체). opts.focus: [{x,y,z}] 가 주어지면 ROI 대신 그 점들에 맞춘다(내 카드 보기).
 * 전체 보기(zoom>=1)는 항상 ROI 전체가 화면 안. 줌인(<1)은 사용자가 선택한 확대.
 * @returns {{hw:number, handW:number, roiHW:number, portrait:boolean}}
 */
export function fitCamera(gr, w, h, opts = {}) {
  const { THREE } = gr
  const cam = gr.camera
  const spec = CAMERA_SPEC
  const aspect = w / Math.max(1, h)
  const portrait = isPortraitAspect(aspect)
  const roiHW = portrait ? 4.5 : Math.min(7.6, 3.6 * aspect + 1.5)
  const pitch = ((portrait ? spec.pitchPortraitDeg : spec.pitchLandscapeDeg) * Math.PI) / 180
  if (cam.fov !== spec.fov) { cam.fov = spec.fov; cam.near = 1; cam.far = 400 }
  cam.aspect = aspect
  const pts = []
  if (opts.focus && opts.focus.length) for (const p of opts.focus) pts.push(new THREE.Vector3(p.x, p.y ?? 0, p.z))
  else {
    for (const x of [-roiHW, roiHW]) for (const z of [-4.15, 4.05]) for (const y of [0, 0.9]) pts.push(new THREE.Vector3(x, y, z))
    pts.push(new THREE.Vector3(0, 0, 4.2), new THREE.Vector3(0, 0.9, -4.3))
  }
  const place = (d, tz, tx = 0) => {
    cam.position.set(tx, d * Math.sin(pitch), tz + d * Math.cos(pitch)); cam.lookAt(tx, 0, tz)
    cam.updateProjectionMatrix(); cam.updateMatrixWorld(true)
  }
  const bounds = (d, tz, tx) => {
    place(d, tz, tx)
    let minY = 9, maxY = -9, minX = 9, maxX = -9
    for (const p of pts) { const v = p.clone().project(cam); minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y); minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x) }
    return { minY, maxY, minX, maxX }
  }
  const M = spec.margin
  // 화면 아래쪽 카메라 컨트롤이 가리는 높이(px). 가로로 넓은 화면은 모서리가 비어 있어 필요 없다.
  const inset = aspect < 1.8 ? (2 * (opts.insetBottomPx ?? 0)) / Math.max(1, h) : 0
  const focus = !!(opts.focus && opts.focus.length)
  let tz = focus ? pts.reduce((a, p) => a + p.z, 0) / pts.length : 0.1, tx = 0, d = 20
  for (let iter = 0; iter < 3; iter++) {
    let lo = 6, hi = 220
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2
      const bd = bounds(mid, tz, tx)
      if (Math.max(Math.abs(bd.minX), Math.abs(bd.maxX)) <= M && bd.minY >= -M + inset && bd.maxY <= M) hi = mid; else lo = mid
    }
    d = hi
    const bd = bounds(d, tz, tx)
    tz += ((bd.minY + bd.maxY) * 0.5 - inset * 0.5) * -1.3
    tz = Math.max(-4, Math.min(4, tz))
    if (focus) { tx += (bd.minX + bd.maxX) * 0.5 * 0.9; tx = Math.max(-4, Math.min(4, tx)) }
  }
  const zoom = Math.max(spec.zoomInMin, Math.min(spec.zoomOutMax, opts.zoom || 1))
  d *= zoom
  place(d, tz, tx)
  const tanV = Math.tan((cam.fov * Math.PI) / 360)
  return { hw: Math.min(8, d * tanV * aspect * 0.98), handW: Math.min(7.2, Math.max(4.2, roiHW * 2 - 2.4)), roiHW, portrait, d, pitchDeg: portrait ? spec.pitchPortraitDeg : spec.pitchLandscapeDeg }
}

/** 월드 좌표 → 캔버스 픽셀 */
export function projectTo(gr, x, y, z) {
  const v = new gr.THREE.Vector3(x, y, z).project(gr.camera)
  return { x: Math.round(((v.x + 1) / 2) * gr.size.w), y: Math.round(((1 - v.y) / 2) * gr.size.h) }
}

/**
 * 딜러 쪽 소품: 칩 트레이(딜러 칩 6종 스택), 카드 슈, 폐기 트레이.
 * 블랙잭 계열 테이블(딜러 있는 테이블)에서 공통으로 쓴다.
 * @returns {{shoe:{x:number,z:number}, rackZ:number, discard:{x:number,z:number}}}
 */
export function buildDealerProps(gr, chipKit, goldMat, { rackZ = -3.62, shoe = { x: 5.0, z: -3.3 } } = {}) {
  const { THREE } = gr
  const scene = gr.scene
  const shadows = !!gr.q.shadows
  const dark = gr.track(new THREE.MeshStandardMaterial({ color: 0x120c0a, roughness: 0.5, metalness: 0.2 }))
  const tray = new THREE.Mesh(gr.track(new THREE.BoxGeometry(6.6, 0.16, 1.2)), dark)
  tray.position.set(0, 0.08, rackZ); tray.receiveShadow = shadows; scene.add(tray)
  const lip = new THREE.Mesh(gr.track(new THREE.BoxGeometry(6.7, 0.05, 0.06)), goldMat)
  lip.position.set(0, 0.17, rackZ + 0.62); scene.add(lip)
  const values = [100, 500, 1000, 5000, 25000, 100000]
  values.forEach((v, i) => {
    const st = chipKit.makeStack(v, 6 + ((i * 3) % 5))
    st.position.set(-2.5 + i, 0.16, rackZ); scene.add(st)
  })
  const shoeG = new THREE.Group()
  const body = new THREE.Mesh(gr.track(new THREE.BoxGeometry(1.5, 0.7, 2.0)), dark); body.castShadow = shadows; shoeG.add(body)
  const top = new THREE.Mesh(gr.track(new THREE.BoxGeometry(1.2, 0.05, 1.6)), goldMat); top.position.y = 0.38; shoeG.add(top)
  const deckMat = gr.track(new THREE.MeshStandardMaterial({ color: 0xf4eedc, roughness: 0.7 }))
  const deck = new THREE.Mesh(gr.track(new THREE.BoxGeometry(1.0, 0.34, 1.4)), deckMat); deck.position.set(0, 0.22, 0); shoeG.add(deck)
  shoeG.position.set(shoe.x, 0.35, shoe.z); shoeG.rotation.y = -0.15
  scene.add(shoeG)
  const discard = new THREE.Mesh(gr.track(new THREE.BoxGeometry(1.5, 0.2, 2.0)), dark)
  discard.position.set(-shoe.x, 0.1, shoe.z); discard.receiveShadow = shadows
  scene.add(discard)
  return { shoe, rackZ, discard: { x: -shoe.x, z: shoe.z } }
}

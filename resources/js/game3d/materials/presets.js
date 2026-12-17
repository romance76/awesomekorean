/**
 * materials/presets — 카지노 PBR 머티리얼 프리셋 (펠트/가죽/황동/나무/카드 종이)
 * 외부 텍스처 파일 없이 캔버스로 범프(bump)맵을 생성한다. 해상도는 품질 티어에 맞춰 조절.
 */
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c }

/** 펠트 섬유 범프: 미세 노이즈 */
export function makeFeltBump(size = 512) {
  const c = canvas(size, size); const x = c.getContext('2d')
  const img = x.createImageData(size, size)
  let seed = 3
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < img.data.length; i += 4) { const v = 110 + rnd() * 70; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255 }
  x.putImageData(img, 0, 0)
  return c
}

/** 가죽 범프: 잔주름 + 스티칭 라인 */
export function makeLeatherBump(size = 512) {
  const c = canvas(size, size); const x = c.getContext('2d')
  x.fillStyle = '#808080'; x.fillRect(0, 0, size, size)
  let seed = 9
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < 1800; i++) {
    const v = 90 + rnd() * 80
    x.fillStyle = `rgba(${v},${v},${v},0.5)`
    x.beginPath(); x.arc(rnd() * size, rnd() * size, 1 + rnd() * 3, 0, Math.PI * 2); x.fill()
  }
  x.strokeStyle = 'rgba(30,30,30,0.9)'; x.lineWidth = 3; x.setLineDash([10, 8])
  x.beginPath(); x.moveTo(0, size * 0.5); x.lineTo(size, size * 0.5); x.stroke()
  return c
}

/** @returns 머티리얼/텍스처 세트 — 모든 리소스는 gr.track 으로 등록되어 dispose 시 정리됨 */
export function createMaterialSet(gr) {
  const { THREE } = gr
  const res = gr.tier === 'low' ? 256 : 512
  const tex = (c, rep = 1) => {
    const t = gr.track(new THREE.CanvasTexture(c)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); return t
  }
  const feltBump = tex(makeFeltBump(res), 6)
  const leatherBump = tex(makeLeatherBump(res), 2)
  return {
    feltBump, leatherBump,
    leather: gr.track(new THREE.MeshStandardMaterial({ color: 0x1a0f0c, roughness: 0.5, metalness: 0.05, bumpMap: leatherBump, bumpScale: 0.6 })),
    brass: gr.track(new THREE.MeshStandardMaterial({ color: 0xbf9638, roughness: 0.56, metalness: 0.9 })),
    /** 펠트는 호출 측 캔버스 텍스처(map)를 받아 만든다 */
    felt: (map) => gr.track(new THREE.MeshStandardMaterial({ map, roughness: 0.95, metalness: 0, bumpMap: feltBump, bumpScale: 0.35 })),
    dark: gr.track(new THREE.MeshStandardMaterial({ color: 0x120c0a, roughness: 0.5, metalness: 0.2 })),
  }
}

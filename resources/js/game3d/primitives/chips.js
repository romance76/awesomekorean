/**
 * 3D 칩 프리미티브 (게임 비종속). 지름 0.8, 두께 0.095.
 * 면값은 CHIP_VALUES(100/500/1K/5K/25K/100K). 가상 칩 표시용이며 어떤 지갑과도 연결되지 않는다.
 */
import { makeChipTop, makeChipSide, CHIP_VALUES } from './canvasArt.js'

export const CHIP = { r: 0.4, h: 0.095 }

/** amount 를 큰 면값부터 그리디로 분해. 면값별 최대 표시 개수(cap)를 넘으면 잘라낸다(표시용). */
export function decompose(amount, cap = 14) {
  let rest = Math.max(0, Math.floor(amount))
  const out = []
  for (const v of CHIP_VALUES) {
    const n = Math.floor(rest / v)
    if (n > 0) { out.push({ value: v, count: Math.min(n, cap), real: n }); rest -= n * v }
  }
  return out
}

export function createChipKit(gr) {
  const THREE = gr.THREE
  const geometry = gr.track(new THREE.CylinderGeometry(CHIP.r, CHIP.r, CHIP.h, 40, 1))
  const mats = new Map()
  const shadows = !!gr.q.shadows

  function materialsFor(value) {
    if (mats.has(value)) return mats.get(value)
    const top = gr.track(new THREE.CanvasTexture(makeChipTop(value, 256)))
    top.colorSpace = THREE.SRGBColorSpace
    const side = gr.track(new THREE.CanvasTexture(makeChipSide(value, 256)))
    side.colorSpace = THREE.SRGBColorSpace
    side.wrapS = THREE.RepeatWrapping
    const m = [
      gr.track(new THREE.MeshStandardMaterial({ map: side, roughness: 0.58, metalness: 0.03 })),
      gr.track(new THREE.MeshStandardMaterial({ map: top, roughness: 0.55, metalness: 0.03 })),
      gr.track(new THREE.MeshStandardMaterial({ map: top, roughness: 0.55, metalness: 0.03 })),
    ]
    mats.set(value, m)
    return m
  }

  return {
    geometry,
    materialsFor,
    makeChip(value) {
      const mesh = new THREE.Mesh(geometry, materialsFor(value))
      mesh.castShadow = shadows
      mesh.receiveShadow = shadows
      mesh.userData.value = value
      return mesh
    },
    /** 면값 하나의 스택. 맨 아래 칩 윗면이 y=0 이 아니라 칩 두께 절반 위가 되도록 쌓는다. */
    makeStack(value, count) {
      const g = new THREE.Group()
      for (let i = 0; i < count; i++) {
        const c = this.makeChip(value)
        c.position.y = CHIP.h / 2 + i * (CHIP.h + 0.004)
        c.rotation.y = ((i * 37) % 11) * 0.3
        g.add(c)
      }
      g.userData = { value, count }
      return g
    },
  }
}

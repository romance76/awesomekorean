/**
 * 외부 이미지·폰트 파일 없이 캔버스(2D)로 직접 그리는 카드/칩/펠트 아트.
 * 모든 그림은 이 저장소에서 새로 작성한 오리지널 도형이다 (제3자 자산·라이선스 없음).
 * 글자는 시스템 serif/sans 폴백 스택만 사용한다.
 */
export const RED = '#bd1230'
export const BLACK = '#15171d'
const SERIF = '"Playfair Display","Didot","Bodoni 72","Georgia","Times New Roman",serif'
const SANS_BOLD = '"Helvetica Neue","Arial Black","Segoe UI","Noto Sans KR",system-ui,sans-serif'
const SANS = '"Helvetica Neue","Segoe UI","Noto Sans KR",system-ui,sans-serif'

export const isRed = (suit) => suit === '♥' || suit === '♦'

function canvas(w, h) {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  return c
}

/** (0,0)을 중심으로 크기 s 의 무늬 하나를 그린다 */
export function drawSuit(ctx, suit, s, fill) {
  ctx.fillStyle = fill
  ctx.beginPath()
  if (suit === '♥') {
    ctx.moveTo(0, s * 0.44)
    ctx.bezierCurveTo(-s * 0.66, -s * 0.02, -s * 0.52, -s * 0.52, 0, -s * 0.2)
    ctx.bezierCurveTo(s * 0.52, -s * 0.52, s * 0.66, -s * 0.02, 0, s * 0.44)
    ctx.fill()
  } else if (suit === '♦') {
    ctx.moveTo(0, -s * 0.52); ctx.lineTo(s * 0.38, 0); ctx.lineTo(0, s * 0.52); ctx.lineTo(-s * 0.38, 0)
    ctx.closePath(); ctx.fill()
  } else if (suit === '♠') {
    ctx.moveTo(0, -s * 0.46)
    ctx.bezierCurveTo(-s * 0.66, s * 0.02, -s * 0.52, s * 0.5, 0, s * 0.2)
    ctx.bezierCurveTo(s * 0.52, s * 0.5, s * 0.66, s * 0.02, 0, -s * 0.46)
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(0, s * 0.12); ctx.lineTo(s * 0.17, s * 0.52); ctx.lineTo(-s * 0.17, s * 0.52); ctx.closePath(); ctx.fill()
  } else { // ♣
    const r = s * 0.2
    ctx.arc(0, -s * 0.22, r, 0, Math.PI * 2); ctx.fill()
    ctx.beginPath(); ctx.arc(-s * 0.23, s * 0.1, r, 0, Math.PI * 2); ctx.fill()
    ctx.beginPath(); ctx.arc(s * 0.23, s * 0.1, r, 0, Math.PI * 2); ctx.fill()
    ctx.beginPath()
    ctx.moveTo(0, -s * 0.05); ctx.lineTo(s * 0.14, s * 0.12); ctx.lineTo(s * 0.17, s * 0.52); ctx.lineTo(-s * 0.17, s * 0.52); ctx.lineTo(-s * 0.14, s * 0.12); ctx.closePath(); ctx.fill()
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath()
}

const PIPS = {
  A: [[0, 0]],
  2: [[0, -1], [0, 1]],
  3: [[0, -1], [0, 0], [0, 1]],
  4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
  7: [[-1, -1], [1, -1], [0, -0.5], [-1, 0], [1, 0], [-1, 1], [1, 1]],
  8: [[-1, -1], [1, -1], [0, -0.5], [-1, 0], [1, 0], [0, 0.5], [-1, 1], [1, 1]],
  9: [[-1, -1], [1, -1], [-1, -1 / 3], [1, -1 / 3], [0, 0], [-1, 1 / 3], [1, 1 / 3], [-1, 1], [1, 1]],
  10: [[-1, -1], [1, -1], [0, -2 / 3], [-1, -1 / 3], [1, -1 / 3], [-1, 1 / 3], [1, 1 / 3], [0, 2 / 3], [-1, 1], [1, 1]],
}

/** 카드 앞면. 폭 w px, 높이 w*1.4 px */
export function makeCardFace(card, w = 384) {
  const h = Math.round(w * 1.4)
  const c = canvas(w, h)
  const ctx = c.getContext('2d')
  const col = isRed(card.suit) ? RED : BLACK
  const r = w * 0.07

  // 바탕: 상아색 + 은은한 안쪽 음영
  roundRect(ctx, 0, 0, w, h, r)
  const bg = ctx.createLinearGradient(0, 0, w, h)
  bg.addColorStop(0, '#fbf8ee'); bg.addColorStop(1, '#eee6d2') // 순백 대신 약간 따뜻한 종이색(눈부심 감소, 잉크 대비는 16:1 이상)
  ctx.fillStyle = bg; ctx.fill()
  ctx.save(); roundRect(ctx, 0, 0, w, h, r); ctx.clip()
  ctx.strokeStyle = 'rgba(70,55,30,0.55)'; ctx.lineWidth = w * 0.022
  roundRect(ctx, w * 0.012, w * 0.012, w - w * 0.024, h - w * 0.024, r); ctx.stroke()
  ctx.restore()

  const rank = card.rank
  // 모서리 인덱스 (좌상단 + 180° 회전한 우하단)
  const corner = () => {
    ctx.fillStyle = col
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    // 모서리 인덱스: 카드가 겹쳐져도 보이도록 크게(폭의 ~30%) + 굵은 산세리프 계열
    ctx.font = `800 ${rank === '10' ? w * 0.2 : w * 0.25}px ${SANS_BOLD}`
    ctx.fillText(rank, 0, 0)
    ctx.save(); ctx.translate(0, w * 0.215); drawSuit(ctx, card.suit, w * 0.16, col); ctx.restore()
  }
  // 모서리 인덱스는 카드 가장자리에서 충분히 안쪽으로(좌우 여백 ≥ 폭의 8%, 위 여백 ≥ 높이의 6%) — 테두리에 붙어 보이지 않게.
  // 가운데 무늬 영역(x 0.30~0.70w)과도 겹치지 않는다.
  ctx.save(); ctx.translate(w * 0.19, h * 0.125); corner(); ctx.restore()
  ctx.save(); ctx.translate(w - w * 0.19, h - h * 0.125); ctx.rotate(Math.PI); corner(); ctx.restore()

  const face = rank === 'J' || rank === 'Q' || rank === 'K'
  if (face) {
    // 금색 액자 + 큰 글자 + 양끝 무늬
    const fx = w * 0.33, fy = h * 0.15, fw = w * 0.34, fh = h * 0.70
    const gold = ctx.createLinearGradient(fx, fy, fx + fw, fy + fh)
    gold.addColorStop(0, '#e9c46a'); gold.addColorStop(0.5, '#a9791c'); gold.addColorStop(1, '#f1d98a')
    ctx.lineWidth = w * 0.022; ctx.strokeStyle = gold
    roundRect(ctx, fx, fy, fw, fh, w * 0.04); ctx.stroke()
    ctx.lineWidth = w * 0.006
    roundRect(ctx, fx + w * 0.022, fy + w * 0.022, fw - w * 0.044, fh - w * 0.044, w * 0.03); ctx.stroke()
    const tint = ctx.createLinearGradient(fx, fy, fx, fy + fh)
    tint.addColorStop(0, isRed(card.suit) ? 'rgba(189,18,48,0.08)' : 'rgba(21,23,29,0.07)')
    tint.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = tint; roundRect(ctx, fx, fy, fw, fh, w * 0.04); ctx.fill()
    ctx.save(); ctx.translate(w / 2, h * 0.5)
    ctx.fillStyle = col; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    ctx.font = `700 ${w * 0.30}px ${SERIF}`
    ctx.fillText(rank, 0, h * 0.005)
    ctx.restore()
    ctx.save(); ctx.translate(w / 2, h * 0.265); drawSuit(ctx, card.suit, w * 0.13, col); ctx.restore()
    ctx.save(); ctx.translate(w / 2, h * 0.735); ctx.rotate(Math.PI); drawSuit(ctx, card.suit, w * 0.13, col); ctx.restore()
    // 작은 왕관/별 장식(글자별 구분)
    ctx.save(); ctx.translate(w / 2, h * 0.19); ctx.fillStyle = gold
    if (rank === 'K') { ctx.beginPath(); ctx.moveTo(-w * .07, w * .03); ctx.lineTo(-w * .07, -w * .03); ctx.lineTo(-w * .035, 0); ctx.lineTo(0, -w * .05); ctx.lineTo(w * .035, 0); ctx.lineTo(w * .07, -w * .03); ctx.lineTo(w * .07, w * .03); ctx.closePath(); ctx.fill() }
    else if (rank === 'Q') { ctx.beginPath(); for (let i = 0; i < 10; i++) { const a = (i * Math.PI) / 5 - Math.PI / 2; const rr = i % 2 ? w * .022 : w * .05; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) } ctx.closePath(); ctx.fill() }
    else { ctx.beginPath(); ctx.moveTo(0, -w * .05); ctx.lineTo(w * .045, 0); ctx.lineTo(0, w * .05); ctx.lineTo(-w * .045, 0); ctx.closePath(); ctx.fill() }
    ctx.restore()
  } else if (rank === 'A') {
    ctx.save(); ctx.translate(w / 2, h / 2)
    drawSuit(ctx, card.suit, w * 0.46, col)
    ctx.restore()
  } else {
    const pips = PIPS[rank] || []
    const px = w * 0.175, py = h * 0.275, ps = w * 0.15
    for (const [gx, gy] of pips) {
      ctx.save(); ctx.translate(w / 2 + gx * px, h / 2 + gy * py)
      if (gy > 0) ctx.rotate(Math.PI)
      drawSuit(ctx, card.suit, ps, col); ctx.restore()
    }
  }
  return c
}

/** 카드 뒷면 — 에메랄드 + 금색 격자 + 중앙 메달리온 */
export function makeCardBack(w = 384) {
  const h = Math.round(w * 1.4)
  const c = canvas(w, h)
  const ctx = c.getContext('2d')
  const r = w * 0.07
  roundRect(ctx, 0, 0, w, h, r)
  ctx.fillStyle = '#f6f0df'; ctx.fill()
  const m = w * 0.055
  ctx.save(); roundRect(ctx, m, m, w - 2 * m, h - 2 * m, r * 0.7); ctx.clip()
  const bg = ctx.createLinearGradient(0, 0, w, h)
  bg.addColorStop(0, '#0b5a46'); bg.addColorStop(1, '#063326')
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h)
  ctx.strokeStyle = 'rgba(233,196,106,0.55)'; ctx.lineWidth = w * 0.006
  const step = w * 0.1
  for (let i = -h; i < w + h; i += step) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + h, h); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(i, h); ctx.lineTo(i + h, 0); ctx.stroke()
  }
  ctx.restore()
  ctx.strokeStyle = '#e9c46a'; ctx.lineWidth = w * 0.012
  roundRect(ctx, m, m, w - 2 * m, h - 2 * m, r * 0.7); ctx.stroke()
  // 중앙 메달리온
  ctx.save(); ctx.translate(w / 2, h / 2)
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, w * 0.26)
  g.addColorStop(0, '#0f7a5e'); g.addColorStop(1, '#063326')
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, w * 0.26, 0, Math.PI * 2); ctx.fill()
  ctx.strokeStyle = '#e9c46a'; ctx.lineWidth = w * 0.014; ctx.stroke()
  ctx.beginPath(); ctx.arc(0, 0, w * 0.22, 0, Math.PI * 2); ctx.lineWidth = w * 0.004; ctx.stroke()
  ctx.fillStyle = '#e9c46a'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.font = `700 ${w * 0.2}px ${SERIF}`; ctx.fillText('AK', 0, w * 0.005)
  ctx.restore()
  return c
}

/** 카드 옆면/모서리용 단색 (재질 색으로 처리하므로 텍스처 불필요) */

/* ───────────── 칩 ───────────── */
export const CHIP_STYLES = {
  100:    { base: '#dcd7c8', accent: '#27408b', ink: '#27408b', label: '100' },
  500:    { base: '#b3122b', accent: '#f4f0e6', ink: '#f4f0e6', label: '500' },
  1000:   { base: '#1b4fa8', accent: '#f4f0e6', ink: '#f4f0e6', label: '1K' },
  5000:   { base: '#16171b', accent: '#e9c46a', ink: '#e9c46a', label: '5K' },
  25000:  { base: '#5a1f8a', accent: '#e9c46a', ink: '#f4f0e6', label: '25K' },
  100000: { base: '#a9791c', accent: '#16171b', ink: '#16171b', label: '100K' },
}
export const CHIP_VALUES = [100000, 25000, 5000, 1000, 500, 100]

export function makeChipTop(value, size = 256) {
  const st = CHIP_STYLES[value]
  const c = canvas(size, size)
  const ctx = c.getContext('2d')
  const R = size / 2
  ctx.translate(R, R)
  ctx.fillStyle = st.base; ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill()
  // 가장자리 줄무늬 (8분할)
  ctx.fillStyle = st.accent
  for (let i = 0; i < 8; i++) {
    ctx.save(); ctx.rotate((i * Math.PI) / 4)
    ctx.beginPath(); ctx.arc(0, 0, R, -0.17, 0.17); ctx.arc(0, 0, R * 0.8, 0.17, -0.17, true); ctx.closePath(); ctx.fill()
    ctx.restore()
  }
  ctx.strokeStyle = st.accent; ctx.lineWidth = size * 0.012
  ctx.beginPath(); ctx.arc(0, 0, R * 0.72, 0, Math.PI * 2); ctx.stroke()
  ctx.beginPath(); ctx.arc(0, 0, R * 0.58, 0, Math.PI * 2); ctx.lineWidth = size * 0.006; ctx.stroke()
  const inner = ctx.createRadialGradient(0, -R * 0.2, 0, 0, 0, R * 0.58)
  inner.addColorStop(0, 'rgba(255,255,255,0.18)'); inner.addColorStop(1, 'rgba(0,0,0,0.12)')
  ctx.fillStyle = inner; ctx.beginPath(); ctx.arc(0, 0, R * 0.58, 0, Math.PI * 2); ctx.fill()
  ctx.fillStyle = st.ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.font = `800 ${size * (st.label.length > 3 ? 0.17 : 0.22)}px ${SANS}`
  ctx.fillText(st.label, 0, size * 0.01)
  return c
}

export function makeChipSide(value, size = 256) {
  const st = CHIP_STYLES[value]
  const c = canvas(size, 32)
  const ctx = c.getContext('2d')
  ctx.fillStyle = st.base; ctx.fillRect(0, 0, size, 32)
  ctx.fillStyle = st.accent
  const n = 8
  for (let i = 0; i < n; i++) ctx.fillRect((i * size) / n + size / n * 0.18, 4, size / n * 0.4, 24)
  return c
}

/* ───────────── 펠트 / 바닥 / 나무 ───────────── */
export function makeFeltTexture(w = 2048, h = 1100, worldW = 16, worldD = 8.8, betPos = { x: 0, z: 2.5, r: 0.95 }, zMin = -4.4) {
  const c = canvas(w, h)
  const ctx = c.getContext('2d')
  // 월드 좌표 → 캔버스 (x∈[-8,8], z∈[zMin, zMin+worldD], 딜러(-z)가 위)
  const X = (x) => ((x + worldW / 2) / worldW) * w
  const Z = (z) => ((z - zMin) / worldD) * h
  const S = w / worldW // 월드 1 = S px

  const base = ctx.createRadialGradient(w / 2, h * 0.5, h * 0.1, w / 2, h * 0.5, w * 0.62)
  base.addColorStop(0, '#0b6249'); base.addColorStop(0.6, '#08503a'); base.addColorStop(1, '#042e21')
  ctx.fillStyle = base; ctx.fillRect(0, 0, w, h)
  // 펠트 섬유 노이즈
  const img = ctx.getImageData(0, 0, w, h)
  const d = img.data
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * 16
    d[i] += n * 0.5; d[i + 1] += n; d[i + 2] += n * 0.7
  }
  ctx.putImageData(img, 0, 0)

  ctx.strokeStyle = 'rgba(233,196,106,0.85)'; ctx.fillStyle = 'rgba(233,196,106,0.85)'
  ctx.lineWidth = S * 0.035
  // 베팅 서클
  ctx.beginPath(); ctx.arc(X(betPos.x), Z(betPos.z), betPos.r * S, 0, Math.PI * 2); ctx.stroke()
  ctx.lineWidth = S * 0.012
  ctx.beginPath(); ctx.arc(X(betPos.x), Z(betPos.z), betPos.r * S * 0.86, 0, Math.PI * 2); ctx.stroke()
  ctx.font = `700 ${S * 0.22}px ${SANS}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.fillText('BET', X(betPos.x), Z(betPos.z))

  // 곡선 문구 (플레이어 쪽 큰 호)
  const arcText = (text, cx, cz, radius, startAng, endAng, size, flip = false) => {
    ctx.save(); ctx.font = `700 ${size}px ${SERIF}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    const n = text.length
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0.5 : i / (n - 1)
      const a = startAng + (endAng - startAng) * t
      ctx.save(); ctx.translate(X(cx) + Math.cos(a) * radius * S, Z(cz) + Math.sin(a) * radius * S)
      ctx.rotate(a + (flip ? -Math.PI / 2 : Math.PI / 2)); ctx.fillText(text[i], 0, 0); ctx.restore()
    }
    ctx.restore()
  }
  ctx.fillStyle = 'rgba(244,236,208,0.88)'
  arcText('BLACKJACK PAYS 3 TO 2', 0, -7.4, 9, Math.PI * 0.5 + 0.31, Math.PI * 0.5 - 0.31, S * 0.27, true)
  ctx.fillStyle = 'rgba(233,196,106,0.8)'
  ctx.font = `600 ${S * 0.17}px ${SERIF}`; ctx.textAlign = 'center'
  ctx.fillText('DEALER MUST HIT ON 16 AND STAND ON ALL 17', X(0), Z(-0.95))
  ctx.font = `600 ${S * 0.14}px ${SANS}`; ctx.fillStyle = 'rgba(244,236,208,0.55)'

  // 얇은 금색 안쪽 라인
  ctx.strokeStyle = 'rgba(233,196,106,0.35)'; ctx.lineWidth = S * 0.012
  ctx.beginPath(); ctx.moveTo(X(-7.6), Z(-4.1)); ctx.lineTo(X(7.6), Z(-4.1)); ctx.stroke()
  return c
}

export function makeWoodTexture(w = 512, h = 256) {
  const c = canvas(w, h)
  const ctx = c.getContext('2d')
  const g = ctx.createLinearGradient(0, 0, 0, h)
  g.addColorStop(0, '#3a2112'); g.addColorStop(1, '#24130a')
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h)
  let seed = 11
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < 90; i++) {
    ctx.strokeStyle = `rgba(${90 + rnd() * 40},${50 + rnd() * 25},${25 + rnd() * 15},${0.1 + rnd() * 0.18})`
    ctx.lineWidth = 1 + rnd() * 2
    const y = rnd() * h
    ctx.beginPath(); ctx.moveTo(0, y)
    ctx.bezierCurveTo(w * 0.3, y + (rnd() - 0.5) * 14, w * 0.7, y + (rnd() - 0.5) * 14, w, y + (rnd() - 0.5) * 8)
    ctx.stroke()
  }
  return c
}

export function makeFloorTexture(s = 512) {
  const c = canvas(s, s)
  const ctx = c.getContext('2d')
  const g = ctx.createRadialGradient(s / 2, s / 2, s * 0.05, s / 2, s / 2, s * 0.5)
  g.addColorStop(0, '#2a1a16'); g.addColorStop(0.55, '#140d0c'); g.addColorStop(1, '#050304')
  ctx.fillStyle = g; ctx.fillRect(0, 0, s, s)
  return c
}

export function makeSparkTexture(s = 64) {
  const c = canvas(s, s)
  const ctx = c.getContext('2d')
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2)
  g.addColorStop(0, 'rgba(255,240,190,1)'); g.addColorStop(0.35, 'rgba(255,205,90,0.7)'); g.addColorStop(1, 'rgba(255,190,60,0)')
  ctx.fillStyle = g; ctx.fillRect(0, 0, s, s)
  return c
}

/**
 * 홀덤 테이블 펠트: 커뮤니티 카드 자리표시 + 팟 영역 + 베팅 영역 + 문구. 좌표계는 makeFeltTexture 와 동일(월드 x∈[-8,8], z∈[zMin, zMin+worldD]).
 * lay = { card:{w,h}, com:{spacing,z}, pot:{x,z}, bets:[{x,z}], title:{z} } — 장면(HoldemScene)의 배치 상수와 같은 값을 넘긴다.
 */
export function makeHoldemFelt(lay, w = 2048, h = 1100, worldW = 16, worldD = 8.8, zMin = -4.4) {
  const c = canvas(w, h)
  const ctx = c.getContext('2d')
  const X = (x) => ((x + worldW / 2) / worldW) * w
  const Z = (z) => ((z - zMin) / worldD) * h
  const S = w / worldW
  const base = ctx.createRadialGradient(w / 2, h * 0.5, h * 0.1, w / 2, h * 0.5, w * 0.62)
  base.addColorStop(0, '#0b6249'); base.addColorStop(0.6, '#08503a'); base.addColorStop(1, '#042e21')
  ctx.fillStyle = base; ctx.fillRect(0, 0, w, h)
  const img = ctx.getImageData(0, 0, w, h)
  const d = img.data
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < d.length; i += 4) { const n = (rnd() - 0.5) * 16; d[i] += n * 0.5; d[i + 1] += n; d[i + 2] += n * 0.7 }
  ctx.putImageData(img, 0, 0)
  const L = lay || { card: { w: 1.4, h: 1.96 }, com: { spacing: 1.65, z: -0.5 }, pot: { x: 5.7, z: -0.5 }, bets: [{ x: 3.5, z: -2.55 }, { x: 3.5, z: 1.95 }], title: { z: 1.05 } }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  // 커뮤니티 카드 자리표시 5칸 (카드와 같은 크기·간격)
  ctx.lineWidth = S * 0.018; ctx.strokeStyle = 'rgba(233,196,106,0.4)'
  for (let i = 0; i < 5; i++) {
    const cx = X((i - 2) * L.com.spacing), cz = Z(L.com.z), cw = L.card.w * S, ch = L.card.h * S
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(cx - cw / 2, cz - ch / 2, cw, ch, S * 0.1) : ctx.rect(cx - cw / 2, cz - ch / 2, cw, ch); ctx.stroke()
  }
  // 팟 영역: 굵은 이중 링 (칩 줄·베팅 영역과 구분)
  ctx.strokeStyle = 'rgba(233,196,106,0.85)'; ctx.lineWidth = S * 0.04
  ctx.beginPath(); ctx.arc(X(L.pot.x), Z(L.pot.z), S * 1.05, 0, Math.PI * 2); ctx.stroke()
  ctx.lineWidth = S * 0.014
  ctx.beginPath(); ctx.arc(X(L.pot.x), Z(L.pot.z), S * 0.9, 0, Math.PI * 2); ctx.stroke()
  // 베팅 영역: 점선 링 (팟과 다른 모양)
  ctx.strokeStyle = 'rgba(244,236,208,0.55)'; ctx.lineWidth = S * 0.022; ctx.setLineDash([S * 0.1, S * 0.08])
  for (const b of L.bets) { ctx.beginPath(); ctx.arc(X(b.x), Z(b.z), S * 0.72, 0, Math.PI * 2); ctx.stroke() }
  ctx.setLineDash([])
  ctx.fillStyle = 'rgba(244,236,208,0.6)'; ctx.font = `700 ${S * 0.14}px ${SANS}`
  for (const b of L.bets) ctx.fillText('BET', X(b.x), Z(b.z))
  ctx.fillStyle = 'rgba(244,236,208,0.5)'
  ctx.font = `700 ${S * 0.26}px ${SERIF}`
  ctx.fillText("TEXAS HOLD'EM", X(0), Z(L.title.z))
  return c
}

/** 블랙잭 N좌석 테이블 펠트: 문구만 (좌석별 베팅 링은 3D 링으로 레이아웃에 따라 그린다) */
export function makeBlackjackTableFelt(w = 2048, h = 1100, worldW = 16, worldD = 8.8, zMin = -4.4) {
  const c = canvas(w, h)
  const ctx = c.getContext('2d')
  const X = (x) => ((x + worldW / 2) / worldW) * w
  const Z = (z) => ((z - zMin) / worldD) * h
  const S = w / worldW
  const base = ctx.createRadialGradient(w / 2, h * 0.5, h * 0.1, w / 2, h * 0.5, w * 0.62)
  base.addColorStop(0, '#0b6249'); base.addColorStop(0.6, '#08503a'); base.addColorStop(1, '#042e21')
  ctx.fillStyle = base; ctx.fillRect(0, 0, w, h)
  const img = ctx.getImageData(0, 0, w, h)
  const d = img.data
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < d.length; i += 4) { const n = (rnd() - 0.5) * 16; d[i] += n * 0.5; d[i + 1] += n; d[i + 2] += n * 0.7 }
  ctx.putImageData(img, 0, 0)
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  // 딜러 손패(-3.2..-1.2)와 좌석 베팅 링(z>-0.4) 사이의 좁은 띠에 두 줄만 둔다
  ctx.fillStyle = 'rgba(244,236,208,0.85)'; ctx.font = `700 ${S * 0.2}px ${SERIF}`
  ctx.fillText('BLACKJACK PAYS 3 TO 2', X(0), Z(-0.98))
  ctx.fillStyle = 'rgba(233,196,106,0.85)'; ctx.font = `600 ${S * 0.125}px ${SERIF}`
  ctx.fillText('DEALER MUST HIT ON 16 AND STAND ON ALL 17', X(0), Z(-0.68))
  return c
}

/**
 * 홀덤 타원 테이블 펠트 (Phase D): 스포트라이트처럼 가운데가 밝은 에메랄드, 안쪽 금색 경주로 라인, 커뮤니티 카드 5칸, 팟 링, 좌석 베팅 자리, 로고.
 * 좌표계: x∈[-a,a], z∈[-b,b] 가 캔버스 전체(tableKit.buildOvalTable 과 같은 UV).
 * lay = { a, b, n, card:{w,h}, com:{spacing,z}, pot:{x,z}, bets:[{x,z}] }
 */
export function makeHoldemOvalFelt(lay, w = 2048) {
  const { a, b, n } = lay
  const h = Math.round((w * b) / a)
  const c = canvas(w, h)
  const ctx = c.getContext('2d')
  const S = w / (2 * a)
  const X = (x) => (x + a) * S
  const Z = (z) => (z + b) * S
  // 기존 토너먼트 화면과 같은 따뜻한 초록 펠트 (가운데가 밝고 가장자리로 어두워진다)
  const base = ctx.createRadialGradient(w / 2, h * 0.42, h * 0.04, w / 2, h * 0.5, w * 0.58)
  base.addColorStop(0, '#3a9a5a'); base.addColorStop(0.2, '#2d8a4a'); base.addColorStop(0.45, '#1f7038'); base.addColorStop(0.72, '#165a2d'); base.addColorStop(1, '#0f4a24')
  ctx.fillStyle = base; ctx.fillRect(0, 0, w, h)
  const img = ctx.getImageData(0, 0, w, h)
  const d = img.data
  let seed = 11
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < d.length; i += 4) { const k = (rnd() - 0.5) * 10; d[i] += k * 0.5; d[i + 1] += k; d[i + 2] += k * 0.6 }
  ctx.putImageData(img, 0, 0)
  const oval = (sa, sb) => {
    ctx.beginPath()
    const steps = 160
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * Math.PI * 2, co = Math.cos(t), si = Math.sin(t)
      const x = a * sa * Math.sign(co) * Math.pow(Math.abs(co), 2 / n), z = b * sb * Math.sign(si) * Math.pow(Math.abs(si), 2 / n)
      if (i === 0) ctx.moveTo(X(x), Z(z)); else ctx.lineTo(X(x), Z(z))
    }
    ctx.closePath()
  }
  // 펠트 안쪽 얇은 흰색 라인 (기존 테이블의 베팅 라인)
  ctx.strokeStyle = 'rgba(255,255,255,0.20)'; ctx.lineWidth = S * 0.016; oval(0.86, 0.84); ctx.stroke()
  // 커뮤니티 카드 5칸 (카드와 같은 크기·간격): 흐린 흰 점선
  ctx.strokeStyle = 'rgba(255,255,255,0.20)'; ctx.lineWidth = S * 0.016; ctx.setLineDash([S * 0.1, S * 0.07])
  for (let i = 0; i < 5; i++) {
    const cx = X((i - 2) * lay.com.spacing), cz = Z(lay.com.z), cw = lay.card.w * S, ch = lay.card.h * S
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(cx - cw / 2, cz - ch / 2, cw, ch, S * 0.1) : ctx.rect(cx - cw / 2, cz - ch / 2, cw, ch); ctx.stroke()
  }
  ctx.setLineDash([])
  // 팟 영역: 얇은 단일 링
  ctx.strokeStyle = 'rgba(255,255,255,0.24)'; ctx.lineWidth = S * 0.02
  ctx.beginPath(); ctx.arc(X(lay.pot.x), Z(lay.pot.z), S * 0.9, 0, Math.PI * 2); ctx.stroke()
  // 좌석 베팅 자리: 점선 링
  ctx.strokeStyle = 'rgba(255,255,255,0.16)'; ctx.lineWidth = S * 0.016; ctx.setLineDash([S * 0.09, S * 0.07])
  for (const p of lay.bets) { ctx.beginPath(); ctx.arc(X(p.x), Z(p.z), S * 0.5, 0, Math.PI * 2); ctx.stroke() }
  ctx.setLineDash([])
  return c
}


/** 카지노 카펫 바닥: 어두운 와인색 + 다이아몬드 격자 + 테이블 아래 따뜻한 빛 웅덩이. 원형 바닥(CircleGeometry)에 입힌다 */
export function makeCasinoCarpet(s = 1024, tone = 'wine') {
  const navy = tone === 'navy' // 홀덤 9인: 남색 UI 와 어울리는 어두운 남색 바닥
  const c = canvas(s, s)
  const ctx = c.getContext('2d')
  ctx.fillStyle = navy ? '#0a1222' : '#1b0e0e'; ctx.fillRect(0, 0, s, s)
  // 다이아몬드 격자
  ctx.strokeStyle = navy ? 'rgba(110,140,210,0.07)' : 'rgba(214,170,90,0.10)'; ctx.lineWidth = 2
  const step = s / 14
  for (let i = -14; i <= 28; i++) {
    ctx.beginPath(); ctx.moveTo(i * step, 0); ctx.lineTo(i * step + s, s); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(i * step, 0); ctx.lineTo(i * step - s, s); ctx.stroke()
  }
  ctx.fillStyle = navy ? 'rgba(110,140,210,0.04)' : 'rgba(214,170,90,0.05)'
  for (let y = 0; y < 14; y++) for (let x = 0; x < 14; x++) { ctx.beginPath(); ctx.arc((x + 0.5) * step, (y + 0.5) * step, step * 0.09, 0, Math.PI * 2); ctx.fill() }
  // 가운데 따뜻한 빛, 가장자리 어둡게
  const g = ctx.createRadialGradient(s / 2, s / 2, s * 0.08, s / 2, s / 2, s * 0.5)
  if (navy) { g.addColorStop(0, 'rgba(40,80,150,0.5)'); g.addColorStop(0.45, 'rgba(14,28,56,0.35)'); g.addColorStop(1, 'rgba(0,0,0,0.9)') }
  else { g.addColorStop(0, 'rgba(120,60,30,0.55)'); g.addColorStop(0.45, 'rgba(40,18,14,0.35)'); g.addColorStop(1, 'rgba(0,0,0,0.92)') }
  ctx.fillStyle = g; ctx.fillRect(0, 0, s, s)
  return c
}

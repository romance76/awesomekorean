/**
 * SeatLayout — 카지노 테이블 좌석 배치 (순수 수학, three/DOM 의존 없음 → node 에서 단위 테스트 가능)
 *
 * 좌표계(기존 씬과 동일): 테이블 윗면 y=0, +z = 플레이어/카메라 쪽(화면 아래), -z = 딜러 쪽(화면 위), +x = 오른쪽.
 * 각도 θ 는 "화면 아래(+z)" 기준 시계 방향 증가가 아니라 수학적 표현을 단순화하기 위해
 *   x = cx + rx * sin(θ),  z = cz + rz * cos(θ)   (θ=0 → 화면 맨 아래 중앙, θ=±π → 맨 위)
 * 로 정의한다.
 *
 * 좌석 번호(서버 좌석 번호 seat)와 화면 슬롯(slot)은 다르다. 내 좌석이 항상 화면 아래쪽에 오도록
 *   slot = (seat - mySeat + heroSlot + N) % N
 * 로 회전시킨다 (viewSlot / seatOfSlot).
 */

const TAU = Math.PI * 2

/** 프리셋 (값은 현재 테이블 지오메트리 tableKit.FELT 에 맞춘 초기 설계값) */
export const SEAT_PRESETS = {
  // 블랙잭: 딜러는 위쪽 직선, 플레이어 6명은 아래쪽 호
  blackjack6: {
    count: 6, kind: 'arc',
    cx: 0, cz: -1.2, rx: 7.6, rz: 4.4,
    // 카드 +40% 재설계(카메라/가독성 작업): 좌석 간 각도 25°, 바깥 좌석은 조금 안쪽으로 모은다.
    anglesDeg: [-62, -38, -13, 13, 38, 62],
    // 카드/베팅 방향을 "원 중심"이 아니라 멀리 있는 딜러 쪽 한 점(aimZ)으로 맞춰, 바깥 좌석의 베팅 링이 딜러 구역으로
    // 말려 올라가지 않고(광선 수렴 방지) 좌석 열이 거의 평행하게 유지된다.
    aimZ: -8,
    heroSlot: 3,                 // 중앙 오른쪽 (대칭 배치라 정중앙 좌석이 없음)
    heroScale: 1.0, otherScale: 0.85,    // 내 카드(1.4x1.96)가 가장 크고 다른 좌석은 0.85배(1.19x1.67)
    cardsDist: 1.0, betDist: 2.8, stackDist: -0.8, infoDist: -1.75,
    hand: { cards: 3, spacing: 0.46 },   // 절대 간격(월드 단위). 3장 폭 = 1.4 + 2*0.46 = 2.32. 4장 이상은 같은 폭 안에서 더 촘촘히
    portrait: { xScale: 0.64, rzScale: 1.0, cardScale: 0.62, heroScale: 0.95 },
  },
  // 홀덤 9인 타원 테이블(Phase D): 내 자리는 화면 아래 중앙(θ=0), 나머지 8좌석이 시계 방향으로 타원을 따라 배치된다.
  // 위쪽 중앙(θ=180°)은 딜러/덱 자리로 비운다. 좌석 번호 = 슬롯 번호(내 좌석 0 고정).
  holdem9: {
    count: 9, kind: 'oval',
    cx: 0, cz: 0, rx: 6.9, rz: 3.85,
    anglesDeg: [0, 40, 80, 120, 160, -160, -120, -80, -40],
    heroSlot: 0,
    heroScale: 1.0, otherScale: 0.62,
    // 베팅 자리: 커뮤니티 카드 줄(x±4.0)을 가리지 않도록 옆 좌석은 안쪽으로 너무 들어오지 않게(2.1), 내 베팅은 카드 앞 2.65
    cardsDist: 1.0, betDist: 2.1, betDistHero: 2.9, stackDist: -0.9, infoDist: -1.35,
    hand: { cards: 2, spacing: 0.75 },
    portrait: { xScale: 0.8, rzScale: 1.12, cardScale: 0.5, heroScale: 0.9, betDist: 0.1, betDistHero: 2.9 },
  },
  // 홀덤: 8좌석 타원, 위쪽 중앙은 딜러 자리로 비움
  holdem8: {
    count: 8, kind: 'oval',
    cx: 0, cz: 0.15, rx: 6.3, rz: 3.45,
    // 위쪽 중앙(θ=±180°) 사이 간격 80° → 좌우 대칭 ±20,±60,±100,±140
    anglesDeg: [-140, -100, -60, -20, 20, 60, 100, 140],
    heroSlot: 4,                 // -20° 의 오른쪽 = +20° (중앙 오른쪽)
    heroScale: 1.0, otherScale: 0.7,
    cardsDist: 0.95, betDist: 2.3, stackDist: -0.85, infoDist: -1.6,
    hand: { cards: 2, spacing: 0.7 },    // 홀덤: 홀카드 2장 살짝 겹쳐 부채꼴 (절대 간격)
    portrait: { xScale: 0.66, rzScale: 1.05, cardScale: 0.62 },
  },
}

const rad = (d) => (d * Math.PI) / 180

/**
 * @param {'blackjack6'|'holdem8'|object} presetOrSpec
 * @param {{portrait?:boolean}} [opt]
 */
export function createSeatLayout(presetOrSpec, { portrait = false } = {}) {
  const spec = typeof presetOrSpec === 'string' ? SEAT_PRESETS[presetOrSpec] : presetOrSpec
  if (!spec) throw new Error('unknown seat preset: ' + presetOrSpec)
  const N = spec.count
  const xs = portrait ? spec.portrait.xScale : 1
  const rzs = portrait ? spec.portrait.rzScale : 1
  const center = { x: spec.cx, z: spec.cz }

  const slots = spec.anglesDeg.map((deg, slot) => {
    const th = rad(deg)
    const x = spec.cx + spec.rx * xs * Math.sin(th)
    const z = spec.cz + spec.rz * rzs * Math.cos(th)
    // 테이블 중심(딜러/팟 방향)을 향하는 단위 벡터
    const dx = spec.cx - x, dz = (spec.aimZ ?? spec.cz) - z
    const len = Math.hypot(dx, dz) || 1
    const ux = dx / len, uz = dz / len
    // 카드 윗면(로컬 -z)이 중심을 향하도록 하는 y 회전 (확인: 정면 좌석 θ=0 → 0)
    const facing = Math.atan2(-ux, -uz)
    const at = (d) => ({ x: x + ux * d, z: z + uz * d })
    return {
      slot, angleDeg: deg, pos: { x, z }, facing, toCenter: { x: ux, z: uz },
      scale: portrait && slot === spec.heroSlot && spec.portrait.heroScale != null
        ? spec.portrait.heroScale // 세로 화면: 내 카드는 덜 줄이고(가독성), 나머지만 더 줄여 겹침을 피한다
        : (slot === spec.heroSlot ? (spec.heroScale ?? 1) : (spec.otherScale ?? 1)) * (portrait ? (spec.portrait.cardScale ?? 1) : 1),
      anchors: {
        cards: at(spec.cardsDist),
        bet: at(slot === spec.heroSlot && spec.betDistHero != null ? (portrait && spec.portrait.betDistHero != null ? spec.portrait.betDistHero : spec.betDistHero) : (portrait && spec.portrait.betDist != null ? spec.portrait.betDist : spec.betDist)),
        stack: at(spec.stackDist),
        info: at(spec.infoDist),
      },
    }
  })

  const cardScale = portrait ? (spec.portrait.cardScale ?? 1) : 1
  const heroSlot = spec.heroSlot
  const mod = (n) => ((n % N) + N) % N
  return {
    name: typeof presetOrSpec === 'string' ? presetOrSpec : 'custom',
    count: N, portrait, center, heroSlot, slots, spec, cardScale,
    /** 슬롯의 카드 배율 (내 좌석 > 다른 좌석, 세로 화면은 추가 축소) */
    scaleOf(slot) { return slots[slot].scale },
    /** 서버 좌석 번호 → 화면 슬롯 (내 좌석 = heroSlot). mySeat 이 null(관전)이면 번호 그대로 */
    viewSlot(seat, mySeat = null) { return mySeat == null ? mod(seat) : mod(seat - mySeat + heroSlot) },
    /** 화면 슬롯 → 서버 좌석 번호 */
    seatOfSlot(slot, mySeat = null) { return mySeat == null ? mod(slot) : mod(slot + mySeat - heroSlot) },
    /** 서버 좌석 번호의 화면 배치 정보 */
    seat(seat, mySeat = null) { return slots[this.viewSlot(seat, mySeat)] },
    /** 카메라 ROI(관심 영역) 후보 점: 모든 좌석의 카드/베팅/스택/정보 앵커 + 테이블 중심 */
    roiPoints({ y = 0, hudPadPx = 44, hudPadPy = 14 } = {}) {
      const pts = [{ x: center.x, y, z: center.z }]
      for (const s of slots) {
        for (const k of ['cards', 'bet', 'stack']) pts.push({ x: s.anchors[k].x, y, z: s.anchors[k].z })
        // HUD 라벨은 픽셀 크기가 고정이므로 월드 폭이 아니라 화면 픽셀 여백(padPx/padPy)으로 표현한다
        const i = s.anchors.info
        pts.push({ x: i.x, y, z: i.z, padPx: hudPadPx, padPy: hudPadPy })
      }
      return pts
    },
    /** 좌석의 손패(카드 n장)가 차지하는 회전 사각형(월드 xz 4 꼭짓점) — 겹침 검사/HUD 배치용 */
    handFootprint(slot, { cards = spec.hand.cards, spacing = spec.hand.spacing, w = 1.4, h = 1.96 } = {}) {
      const s = slots[slot]; const c = s.anchors.cards
      const sc = s.scale
      const width = (w + (cards - 1) * spacing) * sc, depth = h * sc
      const ca = Math.cos(s.facing), sa = Math.sin(s.facing)
      return [[-width / 2, -depth / 2], [width / 2, -depth / 2], [width / 2, depth / 2], [-width / 2, depth / 2]].map(([lx, lz]) => ({
        x: c.x + lx * ca + lz * sa, z: c.z - lx * sa + lz * ca,
      }))
    },
  }
}

/** 두 슬롯 사이 최소 거리 (앵커 종류별) — 배치 품질 지표 */
export function minPairDistance(layout, kind = 'cards') {
  let m = Infinity
  for (let i = 0; i < layout.count; i++) for (let j = i + 1; j < layout.count; j++) {
    const a = layout.slots[i].anchors[kind], b = layout.slots[j].anchors[kind]
    m = Math.min(m, Math.hypot(a.x - b.x, a.z - b.z))
  }
  return m
}

export { TAU }

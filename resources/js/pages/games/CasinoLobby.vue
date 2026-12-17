<template>
<div class="casino-lobby">
  <!-- 헤더 -->
  <header class="cl-header">
    <div class="cl-header-inner">
      <button class="cl-back" @click="$router.push('/games')"><AppIcon name="arrow-left" :size="14" /> 게임 홈</button>
      <h1 class="cl-title">🎰 AwesomeKorean 카지노</h1>
      <div class="cl-wallet" v-if="auth.isLoggedIn">
        <span class="wallet-item" title="포인트">🪙 {{ pointsFmt }}</span>
        <span class="wallet-item wallet-chip" title="게임머니">💰 {{ gameMoneyFmt }}</span>
      </div>
      <RouterLink v-else to="/login" class="cl-login">로그인</RouterLink>
    </div>
  </header>

  <!-- 안내 배너 -->
  <section class="cl-intro">
    <div class="intro-left">
      <div class="intro-title">실전 머니 게임 허브</div>
      <div class="intro-sub">포커 · 홀덤 · 고스톱 · 블랙잭 — 원하는 베팅 금액을 선택하고 입장하세요</div>
    </div>
    <div class="intro-right">
      <button class="exchange-btn" @click="showExchange = true"><AppIcon name="coins" :size="14" /> 게임머니 환전</button>
    </div>
  </section>

  <!-- 게임 카드 그리드 -->
  <section class="cl-games">
    <div v-for="g in games" :key="g.key" class="game-card" :class="`card-${g.key}`">
      <div class="card-top">
        <div class="card-icon">{{ g.icon }}</div>
        <div class="card-info">
          <div class="card-title">{{ g.name }}</div>
          <div class="card-desc">{{ g.description }}</div>
        </div>
        <span class="card-type-badge">{{ g.typeLabel }}</span>
      </div>

      <!-- 베팅 금액 선택 (연습 카드는 가상 칩만 쓰므로 없음) -->
      <div v-if="!g.practice" class="bet-row">
        <div class="bet-label">베팅 금액</div>
        <div class="bet-chips">
          <button v-for="b in g.bets" :key="b"
            class="bet-chip" :class="{ active: selectedBet[g.key] === b }"
            @click="selectedBet[g.key] = b">
            {{ fmt(b) }}
          </button>
        </div>
      </div>

      <!-- 연습(가상 칩) 카드: 게임머니·포커칩·지갑과 무관 -->
      <div v-if="g.practice" class="enter-row practice-row">
        <div class="require-info">
          <span class="req-label">연습</span>
          <span class="req-value">🎮 가상 칩 · 머니 무관</span>
        </div>
        <button class="enter-btn" @click="enter(g)" :data-testid="'lobby-enter-' + g.key">연습 입장 →</button>
      </div>

      <!-- 요구 게임머니(또는 포커칩) + 입장 -->
      <div v-else class="enter-row">
        <div class="require-info">
          <span class="req-label">필요</span>
          <span class="req-value" :class="{ insufficient: selectedBet[g.key] > balanceFor(g) }">
            {{ g.currency === 'chips' ? '🃏' : '💰' }} {{ fmt(selectedBet[g.key]) }}
          </span>
        </div>
        <button class="enter-btn"
          :disabled="auth.isLoggedIn ? selectedBet[g.key] > balanceFor(g) : !g.guestOk"
          @click="enter(g)">
          {{ !auth.isLoggedIn ? (g.guestOk ? '체험 입장 →' : '로그인 필요') : selectedBet[g.key] > balanceFor(g) ? (g.currency === 'chips' ? '포커칩 부족' : '게임머니 부족') : '입장하기 →' }}
        </button>
      </div>
    </div>
  </section>

  <!-- 통계/리더보드 -->
  <section class="cl-stats">
    <RouterLink to="/games/leaderboard" class="stats-card">
      <div class="stats-icon"><AppIcon name="trophy" :size="22" /></div>
      <div>
        <div class="stats-title">리더보드</div>
        <div class="stats-sub">최고의 플레이어</div>
      </div>
    </RouterLink>
    <RouterLink to="/games/shop" class="stats-card">
      <div class="stats-icon"><AppIcon name="shopping-cart" :size="22" /></div>
      <div>
        <div class="stats-title">포인트 샵</div>
        <div class="stats-sub">포인트로 이용하는 서비스</div>
      </div>
    </RouterLink>
    <RouterLink to="/games/poker/tutorial" class="stats-card">
      <div class="stats-icon"><AppIcon name="book-open" :size="22" /></div>
      <div>
        <div class="stats-title">포커 튜토리얼</div>
        <div class="stats-sub">룰 배우기</div>
      </div>
    </RouterLink>
  </section>

  <!-- 환전 모달 -->
  <GameMoneyExchange :show="showExchange" @close="onExchangeClose" />
</div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useRouter, RouterLink } from 'vue-router'
import { useAuthStore } from '../../stores/auth'
import axios from 'axios'
import GameMoneyExchange from '../../components/GameMoneyExchange.vue'
import AppIcon from '../../components/AppIcon.vue'

const router = useRouter()
const auth = useAuthStore()
const gameMoney = ref(0)   // users.game_points — 텍사스 홀덤·고스톱·블랙잭·슬롯머신이 쓰는 게임머니(환전 대상)
const pokerChips = ref(0)  // poker_wallets.chips_balance — 토너먼트 포커 전용 별도 지갑
const showExchange = ref(false)

const games = [
  {
    key: 'poker',
    guestOk: true, // 로그인 없이 입장 가능(참가 신청·멀티 대전은 로비 안에서 로그인 필요)
    name: '토너먼트 포커',
    icon: '♠️',
    description: 'AI·플레이어 대전 · 토너먼트',
    typeLabel: 'PvP',
    bets: [100, 500, 1000, 5000],
    path: '/games/poker',
    currency: 'chips', // 포커 전용 지갑(칩 지갑) — 게임머니와 별도
  },
  {
    key: 'holdem',
    guestOk: true, // 로그인 없이 체험 입장 가능(서버에 판돈을 걸지 않는 연습)
    name: '텍사스 홀덤',
    icon: '♦️',
    description: '1인 AI 홀덤',
    typeLabel: 'Solo',
    bets: [100, 500, 1000, 5000],
    path: '/games/holdem',
  },
  {
    key: 'holdem9',
    guestOk: true,
    practice: true, // 가상 칩 연습(지갑/서버 호출 없음) — 베팅 금액 선택·잔액 확인 없음
    name: '홀덤 9인 3D',
    icon: '♦️',
    description: '9인 테이블 · AI 연습',
    typeLabel: '연습',
    bets: [],
    path: '/games/holdem9',
  },
  {
    key: 'holdem9-2d',
    guestOk: true,
    practice: true, // 위 3D 카드와 같은 엔진·같은 테이블을 평면 2D 로 보는 비교용 카드
    name: '홀덤 9인 2D',
    icon: '🃏',
    description: '같은 테이블 · 2D 비교',
    typeLabel: '2D 비교',
    bets: [],
    path: '/games/holdem9',
    query: { mode: '2d' },
  },
  {
    key: 'gostop',
    guestOk: true, // 로그인 없이 체험 입장 가능(서버에 판돈을 걸지 않는 연습)
    name: '고스톱',
    icon: '🎴',
    description: '한국 전통 카드 · AI 대전',
    typeLabel: 'Solo',
    bets: [50, 100, 500, 1000],
    path: '/games/gostop',
  },
  {
    key: 'blackjack',
    guestOk: true, // 로그인 없이 체험 입장 가능(서버에 판돈을 걸지 않는 연습)
    name: '블랙잭',
    icon: '🂡',
    description: '21 가까이 · 딜러 대전',
    typeLabel: 'Solo',
    bets: [50, 100, 500, 1000],
    path: '/games/blackjack',
  },
  {
    key: 'slots',
    name: '슬롯머신',
    icon: '🎰',
    description: '운빨의 슬롯 · 잭팟 도전',
    typeLabel: 'Luck',
    bets: [10, 50, 100, 500],
    path: '/games/slots',
  },
]

const selectedBet = reactive(Object.fromEntries(games.map(g => [g.key, g.bets[0]])))
const fmt = (n) => Number(n || 0).toLocaleString()
const pointsFmt = computed(() => fmt(auth.user?.points || 0))
const gameMoneyFmt = computed(() => fmt(gameMoney.value))
const balanceFor = (g) => g.currency === 'chips' ? pokerChips.value : gameMoney.value

async function loadWallet() {
  if (!auth.isLoggedIn) return
  try {
    const { data } = await axios.get('/api/game-money')
    gameMoney.value = data.data?.game_points ?? 0
  } catch {}
  try {
    const { data } = await axios.get('/api/poker/wallet')
    pokerChips.value = data.data?.chips_balance ?? 0
  } catch {}
}

function enter(g) {
  if (g.practice) { router.push(g.query ? { path: g.path, query: g.query } : { path: g.path }); return } // 연습 게임은 베팅 쿼리 없음
  // 베팅 선택을 쿼리로 전달 (각 게임이 읽어서 기본값으로 사용)
  router.push({ path: g.path, query: { bet: selectedBet[g.key] } })
}

function onExchangeClose() {
  showExchange.value = false
  loadWallet()
}

onMounted(loadWallet)
</script>

<style scoped>
.casino-lobby { min-height: 100vh; color: #191F28; padding-bottom: 40px; }

.cl-header {
  background: rgba(255, 255, 255, 0.92);
  border-bottom: 1px solid #F2F4F6;
  backdrop-filter: blur(10px);
  position: sticky; top: 0; z-index: 10;
}
/* 헤더 바가 브라우저 전체 폭으로 넓게 퍼져 아래 콘텐츠(max-width:1100px)와
   폭이 어긋나 보이던 문제 — 내부 콘텐츠를 페이지 본문과 같은 폭으로 제한.
   배경(블러)만 계속 엣지투엣지로 유지. */
.cl-header-inner {
  max-width: 1100px; margin: 0 auto;
  display: flex; align-items: center; justify-content: space-between;
  padding: 14px 20px;
}
.cl-back { display: inline-flex; align-items: center; gap: 4px; background: #FFF4EC; border: none; color: #F0266B; padding: 6px 12px; border-radius: 18px; cursor: pointer; font-size: 13px; font-weight: 700; transition: background 0.15s; }
.cl-back:hover { background: #FFE8DA; }
.cl-title { font-size: 20px; font-weight: 900; color: #191F28; letter-spacing: 0.5px; margin: 0; }
.cl-wallet { display: flex; gap: 8px; }
.wallet-item { background: #FFF4EC; color: #E04E00; padding: 6px 12px; border-radius: 14px; font-size: 12px; font-weight: 800; border: 1px solid #FFDFC9; }
.wallet-chip { background: #ECFDF5; color: #059669; border-color: #A7F3D0; }
.cl-login { color: #F0266B; font-size: 13px; font-weight: 700; text-decoration: none; padding: 6px 14px; border-radius: 14px; border: 1px solid #FFC7A6; transition: background 0.15s; }
.cl-login:hover { background: #FFF4EC; }

.cl-intro {
  max-width: 1100px; margin: 24px auto; padding: 0 20px;
  display: flex; align-items: center; justify-content: space-between; gap: 20px;
  flex-wrap: wrap;
}
.intro-title { font-size: 24px; font-weight: 900; color: #191F28; margin-bottom: 4px; }
.intro-sub { font-size: 13px; color: #4E5968; }
.exchange-btn { display: inline-flex; align-items: center; gap: 6px; background: linear-gradient(135deg, #FF8A4D, #F0266B); color: #fff; border: none; padding: 10px 18px; border-radius: 22px; font-size: 13px; font-weight: 800; cursor: pointer; box-shadow: 0 4px 16px rgba(255, 107, 44, 0.3); transition: transform 0.15s; }
.exchange-btn:hover { transform: translateY(-1px); }

.cl-games {
  max-width: 1100px; margin: 0 auto; padding: 0 20px;
  display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 16px;
}
.game-card {
  background: #fff;
  border: 1px solid #F2F4F6; border-radius: 16px; padding: 16px;
  display: flex; flex-direction: column; gap: 12px;
  box-shadow: 0 1px 3px rgba(0,0,0,0.04);
  transition: all 0.2s;
}
.game-card:hover { transform: translateY(-3px); border-color: #FFC7A6; box-shadow: 0 12px 28px rgba(25,31,40,0.08); }
.card-top { display: flex; align-items: center; gap: 10px; }
.card-icon { font-size: 36px; }
.card-info { flex: 1; min-width: 0; }
.card-title { font-size: 17px; font-weight: 900; color: #191F28; }
.card-desc { font-size: 11px; color: #8B95A1; margin-top: 2px; }
.practice-row .req-value { color: #0A7A4B; font-size: 12.5px; white-space: nowrap; }
.practice-row .enter-btn { white-space: nowrap; }
.card-type-badge { background: #FFF4EC; color: #E04E00; font-size: 11px; font-weight: 800; padding: 3px 8px; border-radius: 10px; border: 1px solid #FFDFC9; flex-shrink: 0; }

.bet-row { border-top: 1px solid #F2F4F6; padding-top: 12px; }
.bet-label { font-size: 11px; color: #8B95A1; font-weight: 700; margin-bottom: 6px; }
.bet-chips { display: grid; grid-template-columns: repeat(4, 1fr); gap: 5px; }
.bet-chip { background: #F7F8FA; border: 1px solid #E5E8EB; color: #4E5968; padding: 6px 4px; border-radius: 10px; font-size: 11px; font-weight: 800; cursor: pointer; transition: all 0.15s; }
.bet-chip:hover { background: #FFF4EC; color: #F0266B; }
.bet-chip.active { background: #FFF4EC; border-color: #FF6B2C; color: #F0266B; }

.enter-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding-top: 4px; }
.require-info { display: flex; flex-direction: column; gap: 1px; }
.req-label { font-size: 11px; color: #B0B8C1; font-weight: 700; }
.req-value { font-size: 13px; font-weight: 800; color: #059669; }
.req-value.insufficient { color: #EF4444; }
.enter-btn { background: #FF6B2C; color: #fff; border: none; padding: 9px 16px; border-radius: 18px; font-size: 12px; font-weight: 800; cursor: pointer; box-shadow: 0 4px 12px rgba(255,107,44,0.25); transition: all 0.15s; }
.enter-btn:disabled { background: #F2F4F6; color: #B0B8C1; cursor: not-allowed; box-shadow: none; }
.enter-btn:not(:disabled):hover { background: #F0266B; transform: translateX(2px); }

.cl-stats {
  max-width: 1100px; margin: 32px auto 0; padding: 0 20px;
  display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px;
}
.stats-card {
  display: flex; align-items: center; gap: 12px;
  background: #fff; border: 1px solid #F2F4F6;
  border-radius: 14px; padding: 14px 16px; text-decoration: none; color: inherit;
  box-shadow: 0 1px 3px rgba(0,0,0,0.04);
  transition: all 0.15s;
}
.stats-card:hover { background: #FFFBF7; border-color: #FFC7A6; box-shadow: 0 6px 16px rgba(25,31,40,0.06); }
.stats-icon { width: 44px; height: 44px; border-radius: 12px; background: #FFF4EC; color: #F0266B; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.stats-title { font-size: 14px; font-weight: 800; color: #191F28; }
.stats-sub { font-size: 11px; color: #8B95A1; }

@media (max-width: 640px) {
  .cl-title { font-size: 16px; }
  .cl-header-inner { padding: 10px 12px; }
  .cl-intro { margin: 18px auto; }
  .intro-title { font-size: 18px; }
}
</style>

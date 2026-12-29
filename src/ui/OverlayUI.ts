import {
  DAILY_REWARDS,
  GAME_MODES,
  getModeById,
  getSkinById,
  MISSIONS,
  SHARK_EMOTES,
  SHARK_SKINS,
  SHOP_UPGRADES,
  SPIN_REWARDS,
} from '../data/catalog';
import { MATCH_COIN_REWARD, MATCH_GEM_REWARD } from '../game/ArenaSim';
import { drawLobbyHero, getSkinRasterMapping } from '../render/sharkTextures';
import type { GameScene } from '../scenes/GameScene';
import type { SoundSystem } from '../systems/sound';
import type { SaveManager } from '../systems/storage';
import type { EmoteId, GameModeId, HudSnapshot, SharkSkinDef, SharkStatUpgradeId } from '../types';

const DEFAULT_SKIN_GEM_PRICE = 150;

const EMOTE_ICONS: Record<EmoteId, string> = {
  chomp: '🦈',
  oops: '😅',
  gg: '😎',
  run: '💨',
  yum: '😋',
  hehe: '😏',
  king: '👑',
};

interface StatUpgradeConfig {
  id: SharkStatUpgradeId;
  title: string;
  desc: string;
  pctPerLevel: number;
  unitLabel: string;
}

const TIDAL_UNLOCK_COST = 5000;
const MARKET_AD_COINS = 150;
const MARKET_AD_GEMS = 30;
const AD_BREAK_ROUND_INTERVAL = 2;

interface SimulatedSponsorAd {
  kicker: string;
  title: string;
  desc: string;
  icon: 'energy' | 'gear' | 'resort';
}

const SIMULATED_AD_SPONSORS: SimulatedSponsorAd[] = [
  {
    kicker: 'SPONSORED • OCEAN FUEL',
    title: 'REEF RUSH ENERGY',
    desc: 'Electrify your boost trail with crisp tropical currents and zero crash!',
    icon: 'energy',
  },
  {
    kicker: 'SPONSORED • APEX GEAR',
    title: 'MEGA FIN OUTFITTERS',
    desc: 'Glossy dorsal polish, titanium tooth wax, and deep-sea radar upgrades.',
    icon: 'gear',
  },
  {
    kicker: 'SPONSORED • ISLAND ESCAPE',
    title: 'CORAL COVE RESORT',
    desc: 'Sunlit turquoise lagoons, golden treasure chests, and calm reef vibes.',
    icon: 'resort',
  },
];

const SHARK_STAT_UPGRADES: StatUpgradeConfig[] = [
  {
    id: 'swimSpeed',
    title: 'SWIM SPEED',
    desc: '+3% base movement speed per level',
    pctPerLevel: 3,
    unitLabel: 'SPEED',
  },
  {
    id: 'boostDuration',
    title: 'BOOST DURATION',
    desc: '+5% dash/boost stamina duration per level',
    pctPerLevel: 5,
    unitLabel: 'BOOST',
  },
  {
    id: 'biteSize',
    title: 'BITE SIZE',
    desc: '+3% mouth eat-radius & starting size per level',
    pctPerLevel: 3,
    unitLabel: 'BITE',
  },
  {
    id: 'foodMagnet',
    title: 'FOOD MAGNET',
    desc: '+8% magnetic suction for fish & dropped meat',
    pctPerLevel: 8,
    unitLabel: 'MAGNET',
  },
  {
    id: 'goldGreed',
    title: 'GOLD GREED',
    desc: '+5% Gold Coins from fish, kills & rewards',
    pctPerLevel: 5,
    unitLabel: 'COINS',
  },
  {
    id: 'dashPower',
    title: 'DASH POWER',
    desc: '+3% boost burst speed & -3% recharge cooldown',
    pctPerLevel: 3,
    unitLabel: 'DASH',
  },
];

function getStatUpgradeCost(level: number): number {
  // Level 1 -> 2 costs 1,000; +1,500 per level up to Level 9 -> 10 (13,000)
  return 1000 + Math.max(0, level - 1) * 1500;
}

export class OverlayUI {
  private root: HTMLElement;
  private scene: GameScene;
  private save: SaveManager;
  private sound: SoundSystem;

  // Screen containers
  private lobbyEl!: HTMLElement;
  private hudEl!: HTMLElement;
  private modesModal!: HTMLElement;
  private playModeOverlayEl!: HTMLElement;
  private playModeOverlayOpen = false;
  private upgradesModal!: HTMLElement;
  private marketplaceModal!: HTMLElement;
  private adModal!: HTMLElement;
  private shopModal!: HTMLElement;
  private spinModal!: HTMLElement;
  private missionsModal!: HTMLElement;
  private leaderboardModal!: HTMLElement;
  private settingsModal!: HTMLElement;
  private pauseModal!: HTMLElement;
  private reviveModal!: HTMLElement;
  private gameoverModal!: HTMLElement;
  private lobbyToastEl!: HTMLElement;

  // Dynamic HUD references
  private lobbyCanvas!: HTMLCanvasElement;
  private lobbyCoinsEl!: HTMLElement;
  private lobbyGemsEl!: HTMLElement;
  private lobbyRankEl!: HTMLElement;
  private lobbyXpFillEl!: HTMLElement;
  private lobbyModeNameEl: HTMLElement | null = null;
  private modesCoinsEl!: HTMLElement;
  private upgradesCoinsEl!: HTMLElement;
  private marketplaceCoinsEl!: HTMLElement;
  private marketplaceGemsEl!: HTMLElement;
  private hudCoinsEl!: HTMLElement;
  private hudModePillEl!: HTMLElement;
  private lbAliveEl!: HTMLElement;
  private lbRowsEl!: HTMLElement;
  private lbFooterEl!: HTMLElement;
  private powerupBarEl!: HTMLElement;
  private eventBannerEl!: HTMLElement;
  private minimapCanvas!: HTMLCanvasElement;
  private minimapCtx!: CanvasRenderingContext2D;
  private spinBadgeEl!: HTMLElement;
  private missionsDotEl!: HTMLElement;
  private boostBtnEl!: HTMLElement;
  private emoteBtnEl!: HTMLElement;
  private emotePickerEl!: HTMLElement;
  private emotePickerOpen = false;
  private lastFlashedUpgrade: SharkStatUpgradeId | null = null;
  private lastFlashedMarketCard: 'coins' | 'gems' | 'noads' | null = null;
  private tidalNeedCoinsError = false;
  private tidalJustUnlocked = false;

  // Virtual Joystick state
  private joyBaseEl!: HTMLElement;
  private joyKnobEl!: HTMLElement;
  private joyPointerId: number | null = null;
  private joyOriginX = 0;
  private joyOriginY = 0;

  // Spin / Revive / Ad state
  private spinning = false;
  private wheelAngle = 0;
  private reviveInterval: number | null = null;
  private bannerTimeout: number | null = null;
  private toastTimeout: number | null = null;
  private adActive = false;
  private adInterval: number | null = null;
  private adFinishTimeout: number | null = null;
  private adSponsorIdx = 0;
  private roundCompletionCounted = false;
  private lastSummary = { rank: 1, length: 0, kills: 0, coins: 0, reason: '', canRevive: false, isVictory: false };
  private doubleClaimed = false;
  private shopTab: 'all' | 'owned' | 'specials' | 'upgrades' = 'all';

  constructor(root: HTMLElement, scene: GameScene, save: SaveManager, sound: SoundSystem) {
    this.root = root;
    this.scene = scene;
    this.save = save;
    this.sound = sound;
    // Preload the 5 mode card illustrations so overlays open instantaneously with zero blank frames
    for (const m of GAME_MODES) {
      const img = new Image();
      img.src = m.artPath;
    }
    this.buildDOM();
    this.bindControls();
    this.syncLobbyCanvasSize();
    window.addEventListener('resize', () => this.syncLobbyCanvasSize());
    const checkDailyRefresh = () => {
      if (this.save.ensureDailyReset()) {
        this.refreshLobbyBadges();
        if (this.spinModal.style.display === 'flex') {
          this.syncSpinButtons();
        }
        if (this.missionsModal.style.display === 'flex') {
          this.renderMissions();
        }
      }
    };
    window.addEventListener('focus', checkDailyRefresh);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) checkDailyRefresh();
    });
    this.refreshLobbyBadges();
  }

  private syncLobbyCanvasSize(): void {
    if (!this.lobbyCanvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(320, Math.round(window.innerWidth * dpr));
    const h = Math.max(240, Math.round(window.innerHeight * dpr));
    if (this.lobbyCanvas.width !== w || this.lobbyCanvas.height !== h) {
      this.lobbyCanvas.width = w;
      this.lobbyCanvas.height = h;
    }
  }

  private buildDOM(): void {
    this.root.innerHTML = `
      <!-- MAIN MENU / LOBBY (REFERENCE-MATCHED HOME SCREEN) -->
      <div id="lobby-screen">
        <canvas id="lobby-scene-canvas"></canvas>

        <!-- TOP BAR: Top-Left Profile Badge & Top-Right Coins / Gems / Settings -->
        <div class="lobby-top">
          <div class="lobby-top-left">
            <button id="btn-profile-badge" class="profile-badge" aria-label="Player Profile and Last Match Leaderboard">
              <span class="profile-avatar-ring">
                <img src="assets/ui/avatar_shark.png" alt="Apex Hunter Avatar" />
              </span>
              <span class="profile-meta">
                <span class="profile-name font-display text-outline-sm">APEX HUNTER</span>
                <span class="profile-lv-row">
                  <span id="lobby-rank" class="profile-lv-text font-display text-outline-sm">LV 1</span>
                  <span class="profile-xp-track">
                    <span id="lobby-xp-fill" class="profile-xp-fill" style="width:52%"></span>
                  </span>
                </span>
              </span>
            </button>
          </div>

          <div class="lobby-top-right">
            <div class="home-currency-pill">
              <span class="home-coin-icon" aria-hidden="true">
                <svg width="42" height="42" viewBox="0 0 44 44" fill="none">
                  <circle cx="22" cy="22" r="19.5" fill="url(#homeCoinRim)" stroke="#5c2800" stroke-width="3"/>
                  <circle cx="22" cy="22" r="14.5" fill="url(#homeCoinFace)" stroke="#b86b04" stroke-width="2"/>
                  <ellipse cx="17" cy="15.5" rx="6.5" ry="3.5" transform="rotate(-28 17 15.5)" fill="rgba(255,255,255,0.58)"/>
                  <defs>
                    <linearGradient id="homeCoinRim" x1="10" y1="6" x2="34" y2="38" gradientUnits="userSpaceOnUse">
                      <stop stop-color="#fff49a"/>
                      <stop offset="0.5" stop-color="#f7be24"/>
                      <stop offset="1" stop-color="#c97204"/>
                    </linearGradient>
                    <radialGradient id="homeCoinFace" cx="0.35" cy="0.3" r="0.7">
                      <stop stop-color="#ffef8a"/>
                      <stop offset="0.6" stop-color="#f5b818"/>
                      <stop offset="1" stop-color="#d68206"/>
                    </radialGradient>
                  </defs>
                </svg>
              </span>
              <span id="lobby-coins" class="home-currency-val font-display text-outline-sm">0</span>
              <button id="btn-coin-plus" class="home-plus-btn" aria-label="Get Coins">+</button>
            </div>

            <div class="home-currency-pill">
              <span class="home-gem-icon" aria-hidden="true">
                <svg width="44" height="40" viewBox="0 0 46 42" fill="none">
                  <path d="M11 5H35L43 16L23 39L3 16L11 5Z" fill="url(#homeGemBody)" stroke="#083254" stroke-width="3" stroke-linejoin="round"/>
                  <path d="M11 5L16 16L23 39L30 16L35 5" stroke="#ccf6ff" stroke-width="2" stroke-linejoin="round"/>
                  <path d="M3 16H43" stroke="#ccf6ff" stroke-width="2"/>
                  <path d="M11 5L23 16L35 5" fill="rgba(255,255,255,0.42)"/>
                  <defs>
                    <linearGradient id="homeGemBody" x1="23" y1="5" x2="23" y2="39" gradientUnits="userSpaceOnUse">
                      <stop stop-color="#b8f8ff"/>
                      <stop offset="0.45" stop-color="#3bc9f5"/>
                      <stop offset="1" stop-color="#146db8"/>
                    </linearGradient>
                  </defs>
                </svg>
              </span>
              <span id="lobby-gems" class="home-currency-val font-display text-outline-sm">0</span>
              <button id="btn-gem-plus" class="home-plus-btn" aria-label="Get Gems">+</button>
            </div>

            <button id="btn-settings" class="glossy-btn home-settings-btn" aria-label="Settings">
              <svg width="30" height="30" viewBox="0 0 32 32" fill="none" aria-hidden="true">
                <path d="M13.5 3.5H18.5L19.4 6.8C20.3 7.1 21.1 7.6 21.9 8.1L25.1 7.1L27.6 11.4L25.1 13.7C25.2 14.4 25.3 15.2 25.3 16C25.3 16.8 25.2 17.6 25.1 18.3L27.6 20.6L25.1 24.9L21.9 23.9C21.1 24.4 20.3 24.9 19.4 25.2L18.5 28.5H13.5L12.6 25.2C11.7 24.9 10.9 24.4 10.1 23.9L6.9 24.9L4.4 20.6L6.9 18.3C6.8 17.6 6.7 16.8 6.7 16C6.7 15.2 6.8 14.4 6.9 13.7L4.4 11.4L6.9 7.1L10.1 8.1C10.9 7.6 11.7 7.1 12.6 6.8L13.5 3.5Z" fill="url(#homeGearGold)" stroke="#0d2b4a" stroke-width="2.3" stroke-linejoin="round"/>
                <circle cx="16" cy="16" r="4.6" fill="#185d96" stroke="#0d2b4a" stroke-width="2.2"/>
                <defs>
                  <linearGradient id="homeGearGold" x1="16" y1="3" x2="16" y2="29" gradientUnits="userSpaceOnUse">
                    <stop stop-color="#fff294"/>
                    <stop offset="0.55" stop-color="#f7c234"/>
                    <stop offset="1" stop-color="#cc7f0a"/>
                  </linearGradient>
                </defs>
              </svg>
            </button>
          </div>
        </div>

        <!-- TOP-CENTER SHARK.IO GLOSSY LOGO -->
        <div class="lobby-center">
          <img class="lobby-logo" src="assets/ui/logo_shark_io_v2.png" alt="Shark.io" />
        </div>

        <!-- LEFT SIDEBAR: DAILY SPIN, 7-DAY REWARDS, NO ADS -->
        <div class="lobby-left-sidebar">
          <button id="btn-spin" class="glossy-btn sidebar-tile-btn" aria-label="Daily Spin">
            <span id="spin-badge" class="sidebar-badge-dot">!</span>
            <span class="sidebar-icon-wrap">
              <svg width="64" height="64" viewBox="0 0 68 68" fill="none" aria-hidden="true">
                <circle cx="34" cy="36" r="27" fill="#f7cf48" stroke="#5c2c00" stroke-width="3.2"/>
                <path d="M34 36L34 12A24 24 0 0 1 54.8 24Z" fill="#ff9e22"/>
                <path d="M34 36L54.8 24A24 24 0 0 1 54.8 48Z" fill="#a04ce8"/>
                <path d="M34 36L54.8 48A24 24 0 0 1 34 60Z" fill="#32a8f0"/>
                <path d="M34 36L34 60A24 24 0 0 1 13.2 48Z" fill="#52d645"/>
                <path d="M34 36L13.2 48A24 24 0 0 1 13.2 24Z" fill="#ffe033"/>
                <path d="M34 36L13.2 24A24 24 0 0 1 34 12Z" fill="#f04248"/>
                <circle cx="34" cy="36" r="23.5" stroke="#ffea85" stroke-width="2.4"/>
                <circle cx="34" cy="36" r="6.8" fill="#ffe14a" stroke="#5c2c00" stroke-width="2.4"/>
                <path d="M34 18L40 6H28L34 18Z" fill="#ff3b3b" stroke="#5c1400" stroke-width="2.4" stroke-linejoin="round"/>
              </svg>
            </span>
            <span class="sidebar-tile-label text-outline-sm">DAILY SPIN</span>
          </button>

          <button id="btn-missions" class="glossy-btn sidebar-tile-btn" aria-label="7-Day Rewards">
            <span id="missions-dot" class="sidebar-badge-dot">!</span>
            <span class="sidebar-icon-wrap">
              <svg width="64" height="60" viewBox="0 0 68 64" fill="none" aria-hidden="true">
                <!-- Calendar Base -->
                <rect x="8" y="10" width="44" height="44" rx="8" fill="#f2f8ff" stroke="#0d2a4a" stroke-width="3.2"/>
                <path d="M8 18C8 13.6 11.6 10 16 10H44C48.4 10 52 13.6 52 18V23H8V18Z" fill="#e83d3d" stroke="#0d2a4a" stroke-width="3.2"/>
                <!-- Calendar Rings -->
                <rect x="16" y="4" width="6" height="12" rx="3" fill="#dceeff" stroke="#0d2a4a" stroke-width="2.4"/>
                <rect x="27" y="4" width="6" height="12" rx="3" fill="#dceeff" stroke="#0d2a4a" stroke-width="2.4"/>
                <rect x="38" y="4" width="6" height="12" rx="3" fill="#dceeff" stroke="#0d2a4a" stroke-width="2.4"/>
                <!-- Calendar Grid Dots -->
                <rect x="14" y="28" width="7" height="6" rx="1.5" fill="#9bc0d9"/>
                <rect x="24" y="28" width="7" height="6" rx="1.5" fill="#9bc0d9"/>
                <rect x="14" y="38" width="7" height="6" rx="1.5" fill="#9bc0d9"/>
                <rect x="24" y="38" width="7" height="6" rx="1.5" fill="#9bc0d9"/>
                <!-- Overlapping Golden Gift Box -->
                <rect x="33" y="32" width="26" height="24" rx="4" fill="#ffc92e" stroke="#4f2200" stroke-width="2.8"/>
                <rect x="31" y="28" width="30" height="8" rx="3" fill="#ffe266" stroke="#4f2200" stroke-width="2.6"/>
                <rect x="43" y="28" width="6" height="28" fill="#e83535" stroke="#4f2200" stroke-width="1.6"/>
                <path d="M46 28C43 22 37 22 38 26.5C38.5 28 42.5 28.2 46 28Z" fill="#ff4a4a" stroke="#4f2200" stroke-width="2"/>
                <path d="M46 28C49 22 55 22 54 26.5C53.5 28 49.5 28.2 46 28Z" fill="#ff4a4a" stroke="#4f2200" stroke-width="2"/>
              </svg>
            </span>
            <span class="sidebar-tile-label sidebar-tile-label-2line text-outline-sm">7-DAY<br/>REWARDS</span>
          </button>

          <button id="btn-no-ads" class="glossy-btn sidebar-tile-btn" aria-label="Remove Ads">
            <span class="sidebar-icon-wrap">
              <svg width="62" height="62" viewBox="0 0 66 66" fill="none" aria-hidden="true">
                <!-- Play triangle screen -->
                <rect x="14" y="16" width="38" height="34" rx="7" fill="#ffffff" stroke="#0d2a4a" stroke-width="3"/>
                <path d="M28 24.5L42 33L28 41.5V24.5Z" fill="#207cc9" stroke="#0d2a4a" stroke-width="2.2" stroke-linejoin="round"/>
                <!-- Red No Symbol Ring & Slash -->
                <circle cx="33" cy="33" r="24" stroke="#e63029" stroke-width="7"/>
                <line x1="16" y1="50" x2="50" y2="16" stroke="#e63029" stroke-width="7" stroke-linecap="round"/>
                <circle cx="33" cy="33" r="27.5" stroke="#5e0d0a" stroke-width="2"/>
                <circle cx="33" cy="33" r="20.5" stroke="#5e0d0a" stroke-width="1.8"/>
              </svg>
            </span>
            <span class="sidebar-tile-label text-outline-sm">REMOVE ADS</span>
          </button>
        </div>

        <!-- RIGHT SIDEBAR: MARKETPLACE (WATCH ADS FOR COINS & GEMS) -->
        <div class="lobby-right-sidebar">
          <button id="btn-marketplace" class="glossy-btn sidebar-tile-btn is-marketplace" aria-label="Marketplace">
            <span class="sidebar-free-pill text-outline-sm">FREE!</span>
            <span class="sidebar-icon-wrap">
              <svg width="62" height="62" viewBox="0 0 68 68" fill="none" aria-hidden="true">
                <!-- Awning Canopy -->
                <path d="M10 24L15 11H53L58 24H10Z" fill="#ff5454" stroke="#0b2847" stroke-width="3" stroke-linejoin="round"/>
                <path d="M19 11L17 24H27L28 11H19Z" fill="#fff8d6"/>
                <path d="M40 11L41 24H51L49 11H40Z" fill="#fff8d6"/>
                <path d="M10 24C10 28 13.5 30 17.5 30C21.5 30 24.5 28 24.5 24C24.5 28 28.5 30 34 30C39.5 30 43.5 28 43.5 24C43.5 28 46.5 30 50.5 30C54.5 30 58 28 58 24" fill="#ffe14a" stroke="#0b2847" stroke-width="2.6" stroke-linejoin="round"/>
                <!-- Stall Body -->
                <rect x="14" y="29" width="40" height="27" rx="5" fill="#1d74b8" stroke="#0b2847" stroke-width="3"/>
                <!-- Coin & Gem Display Inside Stall -->
                <circle cx="26" cy="43" r="8.5" fill="#ffd230" stroke="#6b3400" stroke-width="2.4"/>
                <text x="26" y="47.5" text-anchor="middle" fill="#7a3b00" font-family="'Lilita One', sans-serif" font-size="13">$</text>
                <path d="M39 36H49L53 41.5L44 51.5L35 41.5L39 36Z" fill="#5ceeff" stroke="#083254" stroke-width="2.2" stroke-linejoin="round"/>
                <path d="M35 41.5H53" stroke="#d8fcff" stroke-width="1.5"/>
              </svg>
            </span>
            <span class="sidebar-tile-label sidebar-tile-label-2line text-outline-sm">MARKET<br/>PLACE</span>
          </button>
        </div>

        <!-- BOTTOM ACTION BAR: SHARK SHOP, UPGRADES, PLAY -->
        <div class="lobby-bottom-bar">
          <button id="btn-shop" class="glossy-btn home-action-btn home-btn-shop">
            <svg class="home-action-icon" width="44" height="44" viewBox="0 0 48 48" fill="none" aria-hidden="true">
              <!-- Shark Fin rising out of basket -->
              <path d="M13 24C14 13 21 7 31 6C28 13 28 19 31 24H13Z" fill="#ffffff" stroke="#0c2d52" stroke-width="3" stroke-linejoin="round"/>
              <!-- Basket Handle & Rim -->
              <path d="M31 19L37 12" stroke="#ffffff" stroke-width="4" stroke-linecap="round"/>
              <path d="M31 19L37 12" stroke="#0c2d52" stroke-width="1.4" stroke-linecap="round"/>
              <rect x="7" y="23" width="34" height="6" rx="3" fill="#ffffff" stroke="#0c2d52" stroke-width="2.8"/>
              <!-- Basket Body -->
              <path d="M10 29H38L34.5 42H13.5L10 29Z" fill="#ffffff" stroke="#0c2d52" stroke-width="2.8" stroke-linejoin="round"/>
              <line x1="17.5" y1="32" x2="18.5" y2="39" stroke="#186ab8" stroke-width="2.6" stroke-linecap="round"/>
              <line x1="24" y1="32" x2="24" y2="39" stroke="#186ab8" stroke-width="2.6" stroke-linecap="round"/>
              <line x1="30.5" y1="32" x2="29.5" y2="39" stroke="#186ab8" stroke-width="2.6" stroke-linecap="round"/>
            </svg>
            <span class="text-outline-sm">SHARK SHOP</span>
          </button>

          <button id="btn-upgrades" class="glossy-btn home-action-btn home-btn-upgrades">
            <svg class="home-action-icon" width="44" height="44" viewBox="0 0 48 48" fill="none" aria-hidden="true">
              <!-- Golden Lightning Bolt -->
              <path d="M22 5L9 25H19L15 43L31 21H21L22 5Z" fill="url(#homeBoltGrad)" stroke="#4f1c00" stroke-width="2.8" stroke-linejoin="round"/>
              <!-- Upward Upgrade Arrow -->
              <path d="M34 22L42 32H37.5V42H30.5V32H26L34 22Z" fill="url(#homeBoltGrad)" stroke="#4f1c00" stroke-width="2.6" stroke-linejoin="round"/>
              <defs>
                <linearGradient id="homeBoltGrad" x1="24" y1="5" x2="24" y2="43" gradientUnits="userSpaceOnUse">
                  <stop stop-color="#fff699"/>
                  <stop offset="0.55" stop-color="#ffd028"/>
                  <stop offset="1" stop-color="#e58508"/>
                </linearGradient>
              </defs>
            </svg>
            <span class="text-outline-sm">UPGRADES</span>
          </button>

          <button id="btn-resume-match" class="glossy-btn home-action-btn home-btn-resume text-outline-sm" style="display:none">
            <svg class="home-action-icon" width="32" height="32" viewBox="0 0 36 38" fill="none" aria-hidden="true">
              <path d="M7 7C7 4.6 9.6 3.1 11.7 4.4L30 15.9C31.9 17.1 31.9 19.9 30 21.1L11.7 32.6C9.6 33.9 7 32.4 7 30V7Z" fill="#ffffff" stroke="#0b3c5e" stroke-width="3" stroke-linejoin="round"/>
            </svg>
            <span class="home-resume-text">
              <span>RESUME</span>
              <span id="resume-match-meta" class="home-resume-meta">0m</span>
            </span>
          </button>

          <button id="btn-play" class="glossy-btn home-action-btn home-btn-play text-outline">
            <svg class="home-play-icon" width="38" height="38" viewBox="0 0 36 38" fill="none" aria-hidden="true">
              <path d="M5 6C5 3.4 7.8 1.9 10 3.3L31 16.3C33 17.5 33 20.5 31 21.7L10 34.7C7.8 36.1 5 34.6 5 32V6Z" fill="#ffffff" stroke="#145c0c" stroke-width="3" stroke-linejoin="round"/>
            </svg>
            <span>PLAY</span>
          </button>
        </div>
      </div>

      <div id="lobby-toast" class="lobby-toast text-outline-sm"></div>

      <!-- IN-GAME HUD -->
      <div id="hud-screen">
        <div class="hud-leaderboard">
          <div class="lb-header text-outline-sm">
            <svg width="22" height="18" viewBox="0 0 32 26" fill="none">
              <path d="M3 22L1 6L9 13L16 2L23 13L31 6L29 22H3Z" fill="#ffd22e" stroke="#4a2300" stroke-width="2.5" stroke-linejoin="round"/>
              <circle cx="16" cy="15" r="2.5" fill="#ff3b4e"/>
            </svg>
            <span>Leaderboard</span>
            <span id="lb-alive" class="lb-alive-badge">20/20</span>
          </div>
          <div id="lb-rows" class="lb-rows-wrap"></div>
          <div id="lb-footer" class="lb-footer">LENGTH: 300m • KILLS: 0</div>
        </div>

        <div class="hud-center-top">
          <div id="hud-mode-pill" class="hud-mode-pill text-outline-sm"></div>
          <div id="event-banner" class="event-banner text-outline-sm"></div>
          <div id="powerup-bar" class="powerup-bar"></div>
        </div>

        <div class="hud-top-right">
          <div class="hud-top-right-row">
            <div class="coin-pill hud-coin-pill">
              <span class="coin-icon">$</span>
              <span id="hud-coins">0</span>
            </div>
            <button id="btn-pause" class="glossy-btn hud-pause-btn" aria-label="Pause">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                <rect x="5" y="4" width="5" height="16" rx="2" fill="#ffffff" stroke="#0b2c4d" stroke-width="1.5"/>
                <rect x="14" y="4" width="5" height="16" rx="2" fill="#ffffff" stroke="#0b2c4d" stroke-width="1.5"/>
              </svg>
            </button>
          </div>
          <div class="minimap-wrap">
            <canvas id="minimap-canvas" width="144" height="144"></canvas>
          </div>
        </div>

        <div id="joystick-zone">
          <div id="joystick-base" class="joystick-base">
            <span class="joy-arrow up"></span>
            <span class="joy-arrow down"></span>
            <span class="joy-arrow left"></span>
            <span class="joy-arrow right"></span>
            <div id="joystick-knob" class="joystick-knob"></div>
          </div>
        </div>

        <button id="emote-btn" class="glossy-btn" aria-label="Shark Emotes" title="Emotes (E or 1-7)">
          <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true">
            <path d="M5 7.5C5 5.6 6.6 4 8.5 4H23.5C25.4 4 27 5.6 27 7.5V18.5C27 20.4 25.4 22 23.5 22H14.5L9 27V22H8.5C6.6 22 5 20.4 5 18.5V7.5Z" fill="#ffffff" stroke="#0a2b4d" stroke-width="2.4" stroke-linejoin="round"/>
            <circle cx="12" cy="12" r="1.9" fill="#0a2b4d"/>
            <circle cx="20" cy="12" r="1.9" fill="#0a2b4d"/>
            <path d="M11.5 16.2C13 18.2 19 18.2 20.5 16.2" stroke="#0a2b4d" stroke-width="2.3" stroke-linecap="round"/>
          </svg>
        </button>

        <div id="emote-picker" role="menu" aria-label="Shark Emote Picker">
          ${SHARK_EMOTES.map(
            (em) => `
            <button
              class="emote-chip text-outline-sm"
              data-emote="${em.id}"
              style="background:linear-gradient(180deg, ${em.bgTop} 0%, ${em.bgBottom} 100%);border-color:${em.borderColor}"
            >
              <span class="emote-chip-emoji">${EMOTE_ICONS[em.id]}</span>
              <span>${em.label}</span>
            </button>`,
          ).join('')}
        </div>

        <button id="boost-btn" aria-label="Lightning Boost">
          <svg width="46" height="46" viewBox="0 0 64 64" fill="none">
            <path d="M10 52C15 30 31 12 52 8C47 23 45 37 49 52H10Z" fill="#ffe66d" stroke="#7a3b00" stroke-width="4" stroke-linejoin="round"/>
            <path d="M37 18L24 35H33L28 49L44 31H35L37 18Z" fill="#fff9d6" stroke="#7a3b00" stroke-width="2.5" stroke-linejoin="round"/>
          </svg>
          <span id="boost-label" class="boost-label text-outline-sm">BOOST</span>
        </button>
      </div>

      <!-- DISTRACTION-FREE PLAY MODE SELECTION OVERLAY (Home PLAY Button) -->
      <div id="play-mode-overlay" class="play-mode-overlay">
        <button id="btn-play-mode-back" class="play-mode-back-btn text-outline-sm" aria-label="Back to Home Screen">←</button>
        <div class="play-mode-cards-wrap">
          <div id="play-mode-grid" class="modes-grid"></div>
        </div>
        <button id="btn-play-mode-start" class="glossy-btn play-mode-start-btn text-outline">START</button>
      </div>

      <!-- SELECT GAME MODE MODAL (EXACT REFERENCE DESIGN) -->
      <div id="modes-modal" class="modal-backdrop modes-backdrop">
        <div class="modes-shell">
          <div class="modes-panel">
            <!-- Top-left overlapping cartoon banner with shark jaw, starfish, seaweed & shell accents -->
            <div class="modes-header-banner">
              <svg class="modes-decor-left" width="66" height="66" viewBox="0 0 72 72" fill="none" aria-hidden="true">
                <!-- Small golden star top -->
                <path d="M46 6L48.5 11.5L54.5 12.2L50 16.2L51.2 22L46 19L40.8 22L42 16.2L37.5 12.2L43.5 11.5L46 6Z" fill="#ffd93d" stroke="#102c4d" stroke-width="2.2" stroke-linejoin="round"/>
                <!-- Shark jaw ring -->
                <circle cx="24" cy="27" r="17" fill="#f7fbff" stroke="#102c4d" stroke-width="3.2"/>
                <circle cx="24" cy="27" r="11" fill="#184d82" stroke="#102c4d" stroke-width="2.2"/>
                <path d="M14 23L17 26L15 29M20 17L22 21L24 17L26 21L28 17M34 23L31 26L33 29M20 37L22 33L24 37L26 33L28 37" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
                <!-- Orange starfish bottom-left -->
                <path d="M18 42L21.5 50L30 51L23.5 56.5L25.5 65L18 60.5L10.5 65L12.5 56.5L6 51L14.5 50L18 42Z" fill="#ff7c54" stroke="#102c4d" stroke-width="2.6" stroke-linejoin="round"/>
                <circle cx="18" cy="54" r="2.2" fill="#ffd2b8"/>
              </svg>
              <div class="modes-title-pill">
                <h2 class="modes-title-text">SELECT GAME MODE</h2>
              </div>
              <svg class="modes-decor-right" width="62" height="68" viewBox="0 0 64 72" fill="none" aria-hidden="true">
                <!-- Green seaweed fronds -->
                <path d="M24 44C18 32 22 18 28 8C30 18 28 30 30 42" fill="#48c754" stroke="#102c4d" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
                <path d="M30 45C34 32 42 22 48 16C45 27 40 36 35 46" fill="#6ee062" stroke="#102c4d" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
                <!-- Spiral seashell -->
                <circle cx="24" cy="51" r="13" fill="#e8b878" stroke="#102c4d" stroke-width="2.8"/>
                <path d="M24 51C24 47 28 45 31 48C34 51 31 57 25 58C18 59 14 53 16 46" stroke="#8a541c" stroke-width="2.4" stroke-linecap="round"/>
                <!-- Sparkle stars -->
                <path d="M10 12L12 16L16 16.5L13 19.2L13.8 23L10 21L6.2 23L7 19.2L4 16.5L8 16L10 12Z" fill="#ffd93d" stroke="#102c4d" stroke-width="1.8" stroke-linejoin="round"/>
                <path d="M12 58L13.5 61.5L17 62L14.3 64.3L15 68L12 66.1L9 68L9.7 64.3L7 62L10.5 61.5L12 58Z" fill="#ffd93d" stroke="#102c4d" stroke-width="1.6" stroke-linejoin="round"/>
              </svg>
            </div>

            <!-- Top-right gold coin counter & red circular X close button -->
            <div class="modes-top-bar">
              <div class="modes-coin-pill">
                <span class="modes-coin-icon">$</span>
                <span id="modes-coins" class="text-outline-sm">0</span>
              </div>
            </div>
            <button id="btn-close-modes" class="modes-close-btn" aria-label="Close Select Game Mode">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M5.5 5.5L18.5 18.5M18.5 5.5L5.5 18.5" stroke="#ffffff" stroke-width="4.5" stroke-linecap="round"/>
              </svg>
            </button>

            <!-- Deep-navy recessed 5-card horizontal tray -->
            <div class="modes-tray">
              <div id="modes-grid" class="modes-grid"></div>
            </div>

            <!-- Bottom centered glossy green PLAY NOW button with gold border -->
            <div class="modes-footer-cta">
              <button id="btn-modes-play-now" class="glossy-btn modes-play-now-btn text-outline">
                <span>PLAY NOW</span>
                <svg class="modes-play-sparkle" width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M14 3L15.6 8.4L21 10L15.6 11.6L14 17L12.4 11.6L7 10L12.4 8.4L14 3Z" fill="#fff7b0"/>
                  <circle cx="6" cy="18" r="2.2" fill="#fff7b0"/>
                </svg>
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- SHARK UPGRADES MODAL (3 Permanent Stat Upgrades, Lv 1-10) -->
      <div id="upgrades-modal" class="modal-backdrop">
        <div class="ocean-panel upgrades-panel">
          <div class="upgrades-header">
            <div class="upgrades-title-wrap">
              <h2 class="upgrades-title">SHARK UPGRADES</h2>
              <div class="upgrades-subtitle">Permanent stat boosts across all 6 game modes</div>
            </div>
            <div class="upgrades-header-right">
              <div class="modes-coin-pill">
                <span class="modes-coin-icon">$</span>
                <span id="upgrades-coins" class="text-outline-sm">0</span>
              </div>
              <button id="btn-close-upgrades" class="modes-close-btn upgrades-close-btn" aria-label="Close Shark Upgrades">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M5.5 5.5L18.5 18.5M18.5 5.5L5.5 18.5" stroke="#ffffff" stroke-width="4.5" stroke-linecap="round"/>
                </svg>
              </button>
            </div>
          </div>
          <div id="upgrades-list" class="upgrades-list"></div>
        </div>
      </div>

      <!-- SHARK SHOP MODAL (Reference-Matched Fullscreen Ocean Design) -->
      <div id="shop-modal" class="modal-backdrop shop-backdrop">
        <img class="shop-reef-decor left" src="assets/sprites/reef_coral_cluster.png" alt="" aria-hidden="true" />
        <img class="shop-reef-decor right" src="assets/sprites/reef_coral_cluster.png" alt="" aria-hidden="true" />

        <div class="shop-screen-shell">
          <div class="shop-top-bar">
            <div class="shop-title-group">
              <h2 class="shop-main-title">SHARK SHOP (${SHARK_SKINS.length})</h2>
              <svg class="shop-crest-badge" viewBox="0 0 56 56" fill="none" aria-hidden="true">
                <path d="M9 17L4 23L9 26L5 32L12 34L14 19L9 17Z" fill="url(#crestGold)" stroke="#6e3c00" stroke-width="1.8" stroke-linejoin="round"/>
                <path d="M47 17L52 23L47 26L51 32L44 34L42 19L47 17Z" fill="url(#crestGold)" stroke="#6e3c00" stroke-width="1.8" stroke-linejoin="round"/>
                <path d="M28 6L44 13V28C44 38.5 36.8 45.8 28 50C19.2 45.8 12 38.5 12 28V13L28 6Z" fill="url(#crestGold)" stroke="#6e3c00" stroke-width="2.6" stroke-linejoin="round"/>
                <path d="M28 10.5L40 15.8V27.6C40 35.8 34.4 41.6 28 45C21.6 41.6 16 35.8 16 27.6V15.8L28 10.5Z" fill="#133d63" stroke="#fff3a8" stroke-width="1.6"/>
                <path d="M18 29C21 24.5 26 22 33 22.5L38 20L35.5 25C37 27 37.5 29 36.5 31C32.5 31.5 29.5 31.5 26.5 30.8L24.5 35L22.8 30.8C20.8 30.5 19.2 30 18 29Z" fill="url(#crestGold)"/>
                <path d="M26 22.5L29 17L31.5 22.5H26Z" fill="url(#crestGold)"/>
                <defs>
                  <linearGradient id="crestGold" x1="28" y1="6" x2="28" y2="50" gradientUnits="userSpaceOnUse">
                    <stop stop-color="#fff8b8"/>
                    <stop offset="0.5" stop-color="#ffd038"/>
                    <stop offset="1" stop-color="#cc7908"/>
                  </linearGradient>
                </defs>
              </svg>
            </div>

            <div class="shop-currency-group">
              <div class="shop-currency-pill">
                <span class="shop-pill-icon shop-coin-medallion">$</span>
                <span id="shop-coins" class="text-outline-sm">0</span>
                <button id="btn-shop-coin-plus" class="shop-plus-btn" aria-label="Get More Coins">+</button>
              </div>
              <div class="shop-currency-pill gem-pill">
                <span class="shop-pill-icon">
                  <svg width="36" height="34" viewBox="0 0 40 36" fill="none" aria-hidden="true">
                    <path d="M10 4H30L38 14L20 34L2 14L10 4Z" fill="url(#gemGrad)" stroke="#0d526e" stroke-width="2.4" stroke-linejoin="round"/>
                    <path d="M10 4L14 14L20 34L26 14L30 4" stroke="#d4fbff" stroke-width="1.6" stroke-linejoin="round"/>
                    <path d="M2 14H38" stroke="#d4fbff" stroke-width="1.6"/>
                    <path d="M10 4L20 14L30 4" fill="rgba(255,255,255,0.35)"/>
                    <defs>
                      <linearGradient id="gemGrad" x1="20" y1="4" x2="20" y2="34" gradientUnits="userSpaceOnUse">
                        <stop stop-color="#b8ffff"/>
                        <stop offset="0.45" stop-color="#38d9e8"/>
                        <stop offset="1" stop-color="#0e7d9e"/>
                      </linearGradient>
                    </defs>
                  </svg>
                </span>
                <span id="shop-gems" class="text-outline-sm">0</span>
              </div>
              <button id="btn-close-shop" class="shop-close-btn" aria-label="Close Shark Shop">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M5 5L19 19M19 5L5 19" stroke="#ffffff" stroke-width="4" stroke-linecap="round"/>
                </svg>
              </button>
            </div>
          </div>

          <div class="shop-nav-bar" role="tablist" aria-label="Shark Shop Categories">
            <button class="shop-nav-tab active" data-shop-tab="all" role="tab">ALL SHARKS (${SHARK_SKINS.length})</button>
            <button class="shop-nav-tab" data-shop-tab="owned" role="tab">MY SHARKS</button>
            <button class="shop-nav-tab" data-shop-tab="specials" role="tab">SPECIALS</button>
            <button class="shop-nav-tab" data-shop-tab="upgrades" role="tab">UPGRADES</button>
          </div>

          <div id="shop-scroll-area" class="shop-scroll-area">
            <div id="shop-grid" class="shop-grid-4"></div>
          </div>
        </div>

        <div class="shop-bottom-banner">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect x="3" y="9" width="18" height="12" rx="2" fill="#f7be38" stroke="#6e3a00" stroke-width="1.8"/>
            <rect x="2" y="6" width="20" height="4.5" rx="1.5" fill="#ffe47a" stroke="#6e3a00" stroke-width="1.8"/>
            <rect x="10.2" y="6" width="3.6" height="15" fill="#ff5454"/>
            <path d="M12 6C10.5 3.2 7 2.8 7 5C7 6.2 9.5 6.4 12 6ZM12 6C13.5 3.2 17 2.8 17 5C17 6.2 14.5 6.4 12 6Z" fill="#ff5454" stroke="#6e3a00" stroke-width="1.4"/>
          </svg>
          <span><span style="color:#ffd84d">SPECIAL:</span> WATCH AN AD TO TRY SELECT SHARKS FOR 3 ROUNDS!</span>
        </div>
      </div>

      <!-- DAILY SPIN MODAL (EXACT REFERENCE DESIGN) -->
      <div id="spin-modal" class="modal-backdrop">
        <div class="spin-shell">
          <div class="spin-arch-header">
            <h2 class="spin-arch-title">DAILY SPIN</h2>
          </div>
          <div class="spin-panel">
            <button id="btn-close-spin" class="spin-close-btn" aria-label="Close Daily Spin">✕</button>
            <div class="wheel-wrap">
              <canvas id="spin-wheel-canvas" width="520" height="520"></canvas>
            </div>
            <div id="spin-result" class="spin-result-pill text-outline-sm"></div>
            <div class="spin-actions">
              <button id="btn-free-spin" class="glossy-btn btn-free-spin text-outline-sm">FREE SPIN!</button>
              <button id="btn-watch-spin" class="glossy-btn btn-watch-spin text-outline-sm">
                <span id="btn-watch-spin-top" class="btn-watch-spin-top">SPIN</span>
                <span id="btn-watch-spin-sub" class="btn-watch-spin-sub">
                  <span>(WATCH AD) - 3 LEFT</span>
                  <svg width="18" height="14" viewBox="0 0 22 16" fill="none" aria-hidden="true">
                    <rect x="1" y="1" width="20" height="14" rx="3" fill="#fff6cc" stroke="#6b3400" stroke-width="1.8"/>
                    <path d="M9 4.5L15 8L9 11.5V4.5Z" fill="#d96b00"/>
                  </svg>
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- LEADERBOARD MODAL (LAST MATCH) -->
      <div id="leaderboard-modal" class="modal-backdrop">
        <div class="ocean-panel modal-card" style="width:min(480px,92vw)">
          <div class="modal-header">
            <h2 class="modal-title text-outline-sm">LAST MATCH LEADERBOARD</h2>
            <button id="btn-close-leaderboard" class="glossy-btn btn-red icon-circle-btn" style="width:40px;height:40px;font-size:18px">✕</button>
          </div>
          <div id="leaderboard-list" class="modal-body"></div>
        </div>
      </div>

      <!-- SETTINGS MODAL -->
      <div id="settings-modal" class="modal-backdrop">
        <div class="ocean-panel gameover-card">
          <div class="modal-header" style="margin-bottom:10px">
            <h2 class="modal-title text-outline-sm" style="font-size:28px">SETTINGS</h2>
            <button id="btn-close-settings" class="glossy-btn btn-red icon-circle-btn" style="width:40px;height:40px;font-size:18px">✕</button>
          </div>
          <div class="btn-row" style="flex-direction:column;align-items:center;gap:12px">
            <div class="volume-row">
              <span class="font-display text-outline-sm" style="font-size:16px;color:#c8f3ff">VOLUME</span>
              <input id="settings-volume" class="volume-slider" type="range" min="0" max="100" value="85" aria-label="Master Volume" />
            </div>
            <button id="btn-settings-mute" class="glossy-btn btn-blue text-outline-sm" style="font-size:18px;min-width:190px">SOUND: ON</button>
            <div style="font-size:13px;color:#b8f0ff;margin-top:4px">Controls: Drag Left Thumb / Mouse / WASD • Space or Boost Button • Scroll to Zoom</div>
          </div>
        </div>
      </div>

      <!-- DAILY REWARDS & MISSIONS MODAL -->
      <div id="missions-modal" class="modal-backdrop">
        <div class="ocean-panel modal-card" style="width:min(580px,94vw)">
          <div class="modal-header">
            <div>
              <h2 class="modal-title text-outline-sm">DAILY REWARDS &amp; MISSIONS</h2>
              <div style="font-size:12px;color:#c8f3ff;margin-top:2px">7-Day Streak Gifts + Daily Missions • Coins, Gems &amp; Power-Ups!</div>
            </div>
            <button id="btn-close-missions" class="glossy-btn btn-red icon-circle-btn" style="width:40px;height:40px;font-size:18px">✕</button>
          </div>
          <div id="missions-list" class="modal-body"></div>
        </div>
      </div>

      <!-- PAUSE MODAL -->
      <div id="pause-modal" class="modal-backdrop">
        <div class="ocean-panel gameover-card">
          <h2 class="modal-title text-outline-sm" style="font-size:34px;margin-bottom:10px">PAUSED</h2>
          <div id="pause-match-info" class="pause-match-info font-display text-outline-sm"></div>
          <div class="btn-row" style="flex-direction:column;align-items:center">
            <button id="btn-resume" class="glossy-btn btn-play text-outline" style="height:56px;font-size:26px;min-width:210px">RESUME</button>
            <div class="volume-row">
              <span class="font-display text-outline-sm" style="font-size:15px;color:#c8f3ff">VOLUME</span>
              <input id="pause-volume" class="volume-slider" type="range" min="0" max="100" value="85" aria-label="Volume" />
            </div>
            <div class="btn-row" style="margin-top:4px">
              <button id="btn-pause-mute" class="glossy-btn btn-blue text-outline-sm" style="font-size:17px">SOUND: ON</button>
              <button id="btn-pause-lobby" class="glossy-btn btn-red text-outline-sm" style="font-size:17px">LOBBY</button>
            </div>
          </div>
        </div>
      </div>

      <!-- POST-BANNER END SCREEN MODAL (Shown 2s after both Victory and Defeat banners) -->
      <div id="revive-modal" class="modal-backdrop">
        <div id="end-result-shell" class="end-result-shell">
          <!-- Header: Victory Golden Crown Ribbon OR Defeat CHOMPED! Red Ribbon with Cracked Crown & Shark Fins/Teeth -->
          <div id="end-result-header" class="end-result-header">
            <div id="end-header-victory" class="end-header-victory">
              <svg class="end-result-crown" width="92" height="58" viewBox="0 0 110 68" fill="none" aria-hidden="true">
                <defs>
                  <linearGradient id="resCrownG" x1="55" y1="8" x2="55" y2="62" gradientUnits="userSpaceOnUse">
                    <stop stop-color="#fff8b0"/>
                    <stop offset="0.52" stop-color="#ffd02b"/>
                    <stop offset="1" stop-color="#cc6f00"/>
                  </linearGradient>
                </defs>
                <path d="M16 56L8 20L36 36L55 10L74 36L102 20L94 56H16Z" fill="url(#resCrownG)" stroke="#5c2800" stroke-width="5" stroke-linejoin="round"/>
                <rect x="16" y="51" width="78" height="11" rx="5" fill="#f5a814" stroke="#5c2800" stroke-width="4"/>
                <circle cx="8" cy="18" r="5.5" fill="#fff294" stroke="#5c2800" stroke-width="2.8"/>
                <circle cx="55" cy="9" r="6.5" fill="#fff294" stroke="#5c2800" stroke-width="2.8"/>
                <circle cx="102" cy="18" r="5.5" fill="#fff294" stroke="#5c2800" stroke-width="2.8"/>
                <circle cx="55" cy="42" r="5.5" fill="#ff3b4e" stroke="#5c2800" stroke-width="2.2"/>
                <circle cx="34" cy="45" r="3.8" fill="#42e3ff" stroke="#5c2800" stroke-width="2"/>
                <circle cx="76" cy="45" r="3.8" fill="#42e3ff" stroke="#5c2800" stroke-width="2"/>
              </svg>
              <div id="end-result-ribbon" class="end-result-ribbon is-victory">
                <span id="end-result-title" class="end-result-title text-outline">APEX VICTORY!</span>
              </div>
            </div>

            <div id="end-header-defeat" class="end-header-defeat" style="display:none">
              <svg class="end-chomped-svg" viewBox="0 0 480 156" fill="none" aria-hidden="true">
                <defs>
                  <linearGradient id="chmpRedMain" x1="240" y1="62" x2="240" y2="140" gradientUnits="userSpaceOnUse">
                    <stop stop-color="#ff6b6b"/>
                    <stop offset="0.46" stop-color="#dc2226"/>
                    <stop offset="1" stop-color="#8a0a12"/>
                  </linearGradient>
                  <linearGradient id="chmpFinBg" x1="0" y1="54" x2="0" y2="144" gradientUnits="userSpaceOnUse">
                    <stop stop-color="#4ea2e6"/>
                    <stop offset="0.52" stop-color="#1c5694"/>
                    <stop offset="1" stop-color="#0a2547"/>
                  </linearGradient>
                  <linearGradient id="chmpCrownG" x1="240" y1="10" x2="240" y2="68" gradientUnits="userSpaceOnUse">
                    <stop stop-color="#fff49e"/>
                    <stop offset="0.52" stop-color="#f2b21b"/>
                    <stop offset="1" stop-color="#9e5604"/>
                  </linearGradient>
                </defs>
                <!-- Shark Fin Wings Behind Ribbon -->
                <path d="M88 94C44 90 18 70 8 48C46 54 74 68 102 78Z" fill="url(#chmpFinBg)" stroke="#071a33" stroke-width="5" stroke-linejoin="round"/>
                <path d="M94 114C56 120 32 132 22 148C56 142 82 132 108 122Z" fill="url(#chmpFinBg)" stroke="#071a33" stroke-width="4.5" stroke-linejoin="round"/>
                <path d="M392 94C436 90 462 70 472 48C434 54 406 68 378 78Z" fill="url(#chmpFinBg)" stroke="#071a33" stroke-width="5" stroke-linejoin="round"/>
                <path d="M386 114C424 120 448 132 458 148C424 142 398 132 372 122Z" fill="url(#chmpFinBg)" stroke="#071a33" stroke-width="4.5" stroke-linejoin="round"/>
                <!-- Shark Teeth Peeking Behind Top & Bottom of Ribbon -->
                <path d="M116 68L130 40L148 66Z" fill="#ffffff" stroke="#132c47" stroke-width="3.2" stroke-linejoin="round"/>
                <path d="M150 64L164 42L178 63Z" fill="#f2f9ff" stroke="#132c47" stroke-width="3" stroke-linejoin="round"/>
                <path d="M302 63L316 42L330 64Z" fill="#f2f9ff" stroke="#132c47" stroke-width="3" stroke-linejoin="round"/>
                <path d="M332 66L350 40L364 68Z" fill="#ffffff" stroke="#132c47" stroke-width="3.2" stroke-linejoin="round"/>
                <path d="M132 130L146 150L160 128Z" fill="#ffffff" stroke="#132c47" stroke-width="3" stroke-linejoin="round"/>
                <path d="M320 128L334 150L348 130Z" fill="#ffffff" stroke="#132c47" stroke-width="3" stroke-linejoin="round"/>
                <!-- Tattered Red CHOMPED! Ribbon with Bite Notches -->
                <path d="M62 72L116 64L130 75L146 62C206 56 274 56 334 62L350 75L364 64L418 72L398 134L362 128L348 138L332 126C272 122 208 122 148 126L132 138L118 128L82 134L62 72Z" fill="url(#chmpRedMain)" stroke="#42060a" stroke-width="6" stroke-linejoin="round"/>
                <path d="M84 80C152 68 328 68 396 80" stroke="#ffb3b3" stroke-width="3.5" stroke-linecap="round" opacity="0.65"/>
                <!-- Cracked Golden Crown Perched on Top -->
                <g transform="rotate(-6 240 44)">
                  <path d="M188 64L178 24L212 42L236 12L244 39L234 64H188Z" fill="url(#chmpCrownG)" stroke="#4a2100" stroke-width="4.5" stroke-linejoin="round"/>
                  <path d="M246 39L256 16L274 43L304 25L294 64H244L246 39Z" fill="url(#chmpCrownG)" stroke="#4a2100" stroke-width="4.5" stroke-linejoin="round"/>
                  <path d="M238 20L232 39L244 47L236 64" stroke="#3b1800" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>
                  <rect x="190" y="59" width="102" height="10" rx="4" fill="#d98c0e" stroke="#4a2100" stroke-width="3.5"/>
                  <circle cx="178" cy="22" r="5" fill="#fff294" stroke="#4a2100" stroke-width="2.5"/>
                  <circle cx="304" cy="23" r="5" fill="#fff294" stroke="#4a2100" stroke-width="2.5"/>
                </g>
                <!-- Floating Crown Shards -->
                <path d="M164 16L174 23L163 28Z" fill="#ffd84d" stroke="#5c2800" stroke-width="1.8" stroke-linejoin="round"/>
                <path d="M312 14L324 21L314 27Z" fill="#ffd84d" stroke="#5c2800" stroke-width="1.8" stroke-linejoin="round"/>
                <!-- Bold CHOMPED! Title -->
                <text x="240" y="114" text-anchor="middle" fill="#ffffff" stroke="#45060b" stroke-width="9" paint-order="stroke" font-family="'Lilita One', sans-serif" font-size="50" letter-spacing="2.5">CHOMPED!</text>
              </svg>
            </div>
          </div>

          <!-- Blue & Gold Framed Stats & Rewards Card -->
          <div id="end-result-panel" class="end-result-panel">
            <div id="revive-subtitle" class="defeat-reason-pill text-outline-sm">EATEN BY A BIGGER SHARK!</div>

            <div class="end-stats-grid">
              <!-- Card 1: FINAL RANK with Silver/Gold Trophy Star Badge -->
              <div class="end-stat-box">
                <div class="end-stat-label">FINAL RANK</div>
                <div class="end-stat-val-row">
                  <svg id="end-rank-badge-icon" class="end-stat-icon" width="24" height="24" viewBox="0 0 28 28" fill="none" aria-hidden="true">
                    <path d="M8 5H20V12C20 15.6 17.3 18.2 14 18.2C10.7 18.2 8 15.6 8 12V5Z" fill="#dce9f5" stroke="#18324d" stroke-width="2.2" stroke-linejoin="round"/>
                    <path d="M8 7H4.5C4.5 10.5 6 12.6 8 13" stroke="#b8cde0" stroke-width="2.2" stroke-linecap="round"/>
                    <path d="M20 7H23.5C23.5 10.5 22 12.6 20 13" stroke="#b8cde0" stroke-width="2.2" stroke-linecap="round"/>
                    <rect x="12" y="18" width="4" height="3.5" fill="#b8cde0" stroke="#18324d" stroke-width="1.6"/>
                    <rect x="8.5" y="21.5" width="11" height="3" rx="1.2" fill="#9fb6cc" stroke="#18324d" stroke-width="1.8"/>
                    <path d="M14 8L15 10.2L17.3 10.5L15.6 12L16.1 14.3L14 13.1L11.9 14.3L12.4 12L10.7 10.5L13 10.2L14 8Z" fill="#ffd94a" stroke="#7a4200" stroke-width="0.9"/>
                  </svg>
                  <div id="defeat-stat-rank" class="end-stat-val text-outline-sm">#1</div>
                </div>
              </div>

              <!-- Card 2: SHARKS EATEN with Shark Icon -->
              <div class="end-stat-box">
                <div class="end-stat-label">SHARKS EATEN</div>
                <div class="end-stat-val-row">
                  <svg class="end-stat-icon" width="26" height="22" viewBox="0 0 32 24" fill="none" aria-hidden="true">
                    <path d="M4 13C8 7 15 5 22 7L27 3L25 9C28 11 29.5 13 30 14C26 17 20 18.5 13 17.5L8 21L9 16.5C6.2 15.8 4.6 14.6 4 13Z" fill="#68c9ff" stroke="#0c2c52" stroke-width="2.2" stroke-linejoin="round"/>
                    <path d="M14 6.5L17.5 1.5L19.5 6.8Z" fill="#4aa8e8" stroke="#0c2c52" stroke-width="2" stroke-linejoin="round"/>
                    <circle cx="9.5" cy="11.5" r="1.4" fill="#091f3a"/>
                    <path d="M6.5 14.2L9.5 14.8L8.2 16Z" fill="#ffffff"/>
                  </svg>
                  <div id="defeat-stat-kills" class="end-stat-val text-outline-sm">0</div>
                </div>
              </div>

              <!-- Card 3: MAX SIZE with Fin + Measuring Tape Icon -->
              <div class="end-stat-box">
                <div class="end-stat-label">MAX SIZE</div>
                <div class="end-stat-size-row">
                  <svg class="end-stat-icon end-stat-size-icon" width="24" height="24" viewBox="0 0 28 28" fill="none" aria-hidden="true">
                    <path d="M7 18C8 10 13 5 19 4C17 9 17.5 14 20 18H7Z" fill="#5ec8ff" stroke="#0b2a4a" stroke-width="2.2" stroke-linejoin="round"/>
                    <rect x="3" y="18.5" width="22" height="6" rx="2" fill="#ffd43b" stroke="#5c3000" stroke-width="2"/>
                    <path d="M7.5 18.5V21.5M11.5 18.5V21M15.5 18.5V21.5M19.5 18.5V21" stroke="#5c3000" stroke-width="1.6" stroke-linecap="round"/>
                  </svg>
                  <div class="end-stat-size-text">
                    <div id="defeat-stat-size-tier" class="end-stat-val end-stat-tier text-outline-sm">REEF PUP</div>
                    <div id="defeat-stat-length" class="end-stat-sub">0m</div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Gold Reward Box with +X GOLD COINS, +15 GEMS and 2X COINS (Watch Ad) button -->
            <div class="end-reward-box">
              <div class="end-reward-left">
                <span class="end-reward-coin-icon" aria-hidden="true">
                  <svg width="36" height="36" viewBox="0 0 44 44" fill="none">
                    <circle cx="22" cy="22" r="19.5" fill="url(#endCoinRim)" stroke="#5c2800" stroke-width="3"/>
                    <circle cx="22" cy="22" r="14.5" fill="url(#endCoinFace)" stroke="#b86b04" stroke-width="2"/>
                    <text x="22" y="29" text-anchor="middle" fill="#7a3b00" font-family="'Lilita One', sans-serif" font-size="22">$</text>
                    <defs>
                      <linearGradient id="endCoinRim" x1="10" y1="6" x2="34" y2="38" gradientUnits="userSpaceOnUse">
                        <stop stop-color="#fff49a"/>
                        <stop offset="0.5" stop-color="#f7be24"/>
                        <stop offset="1" stop-color="#c97204"/>
                      </linearGradient>
                      <radialGradient id="endCoinFace" cx="0.35" cy="0.3" r="0.7">
                        <stop stop-color="#ffef8a"/>
                        <stop offset="0.6" stop-color="#f5b818"/>
                        <stop offset="1" stop-color="#d68206"/>
                      </radialGradient>
                    </defs>
                  </svg>
                </span>
                <div class="end-reward-text-wrap">
                  <div id="end-reward-coins" class="end-reward-coins text-outline-sm">+300 GOLD COINS</div>
                  <div class="end-reward-sub">MATCH REWARD • +${MATCH_GEM_REWARD} 💎 GEMS</div>
                </div>
              </div>
              <button id="btn-end-double-coins" class="glossy-btn end-double-btn text-outline-sm">
                <svg width="20" height="15" viewBox="0 0 22 16" fill="none" aria-hidden="true">
                  <rect x="1" y="1" width="20" height="14" rx="3" fill="#fff6cc" stroke="#145c0c" stroke-width="1.8"/>
                  <path d="M9 4.5L15 8L9 11.5V4.5Z" fill="#1b8c10"/>
                </svg>
                <span id="btn-end-double-label">2X COINS</span>
              </button>
            </div>

            <!-- Action Buttons: Full-Width Watch Ad to Revive (on defeat, 1x per run) + HOME (blue) & PLAY AGAIN (green) -->
            <div class="defeat-actions">
              <button id="btn-revive-now" class="glossy-btn btn-gold btn-defeat-revive text-outline-sm">
                <svg width="22" height="16" viewBox="0 0 22 16" fill="none" aria-hidden="true">
                  <rect x="1" y="1" width="20" height="14" rx="3" fill="#fff6cc" stroke="#6b3400" stroke-width="1.8"/>
                  <path d="M9 4.5L15 8L9 11.5V4.5Z" fill="#cc6600"/>
                </svg>
                <span>WATCH AD TO REVIVE</span>
              </button>
              <div class="defeat-secondary-row">
                <button id="btn-defeat-home" class="glossy-btn btn-blue-gold defeat-sec-btn text-outline-sm">HOME</button>
                <button id="btn-defeat-play-again" class="glossy-btn btn-play defeat-sec-btn defeat-play-again-btn text-outline-sm">PLAY AGAIN</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- GAME OVER / VICTORY BANNER-ONLY MODAL (Shown for 2s before Post-Banner Result Screen) -->
      <div id="gameover-modal" class="modal-backdrop">
        <div id="gameover-card" class="end-banner-card">
          <!-- VICTORY! #1 APEX PREDATOR RIBBON BANNER (Shown on Win in Any Mode) -->
          <div id="victory-banner-wrap" class="victory-banner-wrap" style="display:none">
            <div class="victory-sunburst" aria-hidden="true"></div>
            <svg class="victory-banner-svg" viewBox="0 0 560 220" fill="none" aria-hidden="true">
              <defs>
                <linearGradient id="vicGoldMain" x1="280" y1="68" x2="280" y2="148" gradientUnits="userSpaceOnUse">
                  <stop stop-color="#fff6a8"/>
                  <stop offset="0.45" stop-color="#ffd02b"/>
                  <stop offset="1" stop-color="#d97b04"/>
                </linearGradient>
                <linearGradient id="vicGoldSub" x1="280" y1="146" x2="280" y2="196" gradientUnits="userSpaceOnUse">
                  <stop stop-color="#ffe76e"/>
                  <stop offset="0.55" stop-color="#f2a20e"/>
                  <stop offset="1" stop-color="#b85c00"/>
                </linearGradient>
                <linearGradient id="vicFinBlue" x1="0" y1="72" x2="0" y2="165" gradientUnits="userSpaceOnUse">
                  <stop stop-color="#7ce8ff"/>
                  <stop offset="0.5" stop-color="#2296e8"/>
                  <stop offset="1" stop-color="#0d4e94"/>
                </linearGradient>
                <linearGradient id="vicCrownG" x1="280" y1="14" x2="280" y2="74" gradientUnits="userSpaceOnUse">
                  <stop stop-color="#fff8b0"/>
                  <stop offset="0.55" stop-color="#ffd02b"/>
                  <stop offset="1" stop-color="#cc6f00"/>
                </linearGradient>
              </defs>
              <!-- Blue Shark-Fin Wings -->
              <path d="M98 118C54 114 26 92 14 66C52 72 82 86 112 96Z" fill="url(#vicFinBlue)" stroke="#09294d" stroke-width="5" stroke-linejoin="round"/>
              <path d="M104 134C64 138 38 152 24 172C60 166 90 154 118 144Z" fill="url(#vicFinBlue)" stroke="#09294d" stroke-width="4.5" stroke-linejoin="round"/>
              <path d="M462 118C506 114 534 92 546 66C508 72 478 86 448 96Z" fill="url(#vicFinBlue)" stroke="#09294d" stroke-width="5" stroke-linejoin="round"/>
              <path d="M456 134C496 138 522 152 536 172C500 166 470 154 442 144Z" fill="url(#vicFinBlue)" stroke="#09294d" stroke-width="4.5" stroke-linejoin="round"/>
              <!-- Sub-Ribbon (#1 APEX PREDATOR) -->
              <path d="M138 148H422L404 192H156L138 148Z" fill="url(#vicGoldSub)" stroke="#5c2800" stroke-width="5" stroke-linejoin="round"/>
              <!-- Main Curved Golden VICTORY! Ribbon -->
              <path d="M84 84C146 66 414 66 476 84L454 148C398 134 162 134 106 148L84 84Z" fill="url(#vicGoldMain)" stroke="#5c2800" stroke-width="6" stroke-linejoin="round"/>
              <path d="M102 92C160 77 400 77 458 92" stroke="#fffad1" stroke-width="4" stroke-linecap="round" opacity="0.82"/>
              <!-- Golden Crown on Top -->
              <path d="M226 70L214 26L252 46L280 14L308 46L346 26L334 70H226Z" fill="url(#vicCrownG)" stroke="#5c2800" stroke-width="5" stroke-linejoin="round"/>
              <rect x="228" y="65" width="104" height="12" rx="5" fill="#f5a814" stroke="#5c2800" stroke-width="4"/>
              <circle cx="214" cy="24" r="6" fill="#fff294" stroke="#5c2800" stroke-width="3"/>
              <circle cx="280" cy="12" r="7" fill="#fff294" stroke="#5c2800" stroke-width="3"/>
              <circle cx="346" cy="24" r="6" fill="#fff294" stroke="#5c2800" stroke-width="3"/>
              <circle cx="280" cy="52" r="6.5" fill="#ff3d4e" stroke="#5c2800" stroke-width="2.5"/>
              <!-- Sparkles & Ocean Bubbles -->
              <path d="M158 32L163 45L176 50L163 55L158 68L153 55L140 50L153 45L158 32Z" fill="#fff7a8" stroke="#8a4b00" stroke-width="2"/>
              <path d="M406 28L411 41L424 46L411 51L406 64L401 51L388 46L401 41L406 28Z" fill="#fff7a8" stroke="#8a4b00" stroke-width="2"/>
              <circle cx="76" cy="48" r="9" fill="rgba(168,240,255,0.65)" stroke="#ffffff" stroke-width="2.5"/>
              <circle cx="486" cy="52" r="10" fill="rgba(168,240,255,0.65)" stroke="#ffffff" stroke-width="2.5"/>
              <circle cx="116" cy="182" r="7" fill="rgba(168,240,255,0.65)" stroke="#ffffff" stroke-width="2"/>
              <circle cx="446" cy="184" r="8" fill="rgba(168,240,255,0.65)" stroke="#ffffff" stroke-width="2"/>
              <!-- Crisp Vector Text -->
              <text x="280" y="125" text-anchor="middle" fill="#ffffff" stroke="#5c2800" stroke-width="9" paint-order="stroke" font-family="'Lilita One', sans-serif" font-size="56" letter-spacing="3">VICTORY!</text>
              <text x="280" y="178" text-anchor="middle" fill="#fff9db" stroke="#4f1e00" stroke-width="5.5" paint-order="stroke" font-family="'Lilita One', sans-serif" font-size="24" letter-spacing="1.5">#1 APEX PREDATOR</text>
            </svg>
          </div>
          <!-- CHOMPED! DEFEATED TATTERED RED RIBBON BANNER (Shown on Loss in Any Mode) -->
          <div id="defeat-banner-wrap" class="defeat-banner-wrap" style="display:none">
            <svg class="defeat-banner-svg" viewBox="0 0 560 225" fill="none" aria-hidden="true">
              <defs>
                <linearGradient id="defRedMain" x1="280" y1="70" x2="280" y2="152" gradientUnits="userSpaceOnUse">
                  <stop stop-color="#ff6b6b"/>
                  <stop offset="0.48" stop-color="#d92626"/>
                  <stop offset="1" stop-color="#8c0d14"/>
                </linearGradient>
                <linearGradient id="defRedSub" x1="280" y1="150" x2="280" y2="198" gradientUnits="userSpaceOnUse">
                  <stop stop-color="#c92228"/>
                  <stop offset="1" stop-color="#6e0a10"/>
                </linearGradient>
                <linearGradient id="defFinDark" x1="0" y1="72" x2="0" y2="170" gradientUnits="userSpaceOnUse">
                  <stop stop-color="#3c7cb8"/>
                  <stop offset="0.55" stop-color="#194473"/>
                  <stop offset="1" stop-color="#0b2342"/>
                </linearGradient>
                <linearGradient id="defCrownCracked" x1="280" y1="16" x2="280" y2="74" gradientUnits="userSpaceOnUse">
                  <stop stop-color="#ffe785"/>
                  <stop offset="0.55" stop-color="#d99a18"/>
                  <stop offset="1" stop-color="#8c4e04"/>
                </linearGradient>
              </defs>
              <!-- Dark-Blue Shark-Fin Wings -->
              <path d="M98 118C52 114 24 94 14 70C52 76 82 88 112 98Z" fill="url(#defFinDark)" stroke="#07182e" stroke-width="5" stroke-linejoin="round"/>
              <path d="M104 136C64 142 38 156 26 174C62 168 90 156 118 146Z" fill="url(#defFinDark)" stroke="#07182e" stroke-width="4.5" stroke-linejoin="round"/>
              <path d="M462 118C508 114 536 94 546 70C508 76 478 88 448 98Z" fill="url(#defFinDark)" stroke="#07182e" stroke-width="5" stroke-linejoin="round"/>
              <path d="M456 136C496 142 522 156 534 174C498 168 470 156 442 146Z" fill="url(#defFinDark)" stroke="#07182e" stroke-width="4.5" stroke-linejoin="round"/>
              <!-- Sub-Ribbon (DEFEATED) -->
              <path d="M158 150H402L388 194L340 190L310 195L255 191L210 195L172 194L158 150Z" fill="url(#defRedSub)" stroke="#3d060a" stroke-width="5" stroke-linejoin="round"/>
              <!-- Tattered Red CHOMPED! Ribbon with Bite Notches -->
              <path d="M84 86L138 77L152 88L168 74C232 69 328 69 392 74L406 86L422 77L476 86L454 148L416 142L402 152L386 140C320 136 240 136 174 140L158 152L144 142L106 148L84 86Z" fill="url(#defRedMain)" stroke="#42070b" stroke-width="6" stroke-linejoin="round"/>
              <!-- Cracked Golden Crown on Top (tilted & fractured) -->
              <g transform="rotate(-5 280 50)">
                <path d="M226 70L216 28L252 47L276 16L284 44L274 70H226Z" fill="url(#defCrownCracked)" stroke="#4a2100" stroke-width="4.8" stroke-linejoin="round"/>
                <path d="M286 44L296 20L314 48L346 29L336 70H284L286 44Z" fill="url(#defCrownCracked)" stroke="#4a2100" stroke-width="4.8" stroke-linejoin="round"/>
                <path d="M278 24L272 44L284 52L276 70" stroke="#3b1800" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
                <rect x="228" y="65" width="106" height="11" rx="4" fill="#c9800c" stroke="#4a2100" stroke-width="3.8"/>
              </g>
              <!-- Flying Shark Teeth & Crown Shards -->
              <path d="M182 36L196 52L176 54Z" fill="#ffffff" stroke="#18324d" stroke-width="2.5" stroke-linejoin="round"/>
              <path d="M380 32L394 48L374 50Z" fill="#ffffff" stroke="#18324d" stroke-width="2.5" stroke-linejoin="round"/>
              <path d="M352 18L364 26L354 32Z" fill="#ffd238" stroke="#5c2800" stroke-width="2" stroke-linejoin="round"/>
              <path d="M204 20L214 28L202 34Z" fill="#ffd238" stroke="#5c2800" stroke-width="2" stroke-linejoin="round"/>
              <!-- Ocean Bubbles -->
              <circle cx="80" cy="52" r="9" fill="rgba(160,224,255,0.55)" stroke="#ffffff" stroke-width="2.2"/>
              <circle cx="484" cy="56" r="10" fill="rgba(160,224,255,0.55)" stroke="#ffffff" stroke-width="2.2"/>
              <circle cx="118" cy="184" r="7" fill="rgba(160,224,255,0.55)" stroke="#ffffff" stroke-width="2"/>
              <circle cx="444" cy="186" r="8" fill="rgba(160,224,255,0.55)" stroke="#ffffff" stroke-width="2"/>
              <!-- Crisp Vector Text -->
              <text x="280" y="128" text-anchor="middle" fill="#ffffff" stroke="#45060b" stroke-width="9" paint-order="stroke" font-family="'Lilita One', sans-serif" font-size="54" letter-spacing="2.5">CHOMPED!</text>
              <text x="280" y="180" text-anchor="middle" fill="#ffd4d4" stroke="#3d0509" stroke-width="5" paint-order="stroke" font-family="'Lilita One', sans-serif" font-size="25" letter-spacing="2">DEFEATED</text>
            </svg>
          </div>
        </div>
      </div>

      <!-- MARKETPLACE MODAL (WATCH ADS FOR GOLD COINS & GEMS + NO ADS PASS) -->
      <div id="marketplace-modal" class="modal-backdrop">
        <div class="ocean-panel marketplace-panel">
          <div class="marketplace-header">
            <div class="marketplace-title-wrap">
              <h2 class="marketplace-title text-outline-sm">MARKETPLACE</h2>
              <div class="marketplace-subtitle">Watch short ads to claim free Gold Coins &amp; Gems!</div>
            </div>
            <div class="marketplace-header-right">
              <div class="modes-coin-pill">
                <span class="modes-coin-icon">$</span>
                <span id="marketplace-coins" class="text-outline-sm">0</span>
              </div>
              <div class="marketplace-gem-pill">
                <svg width="24" height="22" viewBox="0 0 40 36" fill="none" aria-hidden="true">
                  <path d="M10 4H30L38 14L20 34L2 14L10 4Z" fill="#4ce8ff" stroke="#083254" stroke-width="2.8" stroke-linejoin="round"/>
                  <path d="M2 14H38" stroke="#d4fbff" stroke-width="1.8"/>
                </svg>
                <span id="marketplace-gems" class="text-outline-sm">0</span>
              </div>
              <button id="btn-close-marketplace" class="modes-close-btn marketplace-close-btn" aria-label="Close Marketplace">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M5.5 5.5L18.5 18.5M18.5 5.5L5.5 18.5" stroke="#ffffff" stroke-width="4.5" stroke-linecap="round"/>
                </svg>
              </button>
            </div>
          </div>
          <div id="marketplace-grid" class="marketplace-grid"></div>
        </div>
      </div>

      <!-- SIMULATED INTERSTITIAL & REWARDED AD OVERLAY -->
      <div id="ad-interstitial-modal" class="modal-backdrop">
        <div class="ad-overlay-card">
          <div class="ad-top-bar">
            <span id="ad-type-badge" class="ad-type-badge text-outline-sm">AD BREAK</span>
            <span id="ad-countdown" class="ad-countdown-pill text-outline-sm">4s</span>
          </div>
          <h2 id="ad-headline" class="ad-headline text-outline">We will be back in a moment...</h2>
          <div id="ad-reward-preview" class="ad-reward-preview text-outline-sm"></div>
          <div id="ad-sponsor-stage" class="ad-sponsor-stage">
            <div id="ad-sponsor-icon" class="ad-sponsor-icon"></div>
            <div class="ad-sponsor-copy">
              <div id="ad-sponsor-kicker" class="ad-sponsor-kicker">SPONSORED • OCEAN FUEL</div>
              <div id="ad-sponsor-title" class="ad-sponsor-title text-outline-sm">REEF RUSH ENERGY</div>
              <div id="ad-sponsor-desc" class="ad-sponsor-desc">Electrify your boost trail with crisp tropical currents!</div>
            </div>
          </div>
          <div class="ad-progress-track">
            <div id="ad-progress-fill" class="ad-progress-fill"></div>
          </div>
          <div id="ad-footer-note" class="ad-footer-note">Returning to Shark.io shortly...</div>
        </div>
      </div>
    `;

    this.lobbyEl = this.q('#lobby-screen');
    this.hudEl = this.q('#hud-screen');
    this.playModeOverlayEl = this.q('#play-mode-overlay');
    this.modesModal = this.q('#modes-modal');
    this.upgradesModal = this.q('#upgrades-modal');
    this.marketplaceModal = this.q('#marketplace-modal');
    this.adModal = this.q('#ad-interstitial-modal');
    this.shopModal = this.q('#shop-modal');
    this.spinModal = this.q('#spin-modal');
    this.missionsModal = this.q('#missions-modal');
    this.leaderboardModal = this.q('#leaderboard-modal');
    this.settingsModal = this.q('#settings-modal');
    this.pauseModal = this.q('#pause-modal');
    this.reviveModal = this.q('#revive-modal');
    this.gameoverModal = this.q('#gameover-modal');
    this.lobbyToastEl = this.q('#lobby-toast');

    this.lobbyCanvas = this.q('#lobby-scene-canvas') as HTMLCanvasElement;
    this.lobbyCoinsEl = this.q('#lobby-coins');
    this.lobbyGemsEl = this.q('#lobby-gems');
    this.lobbyRankEl = this.q('#lobby-rank');
    this.lobbyXpFillEl = this.q('#lobby-xp-fill');
    this.lobbyModeNameEl = this.root.querySelector('#lobby-mode-name');
    this.modesCoinsEl = this.q('#modes-coins');
    this.upgradesCoinsEl = this.q('#upgrades-coins');
    this.marketplaceCoinsEl = this.q('#marketplace-coins');
    this.marketplaceGemsEl = this.q('#marketplace-gems');
    this.hudCoinsEl = this.q('#hud-coins');
    this.hudModePillEl = this.q('#hud-mode-pill');
    this.lbAliveEl = this.q('#lb-alive');
    this.lbRowsEl = this.q('#lb-rows');
    this.lbFooterEl = this.q('#lb-footer');
    this.powerupBarEl = this.q('#powerup-bar');
    this.eventBannerEl = this.q('#event-banner');
    this.minimapCanvas = this.q('#minimap-canvas') as HTMLCanvasElement;
    this.minimapCtx = this.minimapCanvas.getContext('2d')!;
    this.spinBadgeEl = this.q('#spin-badge');
    this.missionsDotEl = this.q('#missions-dot');
    this.boostBtnEl = this.q('#boost-btn');
    this.emoteBtnEl = this.q('#emote-btn');
    this.emotePickerEl = this.q('#emote-picker');
    this.joyBaseEl = this.q('#joystick-base');
    this.joyKnobEl = this.q('#joystick-knob');
  }

  private q(sel: string): HTMLElement {
    return this.root.querySelector(sel) as HTMLElement;
  }

  private bindControls(): void {
    // Primary PLAY button -> opens the SELECT GAME MODE modal
    this.q('#btn-play').addEventListener('click', () => {
      this.sound.unlockAndStartBgm();
      this.sound.play('click');
      this.openModesModal();
    });
    this.q('#btn-play-mode-back').addEventListener('click', () => {
      this.sound.play('click');
      this.closePlayModeOverlay();
    });
    this.q('#btn-play-mode-start').addEventListener('click', () => {
      this.sound.unlockAndStartBgm();
      this.sound.play('click');
      const selected = this.save.data.selectedMode ?? 'classic';
      const modeToStart: GameModeId = this.isModeUnlocked(selected) ? selected : 'classic';
      this.closeAllModals();
      this.scene.startRun(modeToStart);
    });

    // SELECT GAME MODE modal controls
    this.root.querySelector('#btn-modes')?.addEventListener('click', () => {
      this.sound.unlockAndStartBgm();
      this.sound.play('click');
      this.openModesModal();
    });
    this.q('#btn-close-modes').addEventListener('click', () => {
      this.sound.play('click');
      this.modesModal.style.display = 'none';
    });
    this.q('#btn-modes-play-now').addEventListener('click', () => {
      this.sound.unlockAndStartBgm();
      this.sound.play('click');
      this.closeAllModals();
      this.scene.startRun(this.save.data.selectedMode ?? 'classic');
    });

    // SHARK UPGRADES modal controls
    this.q('#btn-upgrades').addEventListener('click', () => {
      this.sound.unlockAndStartBgm();
      this.sound.play('click');
      this.openUpgradesModal();
    });
    this.q('#btn-close-upgrades').addEventListener('click', () => {
      this.sound.play('click');
      this.upgradesModal.style.display = 'none';
    });

    // Audio & Settings sync
    const syncMuteUI = () => {
      const m = this.sound.isMuted();
      this.q('#btn-pause-mute').textContent = m ? 'SOUND: OFF' : 'SOUND: ON';
      this.q('#btn-settings-mute').textContent = m ? 'SOUND: OFF' : 'SOUND: ON';
    };
    const pauseVolSlider = this.q('#pause-volume') as HTMLInputElement;
    const settingsVolSlider = this.q('#settings-volume') as HTMLInputElement;
    const onVolChange = (val: string) => {
      pauseVolSlider.value = val;
      settingsVolSlider.value = val;
      this.sound.setMasterVolume(Number(val) / 100);
    };
    pauseVolSlider.addEventListener('input', () => onVolChange(pauseVolSlider.value));
    settingsVolSlider.addEventListener('input', () => onVolChange(settingsVolSlider.value));

    this.q('#btn-pause-mute').addEventListener('click', () => {
      this.sound.toggleMute();
      syncMuteUI();
    });
    this.q('#btn-settings-mute').addEventListener('click', () => {
      this.sound.unlockAndStartBgm();
      this.sound.toggleMute();
      syncMuteUI();
    });
    syncMuteUI();

    // Settings modal
    this.q('#btn-settings').addEventListener('click', () => {
      this.sound.unlockAndStartBgm();
      this.sound.play('click');
      this.settingsModal.style.display = 'flex';
    });
    this.q('#btn-close-settings').addEventListener('click', () => {
      this.sound.play('click');
      this.settingsModal.style.display = 'none';
    });

    // Top-right coin '+' button -> opens Marketplace for free Watch-Ad Coins & Gems
    this.q('#btn-coin-plus').addEventListener('click', () => {
      this.sound.unlockAndStartBgm();
      this.sound.play('click');
      this.openMarketplaceModal();
    });

    // Top-right gem '+' button -> opens Marketplace for free Watch-Ad Gems & Coins
    this.q('#btn-gem-plus').addEventListener('click', () => {
      this.sound.unlockAndStartBgm();
      this.sound.play('click');
      this.openMarketplaceModal();
    });

    // Right sidebar MARKETPLACE button -> opens Marketplace modal
    this.q('#btn-marketplace').addEventListener('click', () => {
      this.sound.unlockAndStartBgm();
      this.sound.play('click');
      this.openMarketplaceModal();
    });
    this.q('#btn-close-marketplace').addEventListener('click', () => {
      this.sound.play('click');
      this.marketplaceModal.style.display = 'none';
    });

    // Left sidebar REMOVE ADS button -> immediately grants Remove Ads for free
    this.q('#btn-no-ads').addEventListener('click', () => {
      this.sound.unlockAndStartBgm();
      this.sound.play('click');
      this.activateRemoveAds(false);
    });

    // Top-left Profile Badge -> opens Last Match Leaderboard
    this.q('#btn-profile-badge').addEventListener('click', () => {
      this.sound.unlockAndStartBgm();
      this.sound.play('click');
      this.renderLeaderboardModal();
      this.leaderboardModal.style.display = 'flex';
    });

    // Shop modal
    this.q('#btn-shop').addEventListener('click', () => {
      this.sound.unlockAndStartBgm();
      this.sound.play('click');
      this.shopTab = 'all';
      this.renderShop();
      this.shopModal.style.display = 'flex';
    });
    this.q('#btn-close-shop').addEventListener('click', () => {
      this.sound.play('click');
      this.shopModal.style.display = 'none';
    });
    this.q('#btn-shop-coin-plus').addEventListener('click', () => {
      this.sound.play('click');
      this.shopModal.style.display = 'none';
      this.openMarketplaceModal();
    });
    this.shopModal.querySelectorAll<HTMLButtonElement>('.shop-nav-tab').forEach((tabBtn) => {
      tabBtn.addEventListener('click', () => {
        const nextTab = tabBtn.dataset.shopTab as 'all' | 'owned' | 'specials' | 'upgrades' | undefined;
        if (!nextTab || nextTab === this.shopTab) return;
        this.sound.play('click');
        this.shopTab = nextTab;
        this.renderShop();
      });
    });

    // Leaderboard modal
    this.root.querySelector('#btn-leaderboard')?.addEventListener('click', () => {
      this.sound.unlockAndStartBgm();
      this.sound.play('click');
      this.renderLeaderboardModal();
      this.leaderboardModal.style.display = 'flex';
    });
    this.q('#btn-close-leaderboard').addEventListener('click', () => {
      this.sound.play('click');
      this.leaderboardModal.style.display = 'none';
    });

    // Daily Spin modal
    this.q('#btn-spin').addEventListener('click', () => {
      this.sound.unlockAndStartBgm();
      this.sound.play('click');
      this.openSpinModal();
    });
    this.q('#btn-close-spin').addEventListener('click', () => {
      this.sound.play('click');
      this.spinModal.style.display = 'none';
    });
    this.q('#btn-free-spin').addEventListener('click', () => this.runSpinWheel(true));
    this.q('#btn-watch-spin').addEventListener('click', () => this.runSpinWheel(false));

    // Missions modal
    this.q('#btn-missions').addEventListener('click', () => {
      this.sound.unlockAndStartBgm();
      this.sound.play('click');
      this.renderMissions();
      this.missionsModal.style.display = 'flex';
    });
    this.q('#btn-close-missions').addEventListener('click', () => {
      this.sound.play('click');
      this.missionsModal.style.display = 'none';
    });

    // Pause modal
    this.q('#btn-pause').addEventListener('click', () => {
      this.sound.play('click');
      this.scene.pauseGame();
    });
    this.q('#btn-resume').addEventListener('click', () => {
      this.sound.play('click');
      this.scene.resumeGame();
    });
    this.q('#btn-pause-lobby').addEventListener('click', () => {
      this.closeAllModals();
      this.scene.pauseAndReturnToLobby();
      this.refreshLobbyBadges();
    });
    this.q('#btn-resume-match').addEventListener('click', () => {
      this.sound.unlockAndStartBgm();
      this.sound.play('click');
      this.closeAllModals();
      if (!this.scene.resumeSavedMatch(false)) {
        this.refreshLobbyBadges();
      }
    });

    // Post-Banner Result Screen buttons (shown 2s after Victory / Defeat banner)
    this.q('#btn-end-double-coins').addEventListener('click', () => {
      if (this.doubleClaimed) return;
      this.doubleClaimed = true;
      this.sound.play('powerup');
      this.sound.play('coin', { volume: 0.7 });
      const baseCoins = Math.max(0, this.lastSummary.coins);
      if (baseCoins > 0) {
        this.scene.grantExtraCoins(baseCoins);
        this.lastSummary.coins = baseCoins * 2;
      }
      this.q('#end-reward-coins').textContent = `+${this.lastSummary.coins.toLocaleString()} GOLD COINS`;
      const dblBtn = this.q('#btn-end-double-coins') as HTMLButtonElement;
      dblBtn.disabled = true;
      dblBtn.classList.add('is-claimed');
      this.q('#btn-end-double-label').textContent = '2X CLAIMED!';
      this.refreshLobbyBadges();
    });
    this.q('#btn-revive-now').addEventListener('click', () => {
      this.clearReviveTimer();
      this.clearEndReturnTimer();
      this.reviveModal.style.display = 'none';
      this.gameoverModal.style.display = 'none';
      this.scene.reviveRun();
    });
    this.q('#btn-defeat-play-again').addEventListener('click', () => {
      this.sound.unlockAndStartBgm();
      this.sound.play('click');
      const totalEarned = this.scene.finalizeMatchAndCommit();
      if (totalEarned > 0 && !this.doubleClaimed) this.lastSummary.coins = totalEarned;
      const currentMode = this.scene.sim.mode;
      this.closeAllModals();
      this.refreshLobbyBadges();
      const proceed = () => {
        this.scene.startRun(currentMode);
      };
      this.handlePostMatchTransition(proceed);
    });
    this.q('#btn-defeat-home').addEventListener('click', () => {
      this.sound.play('click');
      const chestGems = this.scene.sim.runChestGems;
      const totalEarned = this.scene.finalizeMatchAndCommit();
      if (totalEarned > 0 && !this.doubleClaimed) this.lastSummary.coins = totalEarned;
      const coinsEarned = this.lastSummary.coins;
      const totalGems = MATCH_GEM_REWARD + chestGems;
      this.closeAllModals();
      const proceed = () => {
        this.scene.returnToLobby();
        this.refreshLobbyBadges();
        this.showLobbyToast(`MATCH REWARD: +${totalGems} GEMS & +${coinsEarned.toLocaleString()} COINS!`);
      };
      this.handlePostMatchTransition(proceed);
    });

    // Floating Virtual Joystick (responsive anywhere on left side)
    const joyZone = this.q('#joystick-zone');
    const maxR = 44;
    const resetJoy = () => {
      this.joyPointerId = null;
      this.joyKnobEl.style.transform = 'translate(0px, 0px)';
      this.joyBaseEl.style.transform = 'translate(0px, 0px)';
      this.joyBaseEl.style.opacity = '0.82';
      this.scene.setJoystickInput(null, false);
    };

    joyZone.addEventListener('pointerdown', (e: PointerEvent) => {
      this.sound.unlockAndStartBgm();
      if (this.joyPointerId !== null) return;
      this.joyPointerId = e.pointerId;
      joyZone.setPointerCapture(e.pointerId);

      // Float joystick base gently toward where the left thumb touches (clamped inside safe zone)
      this.joyBaseEl.style.transform = 'translate(0px, 0px)';
      const rect = this.joyBaseEl.getBoundingClientRect();
      const defaultCx = rect.left + rect.width * 0.5;
      const defaultCy = rect.top + rect.height * 0.5;
      const shiftX = Math.max(-24, Math.min(120, e.clientX - defaultCx));
      const shiftY = Math.max(-110, Math.min(24, e.clientY - defaultCy));
      this.joyBaseEl.style.transform = `translate(${shiftX.toFixed(1)}px, ${shiftY.toFixed(1)}px)`;
      this.joyOriginX = defaultCx + shiftX;
      this.joyOriginY = defaultCy + shiftY;
      this.joyBaseEl.style.opacity = '1';
      this.updateJoystick(e.clientX, e.clientY, maxR);
    });
    joyZone.addEventListener('pointermove', (e: PointerEvent) => {
      if (e.pointerId !== this.joyPointerId) return;
      this.updateJoystick(e.clientX, e.clientY, maxR);
    });
    joyZone.addEventListener('pointerup', (e: PointerEvent) => {
      if (e.pointerId === this.joyPointerId) resetJoy();
    });
    joyZone.addEventListener('pointercancel', (e: PointerEvent) => {
      if (e.pointerId === this.joyPointerId) resetJoy();
    });

    // Lightning Boost Button (right thumb)
    const boostBtn = this.q('#boost-btn');
    const setBoost = (held: boolean) => {
      boostBtn.classList.toggle('active', held);
      this.scene.setBoostButton(held);
    };
    boostBtn.addEventListener('pointerdown', (e: PointerEvent) => {
      e.stopPropagation();
      this.sound.unlockAndStartBgm();
      boostBtn.setPointerCapture(e.pointerId);
      setBoost(true);
    });
    boostBtn.addEventListener('pointerup', () => setBoost(false));
    boostBtn.addEventListener('pointercancel', () => setBoost(false));

    // In-Game 7-Emote Button & Compact Picker
    const setEmotePicker = (open: boolean) => {
      this.emotePickerOpen = open;
      this.emoteBtnEl.classList.toggle('open', open);
      this.emotePickerEl.classList.toggle('open', open);
    };
    this.emoteBtnEl.addEventListener('pointerdown', (e: PointerEvent) => {
      e.stopPropagation();
    });
    this.emoteBtnEl.addEventListener('click', (e: MouseEvent) => {
      e.stopPropagation();
      this.sound.unlockAndStartBgm();
      this.sound.play('click', { volume: 0.4 });
      setEmotePicker(!this.emotePickerOpen);
    });
    this.emotePickerEl.addEventListener('pointerdown', (e: PointerEvent) => {
      e.stopPropagation();
    });
    this.emotePickerEl.querySelectorAll<HTMLButtonElement>('.emote-chip').forEach((chip) => {
      chip.addEventListener('click', (e: MouseEvent) => {
        e.stopPropagation();
        const emoteId = chip.dataset.emote as EmoteId | undefined;
        if (emoteId) {
          this.scene.triggerPlayerEmote(emoteId);
        }
        setEmotePicker(false);
      });
    });
    window.addEventListener('keydown', (e: KeyboardEvent) => {
      const modesOpen = this.modesModal.style.display === 'flex';
      if ((this.playModeOverlayOpen || modesOpen) && (e.key === 'Enter' || e.key === ' ' || e.code === 'Space')) {
        e.preventDefault();
        this.sound.unlockAndStartBgm();
        this.sound.play('click');
        const selected = this.save.data.selectedMode ?? 'classic';
        const modeToStart: GameModeId = this.isModeUnlocked(selected) ? selected : 'classic';
        this.closeAllModals();
        this.scene.startRun(modeToStart);
        return;
      }
      if (e.key === 'e' || e.key === 'E') {
        if (this.scene.sim.screen === 'playing') {
          setEmotePicker(!this.emotePickerOpen);
        }
      }
    });
  }

  public openShopModal(tab: 'all' | 'owned' | 'specials' | 'upgrades' = 'all'): void {
    this.closeAllModals();
    this.shopTab = tab;
    this.renderShop();
    this.shopModal.style.display = 'flex';
  }

  public openSpinModal(): void {
    this.save.ensureDailyReset();
    this.drawSpinWheel(this.wheelAngle);
    this.syncSpinButtons();
    const canFree = this.save.canSpinToday();
    const adLeft = this.save.getAdSpinsRemaining();
    this.q('#spin-result').textContent =
      !canFree && adLeft <= 0 ? 'All daily spins used! Come back tomorrow.' : '';
    this.spinModal.style.display = 'flex';
  }

  private syncSpinButtons(): void {
    const freeBtn = this.q('#btn-free-spin') as HTMLButtonElement;
    const watchBtn = this.q('#btn-watch-spin') as HTMLButtonElement;
    const watchTop = this.q('#btn-watch-spin-top');
    const watchSub = this.q('#btn-watch-spin-sub');

    const canFree = this.save.canSpinToday();
    freeBtn.textContent = canFree ? 'FREE SPIN!' : 'FREE USED';
    freeBtn.disabled = !canFree;
    freeBtn.classList.toggle('is-disabled', !canFree);
    freeBtn.style.opacity = '';

    const adLeft = this.save.getAdSpinsRemaining();
    watchBtn.disabled = adLeft <= 0;
    watchBtn.classList.toggle('is-disabled', adLeft <= 0);
    if (adLeft > 0) {
      watchTop.textContent = 'SPIN';
      watchSub.innerHTML = `
        <span>(WATCH AD) - ${adLeft} LEFT</span>
        <svg width="18" height="14" viewBox="0 0 22 16" fill="none" aria-hidden="true">
          <rect x="1" y="1" width="20" height="14" rx="3" fill="#fff6cc" stroke="#6b3400" stroke-width="1.8"/>
          <path d="M9 4.5L15 8L9 11.5V4.5Z" fill="#d96b00"/>
        </svg>
      `;
    } else {
      watchTop.textContent = 'NO SPINS';
      watchSub.innerHTML = `<span>0 AD SPINS LEFT</span>`;
    }
  }

  private showLobbyToast(msg: string): void {
    this.lobbyToastEl.textContent = msg;
    this.lobbyToastEl.style.display = 'block';
    if (this.toastTimeout !== null) window.clearTimeout(this.toastTimeout);
    this.toastTimeout = window.setTimeout(() => {
      this.lobbyToastEl.style.display = 'none';
    }, 2400);
  }

  private updateJoystick(cx: number, cy: number, maxR: number): void {
    const dx = cx - this.joyOriginX;
    const dy = cy - this.joyOriginY;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxR);
    const angle = Math.atan2(dy, dx);
    const kx = Math.cos(angle) * clamped;
    const ky = Math.sin(angle) * clamped;
    this.joyKnobEl.style.transform = `translate(${kx.toFixed(1)}px, ${ky.toFixed(1)}px)`;
    if (dist > 5) {
      this.scene.setJoystickInput(angle, true);
    }
  }

  public showBanner(text: string): void {
    this.eventBannerEl.textContent = `⭐ ${text}`;
    this.eventBannerEl.style.display = 'block';
    if (this.bannerTimeout !== null) window.clearTimeout(this.bannerTimeout);
    this.bannerTimeout = window.setTimeout(() => {
      this.eventBannerEl.style.display = 'none';
    }, 4500);
  }

  private endReturnTimeout: number | null = null;

  public showRunEnded(summary: {
    rank: number;
    length: number;
    kills: number;
    coins: number;
    reason: string;
    canRevive: boolean;
    isVictory?: boolean;
  }): void {
    this.lastSummary = { ...summary, isVictory: Boolean(summary.isVictory) };
    this.doubleClaimed = false;
    this.roundCompletionCounted = false;
    this.clearReviveTimer();
    this.reviveModal.style.display = 'none';
    this.scene.sim.screen = 'gameover';
    this.openGameOverSummary();
  }

  private getEvolutionTierName(lengthMeters: number): string {
    const approxMass = lengthMeters / 2.1;
    if (approxMass < 240) return 'REEF PUP';
    if (approxMass < 520) return 'HUNTER';
    if (approxMass < 950) return 'PREDATOR';
    if (approxMass < 1600) return 'APEX TITAN';
    return 'MEGALODON';
  }

  private openDefeatActionModal(): void {
    const s = this.lastSummary;
    const victoryHeader = this.q('#end-header-victory');
    const defeatHeader = this.q('#end-header-defeat');
    const subtitleEl = this.q('#revive-subtitle');
    const titleEl = this.q('#end-result-title');
    if (s.isVictory) {
      victoryHeader.style.display = 'flex';
      defeatHeader.style.display = 'none';
      titleEl.textContent = 'APEX VICTORY!';
      subtitleEl.classList.add('is-victory');
      subtitleEl.textContent = (s.reason || '#1 APEX PREDATOR!').toUpperCase();
    } else {
      victoryHeader.style.display = 'none';
      defeatHeader.style.display = 'flex';
      subtitleEl.classList.remove('is-victory');
      subtitleEl.textContent = (s.reason || 'EATEN BY A BIGGER SHARK!').toUpperCase();
    }

    const rankEl = this.q('#defeat-stat-rank');
    rankEl.textContent = `#${s.rank}`;
    rankEl.classList.toggle('is-gold', s.rank === 1);
    const rankIconCup = this.q('#end-rank-badge-icon path');
    rankIconCup.setAttribute('fill', s.rank === 1 ? '#ffd84a' : '#dce9f5');
    this.q('#defeat-stat-kills').textContent = String(s.kills);
    this.q('#defeat-stat-size-tier').textContent = this.getEvolutionTierName(s.length);
    this.q('#defeat-stat-length').textContent = `${s.length.toLocaleString()}m`;

    const displayCoins = s.isVictory ? s.coins : this.scene.previewMatchTotalCoins();
    this.lastSummary.coins = displayCoins;
    this.q('#end-reward-coins').textContent = `+${displayCoins.toLocaleString()} GOLD COINS`;
    const chestGems = this.scene.sim.runChestGems;
    const totalMatchGems = MATCH_GEM_REWARD + chestGems;
    const rewardSubEl = this.root.querySelector<HTMLElement>('.end-reward-sub');
    if (rewardSubEl) {
      rewardSubEl.textContent =
        chestGems > 0
          ? `MATCH + CHEST REWARD • +${totalMatchGems} 💎 GEMS`
          : `MATCH REWARD • +${MATCH_GEM_REWARD} 💎 GEMS`;
    }

    const dblBtn = this.q('#btn-end-double-coins') as HTMLButtonElement;
    dblBtn.disabled = this.doubleClaimed;
    dblBtn.classList.toggle('is-claimed', this.doubleClaimed);
    this.q('#btn-end-double-label').textContent = this.doubleClaimed ? '2X CLAIMED!' : '2X COINS';

    const reviveBtn = this.q('#btn-revive-now');
    reviveBtn.style.display = !s.isVictory && s.canRevive ? 'inline-flex' : 'none';

    this.reviveModal.style.display = 'flex';
  }

  private clearReviveTimer(): void {
    if (this.reviveInterval !== null) {
      window.clearInterval(this.reviveInterval);
      this.reviveInterval = null;
    }
  }

  private clearEndReturnTimer(): void {
    if (this.endReturnTimeout !== null) {
      window.clearTimeout(this.endReturnTimeout);
      this.endReturnTimeout = null;
    }
  }

  private openGameOverSummary(): void {
    const victoryWrap = this.q('#victory-banner-wrap');
    const defeatWrap = this.q('#defeat-banner-wrap');

    this.clearEndReturnTimer();

    if (this.lastSummary.isVictory) {
      // Award 300 Gold Coin + 15 Gem match reward & commit immediately to persistent save
      const totalEarned = this.scene.finalizeMatchAndCommit();
      if (totalEarned > 0) {
        this.lastSummary.coins = totalEarned;
      }
      this.refreshLobbyBadges();

      victoryWrap.style.display = 'flex';
      defeatWrap.style.display = 'none';
    } else {
      victoryWrap.style.display = 'none';
      defeatWrap.style.display = 'flex';
    }

    this.gameoverModal.style.display = 'flex';

    // Show Victory / Defeat banner for 2 seconds, then transition to the Post-Banner Result Screen
    this.endReturnTimeout = window.setTimeout(() => {
      this.endReturnTimeout = null;
      this.gameoverModal.style.display = 'none';
      this.openDefeatActionModal();
    }, 2000);
  }

  public closeAllModals(): void {
    this.clearReviveTimer();
    this.clearEndReturnTimer();
    this.clearAdOverlay();
    this.playModeOverlayOpen = false;
    this.playModeOverlayEl.style.display = 'none';
    this.modesModal.style.display = 'none';
    this.upgradesModal.style.display = 'none';
    this.marketplaceModal.style.display = 'none';
    this.shopModal.style.display = 'none';
    this.spinModal.style.display = 'none';
    this.missionsModal.style.display = 'none';
    this.leaderboardModal.style.display = 'none';
    this.settingsModal.style.display = 'none';
    this.pauseModal.style.display = 'none';
    this.reviveModal.style.display = 'none';
    this.gameoverModal.style.display = 'none';
  }

  public isAdOverlayActive(): boolean {
    return this.adActive;
  }

  private clearAdOverlay(): void {
    this.adActive = false;
    if (this.adInterval !== null) {
      window.clearInterval(this.adInterval);
      this.adInterval = null;
    }
    if (this.adFinishTimeout !== null) {
      window.clearTimeout(this.adFinishTimeout);
      this.adFinishTimeout = null;
    }
    if (this.adModal) {
      this.adModal.style.display = 'none';
    }
  }

  private renderAdSponsorIcon(kind: 'energy' | 'gear' | 'resort'): string {
    if (kind === 'energy') {
      return `<svg width="46" height="46" viewBox="0 0 48 48" fill="none" aria-hidden="true">
        <path d="M27 5L11 26H22L18 43L37 20H25L27 5Z" fill="#ffe64d" stroke="#6e3600" stroke-width="3" stroke-linejoin="round"/>
        <circle cx="36" cy="11" r="3" fill="#ffffff" opacity="0.85"/>
      </svg>`;
    }
    if (kind === 'gear') {
      return `<svg width="46" height="46" viewBox="0 0 48 48" fill="none" aria-hidden="true">
        <path d="M10 34C13 18 22 9 37 7C33 17 33 25 36 34H10Z" fill="#7ef2ff" stroke="#083254" stroke-width="3" stroke-linejoin="round"/>
        <path d="M16 34C18 24 23 17 31 14" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" opacity="0.75"/>
        <rect x="8" y="34" width="32" height="6" rx="3" fill="#ffd84a" stroke="#6b3400" stroke-width="2.4"/>
      </svg>`;
    }
    return `<svg width="46" height="46" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <circle cx="24" cy="20" r="10" fill="#ffe45e" stroke="#7a3b00" stroke-width="2.8"/>
      <path d="M6 34C12 30 18 30 24 34C30 38 36 38 42 34" stroke="#8ceeff" stroke-width="3.6" stroke-linecap="round"/>
      <path d="M10 40C15 37 20 37 24 40C28 43 33 43 38 40" stroke="#ffffff" stroke-width="2.8" stroke-linecap="round" opacity="0.85"/>
    </svg>`;
  }

  private runSimulatedAdOverlay(opts: {
    badgeText: string;
    headlineText: string;
    rewardPreviewText?: string;
    footerNote: string;
    durationSec: number;
    onComplete: () => void;
  }): void {
    this.clearAdOverlay();
    this.adActive = true;

    const sponsor = SIMULATED_AD_SPONSORS[this.adSponsorIdx % SIMULATED_AD_SPONSORS.length];
    this.adSponsorIdx += 1;

    const badgeEl = this.q('#ad-type-badge');
    const countdownEl = this.q('#ad-countdown');
    const headlineEl = this.q('#ad-headline');
    const rewardEl = this.q('#ad-reward-preview');
    const iconEl = this.q('#ad-sponsor-icon');
    const kickerEl = this.q('#ad-sponsor-kicker');
    const titleEl = this.q('#ad-sponsor-title');
    const descEl = this.q('#ad-sponsor-desc');
    const fillEl = this.q('#ad-progress-fill');
    const footerEl = this.q('#ad-footer-note');

    badgeEl.textContent = opts.badgeText;
    headlineEl.textContent = opts.headlineText;
    if (opts.rewardPreviewText) {
      rewardEl.textContent = opts.rewardPreviewText;
      rewardEl.style.display = 'inline-block';
    } else {
      rewardEl.textContent = '';
      rewardEl.style.display = 'none';
    }
    iconEl.innerHTML = this.renderAdSponsorIcon(sponsor.icon);
    kickerEl.textContent = sponsor.kicker;
    titleEl.textContent = sponsor.title;
    descEl.textContent = sponsor.desc;
    footerEl.textContent = opts.footerNote;

    const totalMs = Math.max(1000, Math.round(opts.durationSec * 1000));
    const startAt = performance.now();
    countdownEl.textContent = `${Math.ceil(totalMs / 1000)}s`;
    fillEl.style.width = '0%';
    this.adModal.style.display = 'flex';

    const finish = () => {
      if (!this.adActive) return;
      this.clearAdOverlay();
      opts.onComplete();
    };

    this.adInterval = window.setInterval(() => {
      if (!this.adActive) return;
      const elapsed = performance.now() - startAt;
      const pct = Math.min(100, (elapsed / totalMs) * 100);
      const remSec = Math.max(0, Math.ceil((totalMs - elapsed) / 1000));
      fillEl.style.width = `${pct.toFixed(1)}%`;
      countdownEl.textContent = remSec > 0 ? `${remSec}s` : 'DONE';
      if (elapsed >= totalMs) {
        finish();
      }
    }, 80);

    this.adFinishTimeout = window.setTimeout(finish, totalMs + 120);
  }

  private handlePostMatchTransition(proceed: () => void): void {
    let shouldShowAd = false;
    if (!this.roundCompletionCounted) {
      this.roundCompletionCounted = true;
      const completed = this.save.recordCompletedRound();
      shouldShowAd = !this.save.data.adsRemoved && completed > 0 && completed % AD_BREAK_ROUND_INTERVAL === 0;
    }
    if (shouldShowAd) {
      this.showPostMatchInterstitial(proceed);
    } else {
      proceed();
    }
  }

  private showPostMatchInterstitial(onComplete: () => void): void {
    this.runSimulatedAdOverlay({
      badgeText: 'AD BREAK',
      headlineText: 'We will be back in a moment...',
      footerNote: 'Tip: Tap REMOVE ADS on the home screen for instant dives!',
      durationSec: 4,
      onComplete,
    });
  }

  private activateRemoveAds(fromMarketplace: boolean): void {
    if (this.save.data.adsRemoved) {
      this.showLobbyToast('ADS REMOVED — AD-FREE PLAY ACTIVE!');
      return;
    }
    this.save.data.adsRemoved = true;
    this.save.save();
    if (fromMarketplace) {
      this.lastFlashedMarketCard = 'noads';
    }
    this.sound.play('powerup', { volume: 0.85 });
    this.refreshLobbyBadges();
    if (fromMarketplace || this.marketplaceModal.style.display === 'flex') {
      this.renderMarketplaceModal();
    }
    this.showLobbyToast('ADS REMOVED — AD-FREE PLAY ACTIVE!');
  }

  private showRewardedAd(opts: { rewardLabel: string; durationSec?: number; onReward: () => void }): void {
    this.runSimulatedAdOverlay({
      badgeText: 'REWARDED AD',
      headlineText: 'Watching Ad...',
      rewardPreviewText: `REWARD: ${opts.rewardLabel}`,
      footerNote: 'Your reward will be credited automatically when the ad finishes!',
      durationSec: opts.durationSec ?? 3,
      onComplete: opts.onReward,
    });
  }

  public openMarketplaceModal(): void {
    this.closeAllModals();
    this.renderMarketplaceModal();
    this.marketplaceModal.style.display = 'flex';
  }

  private renderMarketplaceModal(): void {
    const coins = this.save.data.coins;
    const gems = this.save.data.gems ?? 0;
    const adsRemoved = Boolean(this.save.data.adsRemoved);

    if (this.marketplaceCoinsEl) {
      this.marketplaceCoinsEl.textContent = coins.toLocaleString();
    }
    if (this.marketplaceGemsEl) {
      this.marketplaceGemsEl.textContent = gems.toLocaleString();
    }

    const grid = this.q('#marketplace-grid');
    grid.innerHTML = `
      <!-- CARD 1: WATCH AD -> +150 GOLD COINS -->
      <div class="market-card is-coins ${this.lastFlashedMarketCard === 'coins' ? 'market-flash' : ''}">
        <span class="market-tag text-outline-sm">FREE REWARD</span>
        <div class="market-icon-stage" aria-hidden="true">
          <svg width="52" height="52" viewBox="0 0 56 56" fill="none">
            <circle cx="21" cy="34" r="13" fill="#e89a14" stroke="#5c2800" stroke-width="3"/>
            <circle cx="35" cy="33" r="13" fill="#f7be24" stroke="#5c2800" stroke-width="3"/>
            <circle cx="28" cy="22" r="15" fill="url(#mktCoinG)" stroke="#5c2800" stroke-width="3"/>
            <circle cx="28" cy="22" r="10.5" fill="#ffe678" stroke="#c47404" stroke-width="2"/>
            <text x="28" y="28" text-anchor="middle" fill="#7a3b00" font-family="'Lilita One', sans-serif" font-size="18">$</text>
            <defs>
              <linearGradient id="mktCoinG" x1="16" y1="8" x2="40" y2="36" gradientUnits="userSpaceOnUse">
                <stop stop-color="#fff6a8"/>
                <stop offset="0.55" stop-color="#ffd028"/>
                <stop offset="1" stop-color="#d47b04"/>
              </linearGradient>
            </defs>
          </svg>
        </div>
        <div class="market-reward-amount text-outline-sm">+${MARKET_AD_COINS} GOLD COINS</div>
        <div class="market-card-desc">Watch a quick ad to instantly claim ${MARKET_AD_COINS} Gold Coins.</div>
        <button id="btn-market-ad-coins" type="button" class="glossy-btn market-action-btn btn-watch-coins text-outline-sm">
          <svg width="18" height="14" viewBox="0 0 22 16" fill="none" aria-hidden="true">
            <rect x="1" y="1" width="20" height="14" rx="3" fill="#fff6cc" stroke="#6b3400" stroke-width="1.8"/>
            <path d="M9 4.5L15 8L9 11.5V4.5Z" fill="#cc6600"/>
          </svg>
          <span>WATCH AD • +${MARKET_AD_COINS}</span>
        </button>
      </div>

      <!-- CARD 2: WATCH AD -> +30 GEMS -->
      <div class="market-card is-gems ${this.lastFlashedMarketCard === 'gems' ? 'market-flash' : ''}">
        <span class="market-tag text-outline-sm">FREE REWARD</span>
        <div class="market-icon-stage" aria-hidden="true">
          <svg width="52" height="50" viewBox="0 0 56 52" fill="none">
            <path d="M12 12H36L45 24L24 47L3 24L12 12Z" fill="url(#mktGemG)" stroke="#083254" stroke-width="3" stroke-linejoin="round"/>
            <path d="M12 12L17 24L24 47L31 24L36 12" stroke="#d4fbff" stroke-width="2" stroke-linejoin="round"/>
            <path d="M3 24H45" stroke="#d4fbff" stroke-width="2"/>
            <path d="M38 6H49L53 12L43.5 23L34 12L38 6Z" fill="#82f8ff" stroke="#083254" stroke-width="2.4" stroke-linejoin="round"/>
            <defs>
              <linearGradient id="mktGemG" x1="24" y1="12" x2="24" y2="47" gradientUnits="userSpaceOnUse">
                <stop stop-color="#c4ffff"/>
                <stop offset="0.45" stop-color="#3cd8f5"/>
                <stop offset="1" stop-color="#0f6bb5"/>
              </linearGradient>
            </defs>
          </svg>
        </div>
        <div class="market-reward-amount text-outline-sm">+${MARKET_AD_GEMS} GEMS</div>
        <div class="market-card-desc">Watch a quick ad to instantly claim ${MARKET_AD_GEMS} sparkling Gems.</div>
        <button id="btn-market-ad-gems" type="button" class="glossy-btn market-action-btn btn-watch-gems text-outline-sm">
          <svg width="18" height="14" viewBox="0 0 22 16" fill="none" aria-hidden="true">
            <rect x="1" y="1" width="20" height="14" rx="3" fill="#e6fcff" stroke="#07335c" stroke-width="1.8"/>
            <path d="M9 4.5L15 8L9 11.5V4.5Z" fill="#0d6eb8"/>
          </svg>
          <span>WATCH AD • +${MARKET_AD_GEMS}</span>
        </button>
      </div>

      <!-- CARD 3: REMOVE ADS -->
      <div class="market-card is-noads ${this.lastFlashedMarketCard === 'noads' ? 'market-flash' : ''}">
        <span class="market-tag is-pass text-outline-sm">PERMANENT</span>
        <div class="market-icon-stage" aria-hidden="true">
          <svg width="48" height="48" viewBox="0 0 66 66" fill="none">
            <rect x="14" y="16" width="38" height="34" rx="7" fill="#ffffff" stroke="#0d2a4a" stroke-width="3"/>
            <path d="M28 24.5L42 33L28 41.5V24.5Z" fill="#207cc9" stroke="#0d2a4a" stroke-width="2.2" stroke-linejoin="round"/>
            <circle cx="33" cy="33" r="24" stroke="#e63029" stroke-width="6.5"/>
            <line x1="16" y1="50" x2="50" y2="16" stroke="#e63029" stroke-width="6.5" stroke-linecap="round"/>
          </svg>
        </div>
        <div class="market-reward-amount text-outline-sm">REMOVE ADS</div>
        <div class="market-card-desc">Skip post-match ad breaks forever across all game modes.</div>
        ${
          adsRemoved
            ? `<button id="btn-market-remove-ads" type="button" class="glossy-btn market-action-btn is-active-pass text-outline-sm" disabled>✓ ADS REMOVED</button>`
            : `<button id="btn-market-remove-ads" type="button" class="glossy-btn market-action-btn btn-purple text-outline-sm">
                <span>REMOVE ADS</span>
              </button>`
        }
      </div>
    `;

    this.lastFlashedMarketCard = null;

    grid.querySelector<HTMLButtonElement>('#btn-market-ad-coins')?.addEventListener('click', () => {
      this.sound.unlockAndStartBgm();
      this.sound.play('click');
      this.showRewardedAd({
        rewardLabel: `+${MARKET_AD_COINS} GOLD COINS`,
        durationSec: 3,
        onReward: () => {
          this.save.data.coins += MARKET_AD_COINS;
          this.save.save();
          this.lastFlashedMarketCard = 'coins';
          this.sound.play('coin', { volume: 0.85 });
          this.sound.play('powerup', { volume: 0.65 });
          this.refreshLobbyBadges();
          this.renderMarketplaceModal();
          this.showLobbyToast(`+${MARKET_AD_COINS} GOLD COINS CREDITED!`);
        },
      });
    });

    grid.querySelector<HTMLButtonElement>('#btn-market-ad-gems')?.addEventListener('click', () => {
      this.sound.unlockAndStartBgm();
      this.sound.play('click');
      this.showRewardedAd({
        rewardLabel: `+${MARKET_AD_GEMS} GEMS`,
        durationSec: 3,
        onReward: () => {
          this.save.data.gems = (this.save.data.gems ?? 0) + MARKET_AD_GEMS;
          this.save.save();
          this.lastFlashedMarketCard = 'gems';
          this.sound.play('powerup', { volume: 0.8 });
          this.sound.play('coin', { volume: 0.65, rate: 1.2 });
          this.refreshLobbyBadges();
          this.renderMarketplaceModal();
          this.showLobbyToast(`+${MARKET_AD_GEMS} GEMS CREDITED!`);
        },
      });
    });

    grid.querySelector<HTMLButtonElement>('#btn-market-remove-ads')?.addEventListener('click', () => {
      if (this.save.data.adsRemoved) return;
      this.sound.unlockAndStartBgm();
      this.activateRemoveAds(true);
    });
  }

  private openPlayModeOverlay(): void {
    this.closeAllModals();
    this.tidalNeedCoinsError = false;
    this.playModeOverlayOpen = true;
    this.lobbyEl.style.display = 'none';
    this.lobbyToastEl.style.display = 'none';
    this.renderPlayModeOverlay();
    this.playModeOverlayEl.style.display = 'flex';
  }

  private closePlayModeOverlay(): void {
    this.playModeOverlayOpen = false;
    this.playModeOverlayEl.style.display = 'none';
    if (this.scene.sim.screen === 'title') {
      this.lobbyEl.style.display = 'flex';
      this.refreshLobbyBadges();
    }
  }

  private renderPlayModeOverlay(): void {
    let selectedMode = this.save.data.selectedMode ?? 'classic';
    if (!this.isModeUnlocked(selectedMode)) {
      selectedMode = 'classic';
      this.save.data.selectedMode = 'classic';
    }
    const grid = this.q('#play-mode-grid');
    grid.innerHTML = GAME_MODES.map((m) => {
      const locked = !this.isModeUnlocked(m.id);
      const isSelected = !locked && m.id === selectedMode;
      const justUnlockedClass = m.id === 'tidal' && this.tidalJustUnlocked ? 'mode-just-unlocked' : '';
      const crestHtml = isSelected
        ? `<div class="mode-selected-crest" aria-hidden="true">
            <svg width="64" height="28" viewBox="0 0 64 28" fill="none">
              <path d="M8 14L2 9L14 10L22 14H8Z" fill="#ffe66d" stroke="#7a4200" stroke-width="2" stroke-linejoin="round"/>
              <path d="M56 14L62 9L50 10L42 14H56Z" fill="#ffe66d" stroke="#7a4200" stroke-width="2" stroke-linejoin="round"/>
              <path d="M32 3L42 8.5V16.5C42 21.2 37.5 24.5 32 26.5C26.5 24.5 22 21.2 22 16.5V8.5L32 3Z" fill="url(#pmCrestG)" stroke="#7a4200" stroke-width="2.4" stroke-linejoin="round"/>
              <defs><linearGradient id="pmCrestG" x1="32" y1="3" x2="32" y2="26.5" gradientUnits="userSpaceOnUse"><stop stop-color="#fff8b0"/><stop offset="0.55" stop-color="#ffd038"/><stop offset="1" stop-color="#d47b06"/></linearGradient></defs>
            </svg>
          </div>`
        : '';
      const selectedPillHtml = isSelected ? `<div class="mode-selected-pill">SELECTED</div>` : '';
      // Clean distraction-free lock overlay (no ad popups, no currency bars, no notifications)
      const lockOverlayHtml = locked
        ? `<div class="mode-lock-overlay">
            <svg class="mode-padlock-svg" width="44" height="44" viewBox="0 0 48 48" fill="none" aria-hidden="true">
              <path d="M15 21V15C15 10 19 6 24 6C29 6 33 10 33 15V21" stroke="#ffe46b" stroke-width="5" stroke-linecap="round"/>
              <path d="M15 21V15C15 10 19 6 24 6C29 6 33 10 33 15V21" stroke="#6b3400" stroke-width="2" stroke-linecap="round"/>
              <rect x="10" y="20" width="28" height="22" rx="6" fill="url(#pmPadlockGold)" stroke="#6b3400" stroke-width="3"/>
              <circle cx="24" cy="29" r="3.4" fill="#5c2800"/>
              <path d="M22.5 31.5H25.5L26.5 37H21.5L22.5 31.5Z" fill="#5c2800"/>
              <defs><linearGradient id="pmPadlockGold" x1="24" y1="20" x2="24" y2="42" gradientUnits="userSpaceOnUse"><stop stop-color="#fff49e"/><stop offset="0.55" stop-color="#ffc928"/><stop offset="1" stop-color="#cf7804"/></linearGradient></defs>
            </svg>
            <button type="button" class="glossy-btn btn-gold mode-unlock-btn ${this.tidalNeedCoinsError ? 'mode-unlock-shake' : ''}" data-pm-unlock="${m.id}">
              <span class="text-outline-sm">OPEN: 5,000 COINS</span>
            </button>
            ${this.tidalNeedCoinsError ? `<div class="mode-unlock-err text-outline-sm">NEED 5,000 COINS!</div>` : ''}
          </div>`
        : '';

      return `
        <div
          class="mode-card ${isSelected ? 'is-selected' : ''} ${locked ? 'is-locked' : ''} ${justUnlockedClass}"
          data-pm-mode="${m.id}"
          role="button"
          tabindex="0"
          aria-pressed="${isSelected ? 'true' : 'false'}"
        >
          ${crestHtml}
          <div class="mode-card-inner">
            <div class="mode-card-art">
              <img src="${m.artPath}" alt="${m.title}" />
              ${this.renderModeBadgeSvg(m.badgeIcon)}
            </div>
            <div class="mode-card-info">
              <div class="mode-card-title text-outline-sm">${m.title}</div>
              <div class="mode-card-sub">${m.subtitle}</div>
              <div class="mode-online-pill">${m.onlineCount}</div>
            </div>
            ${lockOverlayHtml}
          </div>
          ${selectedPillHtml}
        </div>
      `;
    }).join('');

    this.tidalJustUnlocked = false;

    // Tapping an unlocked mode card selects & launches it immediately!
    grid.querySelectorAll<HTMLElement>('[data-pm-mode]').forEach((cardEl) => {
      cardEl.addEventListener('click', () => {
        const modeId = cardEl.dataset.pmMode as GameModeId | undefined;
        if (!modeId || !this.isModeUnlocked(modeId)) return;
        this.sound.unlockAndStartBgm();
        this.sound.play('click');
        this.save.data.selectedMode = modeId;
        this.save.save();
        this.closeAllModals();
        this.scene.startRun(modeId);
      });
    });

    grid.querySelectorAll<HTMLButtonElement>('[data-pm-unlock]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const modeId = btn.dataset.pmUnlock as GameModeId | undefined;
        if (modeId !== 'tidal') return;
        // Never charge again if Tidal Royale is already permanently unlocked
        if (this.isModeUnlocked('tidal')) {
          this.save.data.selectedMode = 'tidal';
          this.save.save();
          this.renderPlayModeOverlay();
          return;
        }
        if (this.save.data.coins >= TIDAL_UNLOCK_COST) {
          this.save.data.coins -= TIDAL_UNLOCK_COST;
          this.save.unlockMode('tidal');
          this.save.data.selectedMode = 'tidal';
          this.save.save();
          this.tidalNeedCoinsError = false;
          this.tidalJustUnlocked = true;
          this.sound.play('powerup');
          this.sound.play('coin', { volume: 0.75 });
          this.refreshLobbyBadges();
          this.renderPlayModeOverlay();
        } else {
          this.sound.play('alert', { volume: 0.55 });
          this.tidalNeedCoinsError = true;
          this.renderPlayModeOverlay();
        }
      });
    });
  }

  private isModeUnlocked(modeId: GameModeId): boolean {
    if (modeId !== 'tidal') return true;
    const unlocked = this.save.data.unlockedModes ?? ['classic', 'duel', 'frenzy', 'leviathan', 'nightmare'];
    return unlocked.includes('tidal');
  }

  public selectMode(modeId: GameModeId): void {
    if (!this.isModeUnlocked(modeId)) return;
    this.save.data.selectedMode = modeId;
    this.save.save();
    this.refreshLobbyBadges();
    if (this.modesModal.style.display === 'flex') {
      this.renderModesModal();
    }
  }

  public openModesModal(): void {
    this.closeAllModals();
    this.tidalNeedCoinsError = false;
    this.renderModesModal();
    this.modesModal.style.display = 'flex';
  }

  private renderModeBadgeSvg(kind?: 'trophy' | 'stopwatch' | 'skull'): string {
    if (kind === 'trophy') {
      return `
        <span class="mode-corner-badge" aria-hidden="true">
          <svg width="34" height="34" viewBox="0 0 36 36" fill="none">
            <path d="M10 6H26V15C26 20 22.5 23.5 18 23.5C13.5 23.5 10 20 10 15V6Z" fill="url(#mTrophyG)" stroke="#5c2800" stroke-width="2.4" stroke-linejoin="round"/>
            <path d="M10 9H5.5C5 14 7 17 10.5 17" stroke="#f5b818" stroke-width="3" stroke-linecap="round"/>
            <path d="M26 9H30.5C31 14 29 17 25.5 17" stroke="#f5b818" stroke-width="3" stroke-linecap="round"/>
            <rect x="15.5" y="23.5" width="5" height="5" fill="#e69a0e" stroke="#5c2800" stroke-width="2"/>
            <path d="M11 28.5H25L27 32H9L11 28.5Z" fill="#7a4212" stroke="#3d1e04" stroke-width="2" stroke-linejoin="round"/>
            <defs><linearGradient id="mTrophyG" x1="18" y1="6" x2="18" y2="23.5" gradientUnits="userSpaceOnUse"><stop stop-color="#fff49e"/><stop offset="0.55" stop-color="#ffc928"/><stop offset="1" stop-color="#d98200"/></linearGradient></defs>
          </svg>
        </span>`;
    }
    if (kind === 'stopwatch') {
      return `
        <span class="mode-corner-badge" aria-hidden="true">
          <svg width="34" height="34" viewBox="0 0 36 36" fill="none">
            <rect x="14.5" y="3" width="7" height="3.5" rx="1.5" fill="#f7cf48" stroke="#5c2800" stroke-width="1.8"/>
            <path d="M26 8L28.5 5.5" stroke="#5c2800" stroke-width="2.8" stroke-linecap="round"/>
            <circle cx="18" cy="20" r="12.5" fill="#f7cf48" stroke="#5c2800" stroke-width="2.4"/>
            <circle cx="18" cy="20" r="9.5" fill="#ffffff" stroke="#184a7c" stroke-width="1.6"/>
            <path d="M18 20L18 13.5L23.5 17.5Z" fill="#ff4d4d"/>
            <line x1="18" y1="20" x2="18" y2="12.5" stroke="#102c4d" stroke-width="2.2" stroke-linecap="round"/>
            <line x1="18" y1="20" x2="23.5" y2="20" stroke="#e02929" stroke-width="2.2" stroke-linecap="round"/>
            <circle cx="18" cy="20" r="1.8" fill="#102c4d"/>
          </svg>
        </span>`;
    }
    if (kind === 'skull') {
      return `
        <span class="mode-corner-badge" aria-hidden="true">
          <svg width="32" height="32" viewBox="0 0 36 36" fill="none">
            <path d="M18 5C10.8 5 6 10 6 16.5C6 20.6 8.2 23.8 11 25.4V29.5C11 30.6 11.9 31.5 13 31.5H23C24.1 31.5 25 30.6 25 29.5V25.4C27.8 23.8 30 20.6 30 16.5C30 10 25.2 5 18 5Z" fill="#f5faff" stroke="#0d2540" stroke-width="2.6" stroke-linejoin="round"/>
            <circle cx="13.5" cy="17.5" r="3.2" fill="#0d2540"/>
            <circle cx="22.5" cy="17.5" r="3.2" fill="#0d2540"/>
            <path d="M16.5 22.8L18 20.5L19.5 22.8H16.5Z" fill="#0d2540"/>
            <line x1="15" y1="27.5" x2="15" y2="31" stroke="#0d2540" stroke-width="2.2" stroke-linecap="round"/>
            <line x1="18" y1="27.5" x2="18" y2="31" stroke="#0d2540" stroke-width="2.2" stroke-linecap="round"/>
            <line x1="21" y1="27.5" x2="21" y2="31" stroke="#0d2540" stroke-width="2.2" stroke-linecap="round"/>
          </svg>
        </span>`;
    }
    return '';
  }

  private renderModesModal(): void {
    let selectedMode = this.save.data.selectedMode ?? 'classic';
    if (!this.isModeUnlocked(selectedMode)) {
      selectedMode = 'classic';
      this.save.data.selectedMode = 'classic';
    }
    this.modesCoinsEl.textContent = this.save.data.coins.toLocaleString();
    const grid = this.q('#modes-grid');
    grid.innerHTML = GAME_MODES.map((m) => {
      const locked = !this.isModeUnlocked(m.id);
      const isSelected = !locked && m.id === selectedMode;
      const justUnlockedClass = m.id === 'tidal' && this.tidalJustUnlocked ? 'mode-just-unlocked' : '';
      const crestHtml = isSelected
        ? `<div class="mode-selected-crest" aria-hidden="true">
            <svg width="64" height="28" viewBox="0 0 64 28" fill="none">
              <path d="M8 14L2 9L14 10L22 14H8Z" fill="#ffe66d" stroke="#7a4200" stroke-width="2" stroke-linejoin="round"/>
              <path d="M56 14L62 9L50 10L42 14H56Z" fill="#ffe66d" stroke="#7a4200" stroke-width="2" stroke-linejoin="round"/>
              <path d="M32 3L42 8.5V16.5C42 21.2 37.5 24.5 32 26.5C26.5 24.5 22 21.2 22 16.5V8.5L32 3Z" fill="url(#selCrestG)" stroke="#7a4200" stroke-width="2.4" stroke-linejoin="round"/>
              <path d="M32 7L38 10.5V16C38 19.2 35.3 21.4 32 22.8C28.7 21.4 26 19.2 26 16V10.5L32 7Z" fill="#fff39c" opacity="0.65"/>
              <defs><linearGradient id="selCrestG" x1="32" y1="3" x2="32" y2="26.5" gradientUnits="userSpaceOnUse"><stop stop-color="#fff8b0"/><stop offset="0.55" stop-color="#ffd038"/><stop offset="1" stop-color="#d47b06"/></linearGradient></defs>
            </svg>
          </div>
          <span class="mode-wing-left" aria-hidden="true"></span>
          <span class="mode-wing-right" aria-hidden="true"></span>`
        : '';
      const selectedPillHtml = isSelected ? `<div class="mode-selected-pill">SELECTED</div>` : '';
      const lockOverlayHtml = locked
        ? `<div class="mode-lock-overlay">
            <svg class="mode-padlock-svg" width="46" height="46" viewBox="0 0 48 48" fill="none" aria-hidden="true">
              <path d="M15 21V15C15 10 19 6 24 6C29 6 33 10 33 15V21" stroke="#ffe46b" stroke-width="5" stroke-linecap="round"/>
              <path d="M15 21V15C15 10 19 6 24 6C29 6 33 10 33 15V21" stroke="#6b3400" stroke-width="2" stroke-linecap="round"/>
              <rect x="10" y="20" width="28" height="22" rx="6" fill="url(#padlockGold)" stroke="#6b3400" stroke-width="3"/>
              <circle cx="24" cy="29" r="3.4" fill="#5c2800"/>
              <path d="M22.5 31.5H25.5L26.5 37H21.5L22.5 31.5Z" fill="#5c2800"/>
              <defs><linearGradient id="padlockGold" x1="24" y1="20" x2="24" y2="42" gradientUnits="userSpaceOnUse"><stop stop-color="#fff49e"/><stop offset="0.55" stop-color="#ffc928"/><stop offset="1" stop-color="#cf7804"/></linearGradient></defs>
            </svg>
            <button type="button" class="glossy-btn btn-gold mode-unlock-btn ${this.tidalNeedCoinsError ? 'mode-unlock-shake' : ''}" data-unlock-mode="${m.id}">
              <span class="text-outline-sm">OPEN: 5,000 COINS</span>
            </button>
            ${
              this.tidalNeedCoinsError
                ? `<div class="mode-unlock-err text-outline-sm">NEED 5,000 COINS!</div>
                   <button type="button" class="glossy-btn mode-watch-ad-btn text-outline-sm" data-mode-watch-ad="${m.id}">WATCH AD (+500 COINS)</button>`
                : ''
            }
          </div>`
        : '';

      return `
        <div
          class="mode-card ${isSelected ? 'is-selected' : ''} ${locked ? 'is-locked' : ''} ${justUnlockedClass}"
          data-mode-id="${m.id}"
          role="button"
          tabindex="0"
          aria-pressed="${isSelected ? 'true' : 'false'}"
        >
          ${crestHtml}
          <div class="mode-card-inner">
            <div class="mode-card-art">
              <img src="${m.artPath}" alt="${m.title}" />
              ${this.renderModeBadgeSvg(m.badgeIcon)}
            </div>
            <div class="mode-card-info">
              <div class="mode-card-title text-outline-sm">${m.title}</div>
              <div class="mode-card-sub">${m.subtitle}</div>
              <div class="mode-online-pill">${m.onlineCount}</div>
            </div>
            ${lockOverlayHtml}
          </div>
          ${selectedPillHtml}
        </div>
      `;
    }).join('');

    this.tidalJustUnlocked = false;

    grid.querySelectorAll<HTMLElement>('.mode-card').forEach((cardEl) => {
      cardEl.addEventListener('click', () => {
        const modeId = cardEl.dataset.modeId as GameModeId | undefined;
        if (!modeId || !this.isModeUnlocked(modeId)) return;
        this.sound.play('click');
        this.selectMode(modeId);
      });
    });

    grid.querySelectorAll<HTMLButtonElement>('[data-unlock-mode]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const modeId = btn.dataset.unlockMode as GameModeId | undefined;
        if (modeId !== 'tidal') return;
        // Never charge again if Tidal Royale is already permanently unlocked
        if (this.isModeUnlocked('tidal')) {
          this.save.data.selectedMode = 'tidal';
          this.save.save();
          this.refreshLobbyBadges();
          this.renderModesModal();
          return;
        }
        if (this.save.data.coins >= TIDAL_UNLOCK_COST) {
          this.save.data.coins -= TIDAL_UNLOCK_COST;
          this.save.unlockMode('tidal');
          this.save.data.selectedMode = 'tidal';
          this.save.save();
          this.tidalNeedCoinsError = false;
          this.tidalJustUnlocked = true;
          this.sound.play('powerup');
          this.sound.play('coin', { volume: 0.75 });
          this.refreshLobbyBadges();
          this.renderModesModal();
          this.showLobbyToast('TIDAL ROYALE UNLOCKED!');
        } else {
          this.sound.play('alert', { volume: 0.55 });
          this.tidalNeedCoinsError = true;
          this.renderModesModal();
        }
      });
    });

    grid.querySelectorAll<HTMLButtonElement>('[data-mode-watch-ad]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.save.data.coins += 500;
        this.save.save();
        this.sound.play('coin', { volume: 0.7 });
        this.sound.play('powerup', { volume: 0.5 });
        this.refreshLobbyBadges();
        this.renderModesModal();
        this.showLobbyToast('+500 GOLD COINS EARNED!');
      });
    });
  }

  public openUpgradesModal(): void {
    this.closeAllModals();
    this.renderUpgradesModal();
    this.upgradesModal.style.display = 'flex';
  }

  private renderUpgradeIconSvg(id: SharkStatUpgradeId): string {
    if (id === 'swimSpeed') {
      return `<svg width="34" height="34" viewBox="0 0 40 40" fill="none" aria-hidden="true">
        <path d="M8 26C12 16 20 10 31 8C27 15 26 22 28 28C22 26 15 26 8 26Z" fill="#5ce8ff" stroke="#0b365e" stroke-width="2.6" stroke-linejoin="round"/>
        <path d="M5 17H15M4 22H11M6 31H24" stroke="#ffffff" stroke-width="2.6" stroke-linecap="round"/>
      </svg>`;
    }
    if (id === 'boostDuration') {
      return `<svg width="34" height="34" viewBox="0 0 40 40" fill="none" aria-hidden="true">
        <path d="M23 4L9 22H19L15 36L31 17H21L23 4Z" fill="#ffe44d" stroke="#7a3b00" stroke-width="2.6" stroke-linejoin="round"/>
      </svg>`;
    }
    if (id === 'biteSize') {
      return `<svg width="34" height="34" viewBox="0 0 40 40" fill="none" aria-hidden="true">
        <path d="M6 19C6 11 12.5 6 20 6C27.5 6 34 11 34 19C34 27.5 27.5 34 20 34C12.5 34 6 27.5 6 19Z" fill="#ff6b6b" stroke="#5e0e14" stroke-width="2.6"/>
        <path d="M10 17L13.5 22L17 16L20 22L23 16L26.5 22L30 17" fill="#ffffff" stroke="#5e0e14" stroke-width="2" stroke-linejoin="round"/>
        <path d="M11 26L14.5 21.5L18 26.5L21.5 21.5L25 26.5L28.5 22" fill="#ffffff" stroke="#5e0e14" stroke-width="2" stroke-linejoin="round"/>
      </svg>`;
    }
    if (id === 'foodMagnet') {
      return `<svg width="34" height="34" viewBox="0 0 40 40" fill="none" aria-hidden="true">
        <path d="M10 9V21C10 26.5 14.5 31 20 31C25.5 31 30 26.5 30 21V9H24V21C24 23.2 22.2 25 20 25C17.8 25 16 23.2 16 21V9H10Z" fill="#ff5468" stroke="#5e0e1a" stroke-width="2.4" stroke-linejoin="round"/>
        <rect x="10" y="9" width="6" height="5" fill="#e6f7ff" stroke="#5e0e1a" stroke-width="2"/>
        <rect x="24" y="9" width="6" height="5" fill="#e6f7ff" stroke="#5e0e1a" stroke-width="2"/>
      </svg>`;
    }
    if (id === 'goldGreed') {
      return `<svg width="34" height="34" viewBox="0 0 40 40" fill="none" aria-hidden="true">
        <circle cx="20" cy="20" r="14" fill="#ffd230" stroke="#783d00" stroke-width="2.8"/>
        <circle cx="20" cy="20" r="10" fill="#ffea78" stroke="#c97400" stroke-width="1.8"/>
        <text x="20" y="25.5" text-anchor="middle" fill="#783d00" font-family="'Lilita One', sans-serif" font-size="18">$</text>
      </svg>`;
    }
    // dashPower
    return `<svg width="34" height="34" viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <path d="M7 20L21 9V16L33 10L25 21L33 30L21 24V31L7 20Z" fill="#ff962e" stroke="#6b2800" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="M14 20L21 15V25L14 20Z" fill="#fff59e"/>
    </svg>`;
  }

  private renderUpgradesModal(): void {
    if (!this.save.data.sharkUpgrades) {
      this.save.data.sharkUpgrades = {
        swimSpeed: 1,
        boostDuration: 1,
        biteSize: 1,
        foodMagnet: 1,
        goldGreed: 1,
        dashPower: 1,
      };
    }
    const stats = this.save.data.sharkUpgrades;
    const coins = this.save.data.coins;
    this.upgradesCoinsEl.textContent = coins.toLocaleString();

    const listEl = this.q('#upgrades-list');
    listEl.innerHTML = SHARK_STAT_UPGRADES.map((cfg) => {
      const lv = Math.max(1, Math.min(10, stats[cfg.id] ?? 1));
      const isMax = lv >= 10;
      const cost = getStatUpgradeCost(lv);
      const canAfford = coins >= cost;
      const curBonus = lv * cfg.pctPerLevel;
      const nextBonus = (lv + 1) * cfg.pctPerLevel;
      const pctFill = (lv / 10) * 100;
      const flashClass = this.lastFlashedUpgrade === cfg.id ? 'upgrade-flash' : '';

      let actionHtml = '';
      if (isMax) {
        actionHtml = `<div class="upgrade-maxed-badge text-outline-sm">✓ MAXED</div>`;
      } else if (canAfford) {
        actionHtml = `
          <button type="button" class="glossy-btn btn-gold upgrade-buy-btn" data-stat-upgrade="${cfg.id}">
            <span class="coin-icon" style="width:20px;height:20px;font-size:12px">$</span>
            <span class="text-outline-sm">${cost.toLocaleString()}</span>
          </button>`;
      } else {
        actionHtml = `
          <div class="upgrade-short-actions">
            <button type="button" class="glossy-btn upgrade-buy-btn is-disabled" disabled aria-disabled="true">
              <span class="coin-icon" style="width:18px;height:18px;font-size:11px;opacity:0.75">$</span>
              <span>${cost.toLocaleString()}</span>
            </button>
            <button type="button" class="glossy-btn upgrade-free-coins-btn text-outline-sm" data-free-coins="500">
              <span>FREE +500</span>
              <span class="upgrade-ad-tag">COINS (AD)</span>
            </button>
          </div>`;
      }

      return `
        <div class="upgrade-h-card ${flashClass}">
          <div class="upgrade-card-head">
            <div class="upgrade-icon-circle">${this.renderUpgradeIconSvg(cfg.id)}</div>
            <div class="upgrade-card-mid">
              <div class="upgrade-card-top-row">
                <span class="upgrade-card-title text-outline-sm">${cfg.title}</span>
                <span class="upgrade-lv-pill">LV ${lv}/10</span>
              </div>
              <div class="upgrade-card-bonus">
                <span>+${curBonus}% ${cfg.unitLabel}</span>
                ${!isMax ? `<span class="upgrade-next-arrow">→ +${nextBonus}%</span>` : '<span class="upgrade-next-arrow" style="color:#8dff75">MAX</span>'}
              </div>
              <div class="upgrade-bar-track">
                <div class="upgrade-bar-fill" style="width:${pctFill}%"></div>
              </div>
            </div>
          </div>
          <div class="upgrade-card-foot">
            <div class="upgrade-card-desc">${cfg.desc}</div>
            <div class="upgrade-card-action">${actionHtml}</div>
          </div>
        </div>
      `;
    }).join('');

    this.lastFlashedUpgrade = null;

    listEl.querySelectorAll<HTMLButtonElement>('[data-stat-upgrade]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const statId = btn.dataset.statUpgrade as SharkStatUpgradeId | undefined;
        if (!statId || !this.save.data.sharkUpgrades) return;
        const curLv = this.save.data.sharkUpgrades[statId] ?? 1;
        if (curLv >= 10) return;
        const cost = getStatUpgradeCost(curLv);
        if (this.save.data.coins < cost) return;
        this.save.data.coins -= cost;
        this.save.data.sharkUpgrades[statId] = curLv + 1;
        this.save.save();
        this.lastFlashedUpgrade = statId;
        this.sound.play('powerup');
        this.sound.play('coin', { volume: 0.65 });
        this.refreshLobbyBadges();
        this.renderUpgradesModal();
      });
    });

    listEl.querySelectorAll<HTMLButtonElement>('[data-free-coins]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.save.data.coins += 500;
        this.save.save();
        this.sound.play('coin', { volume: 0.7 });
        this.sound.play('powerup', { volume: 0.55 });
        this.refreshLobbyBadges();
        this.renderUpgradesModal();
        this.showLobbyToast('+500 FREE GOLD COINS!');
      });
    });
  }

  public refreshLobbyBadges(): void {
    this.save.ensureDailyReset();
    this.lobbyCoinsEl.textContent = this.save.data.coins.toLocaleString();
    if (this.lobbyGemsEl) {
      this.lobbyGemsEl.textContent = (this.save.data.gems ?? 0).toLocaleString();
    }
    this.lobbyRankEl.textContent = `LV ${this.save.getRankNumber()}`;
    if (this.lobbyXpFillEl) {
      const xpMod = this.save.data.xp % 250;
      const pct = this.save.data.xp === 0 ? 52 : Math.max(12, Math.min(100, Math.round((xpMod / 250) * 100)));
      this.lobbyXpFillEl.style.width = `${pct}%`;
    }
    if (this.lobbyModeNameEl) {
      this.lobbyModeNameEl.textContent = getModeById(this.save.data.selectedMode).title;
    }
    if (this.modesCoinsEl) {
      this.modesCoinsEl.textContent = this.save.data.coins.toLocaleString();
    }
    if (this.upgradesCoinsEl) {
      this.upgradesCoinsEl.textContent = this.save.data.coins.toLocaleString();
    }
    if (this.marketplaceCoinsEl) {
      this.marketplaceCoinsEl.textContent = this.save.data.coins.toLocaleString();
    }
    if (this.marketplaceGemsEl) {
      this.marketplaceGemsEl.textContent = (this.save.data.gems ?? 0).toLocaleString();
    }
    const noAdsBtn = this.root.querySelector<HTMLElement>('#btn-no-ads');
    if (noAdsBtn) {
      const adFree = Boolean(this.save.data.adsRemoved);
      noAdsBtn.classList.toggle('is-adfree-active', adFree);
      const label = noAdsBtn.querySelector<HTMLElement>('.sidebar-tile-label');
      if (label) {
        label.textContent = adFree ? 'AD-FREE ✓' : 'REMOVE ADS';
      }
    }
    this.spinBadgeEl.style.display = this.save.canSpinToday() ? 'flex' : 'none';

    const daily = this.save.getDailyProgress();
    const hasReadyMission = MISSIONS.some((m) => {
      const claimed = this.save.data.claimedMissions.includes(m.id);
      return !claimed && daily[m.metric] >= m.target;
    });
    const hasDailyRewardReady = this.save.canClaimDailyRewardToday();
    this.missionsDotEl.style.display = hasDailyRewardReady || hasReadyMission ? 'flex' : 'none';

    if (this.lobbyCanvas) {
      this.syncLobbyCanvasSize();
      const skin = getSkinById(this.save.data.equippedSkin);
      drawLobbyHero(this.lobbyCanvas, skin, this.scene.sim.elapsed);
    }

    const resumeBtn = this.root.querySelector<HTMLElement>('#btn-resume-match');
    const resumeMeta = this.root.querySelector<HTMLElement>('#resume-match-meta');
    const activeMatch = this.save.getActiveMatch();
    if (resumeBtn) {
      if (activeMatch) {
        const playerSnap = activeMatch.sharks.find((s) => s.isPlayer);
        const savedLen = playerSnap ? Math.max(100, Math.round(playerSnap.mass * 2.1)) : activeMatch.maxPlayerLength;
        resumeBtn.style.display = 'inline-flex';
        if (resumeMeta) {
          resumeMeta.textContent = `${getModeById(activeMatch.mode).title} • ${savedLen.toLocaleString()}m`;
        }
      } else {
        resumeBtn.style.display = 'none';
      }
    }
  }

  public updateHud(snap: HudSnapshot): void {
    const isTitle = snap.screen === 'title';
    const isPlayingOrPaused = snap.screen === 'playing' || snap.screen === 'paused';

    this.lobbyEl.style.display = isTitle && !this.playModeOverlayOpen ? 'flex' : 'none';
    this.hudEl.style.display = isPlayingOrPaused ? 'block' : 'none';
    this.pauseModal.style.display = snap.screen === 'paused' ? 'flex' : 'none';
    if (snap.screen === 'paused') {
      const pauseInfoEl = this.root.querySelector<HTMLElement>('#pause-match-info');
      if (pauseInfoEl) {
        pauseInfoEl.textContent = `${snap.modeTitle} • ${snap.playerLength.toLocaleString()}m • ${snap.playerKills} KILLS`;
      }
    }

    if (isTitle) {
      this.lobbyCoinsEl.textContent = this.save.data.coins.toLocaleString();
      if (this.lobbyGemsEl) {
        this.lobbyGemsEl.textContent = (this.save.data.gems ?? 0).toLocaleString();
      }
      if (this.lobbyCanvas && !this.playModeOverlayOpen) {
        this.syncLobbyCanvasSize();
        const skin = getSkinById(this.save.data.equippedSkin);
        drawLobbyHero(this.lobbyCanvas, skin, this.scene.sim.elapsed);
      }
      return;
    }

    if (!isPlayingOrPaused) {
      if (this.emotePickerOpen) {
        this.emotePickerOpen = false;
        this.emoteBtnEl.classList.remove('open');
        this.emotePickerEl.classList.remove('open');
      }
      return;
    }

    this.hudCoinsEl.textContent = snap.totalCoins.toLocaleString();
    this.lbAliveEl.textContent =
      snap.mode === 'leviathan' && snap.squadAlive !== undefined && snap.squadTotal !== undefined
        ? `${snap.squadAlive}/${snap.squadTotal}`
        : `${snap.totalSharks}/${snap.maxSharks}`;

    // Mode-specific live HUD badge (Feeding Frenzy 90s timer, Leviathan Raid HP/Squad/2:30 timer, Tidal Storm Ring, 1v1 Duel)
    if (snap.mode === 'frenzy' && snap.timeLeft !== null) {
      const secs = Math.max(0, Math.ceil(snap.timeLeft));
      const mm = Math.floor(secs / 60);
      const ss = String(secs % 60).padStart(2, '0');
      this.hudModePillEl.style.display = 'flex';
      this.hudModePillEl.className = `hud-mode-pill text-outline-sm ${secs <= 15 ? 'is-urgent' : 'is-frenzy'}`;
      this.hudModePillEl.innerHTML = `<span>⏱ FRENZY ${mm}:${ss}</span>`;
    } else if (snap.mode === 'leviathan' && snap.boss) {
      const pct = Math.max(0, Math.min(100, (snap.boss.hp / Math.max(1, snap.boss.maxHp)) * 100));
      const secs = Math.max(0, Math.ceil(snap.timeLeft ?? 150));
      const mm = Math.floor(secs / 60);
      const ss = String(secs % 60).padStart(2, '0');
      const sqAlive = snap.squadAlive ?? 8;
      const sqTotal = snap.squadTotal ?? 8;
      const sqPower = snap.squadPower ?? 100;
      const readyHtml = snap.playerReadyToHunt
        ? `<div class="ready-to-hunt-pill">⚡ READY TO HUNT!</div>`
        : '';
      this.hudModePillEl.style.display = 'flex';
      this.hudModePillEl.className = 'hud-mode-pill text-outline-sm is-boss';
      this.hudModePillEl.innerHTML = `
        <div class="raid-hud-wrap">
          <div class="raid-top-row">
            <span>☠ LEVIATHAN HP ${snap.boss.hp}/${snap.boss.maxHp}</span>
            <span class="raid-timer-chip">⏱ ${mm}:${ss}</span>
          </div>
          <div class="boss-hp-track"><div class="boss-hp-fill" style="width:${pct.toFixed(1)}%"></div></div>
          <div class="raid-squad-row">
            <span>SQUAD ALIVE: ${sqAlive}/${sqTotal}</span>
            <div class="squad-power-track"><div class="squad-power-fill" style="width:${sqPower}%"></div></div>
            <span>POWER ${sqPower}%</span>
          </div>
          ${readyHtml}
        </div>`;
    } else if (snap.mode === 'tidal' && snap.stormRingRadius !== null) {
      this.hudModePillEl.style.display = 'flex';
      this.hudModePillEl.className = 'hud-mode-pill text-outline-sm is-tidal';
      this.hudModePillEl.innerHTML = `<span>⚡ STORM RING: ${Math.round(snap.stormRingRadius).toLocaleString()}m</span>`;
    } else if (snap.mode === 'duel') {
      this.hudModePillEl.style.display = 'flex';
      this.hudModePillEl.className = 'hud-mode-pill text-outline-sm is-duel';
      this.hudModePillEl.innerHTML = `<span>⚔ 1V1 APEX DUEL</span>`;
    } else if (snap.mode === 'nightmare') {
      this.hudModePillEl.style.display = 'flex';
      this.hudModePillEl.className = 'hud-mode-pill text-outline-sm is-duel';
      this.hudModePillEl.innerHTML = `<span>☠ VERY HARD • 10,000+ APEX</span>`;
    } else {
      this.hudModePillEl.style.display = 'none';
    }

    // Update boost stamina & emote cooldown button appearance
    const boostLabelEl = this.q('#boost-label');
    if (snap.boostCooldown > 0) {
      this.boostBtnEl.style.opacity = '0.48';
      boostLabelEl.textContent = `${Math.ceil(snap.boostCooldown)}s`;
    } else if (snap.boostActive) {
      this.boostBtnEl.style.opacity = '1';
      boostLabelEl.textContent = `${Math.max(1, Math.ceil(snap.boostEnergy * 10))}s`;
    } else {
      this.boostBtnEl.style.opacity = snap.boostReady ? String(0.72 + snap.boostEnergy * 0.28) : '0.45';
      boostLabelEl.textContent = 'BOOST';
    }
    this.emoteBtnEl.style.opacity = snap.playerEmoteCooldown > 0 ? '0.55' : '1';

    // Top-5 Leaderboard (with Gold #1, Silver #2, Bronze #3 crown icons)
    let lbHtml = '';
    const rankCrownSvg = (rank: number): string => {
      if (rank < 1 || rank > 3) return '';
      const fill = rank === 1 ? '#ffd22e' : rank === 2 ? '#dce9f5' : '#e08b46';
      const stroke = rank === 1 ? '#5c2a00' : rank === 2 ? '#2b4257' : '#522405';
      return `<svg style="display:inline-block;vertical-align:-2px;margin-right:4px" width="15" height="12" viewBox="0 0 20 16" fill="none" aria-hidden="true"><path d="M2 13L1 4L6 8.5L10 1.5L14 8.5L19 4L18 13H2Z" fill="${fill}" stroke="${stroke}" stroke-width="1.8" stroke-linejoin="round"/></svg>`;
    };
    for (const row of snap.leaderboard) {
      const crownPrefix = rankCrownSvg(row.rank);
      lbHtml += `<div class="lb-row ${row.isPlayer ? 'is-player' : ''}">
        <span class="lb-name">${crownPrefix}${row.rank}. ${row.name} - ${row.score.toLocaleString()}</span>
      </div>`;
    }
    this.lbRowsEl.innerHTML = lbHtml;
    this.lbFooterEl.textContent = `LENGTH: ${snap.playerLength.toLocaleString()}m • KILLS: ${snap.playerKills}`;

    // Active Battlefield Power-Up Timers, Jellyfish Slow & Storm Trap Chips
    let puHtml = '';
    if (snap.trappedTimer > 0) {
      puHtml += `<span class="pu-chip" style="border-color:#7ef9ff;background:rgba(4,48,92,0.92)">🌀 STORM ${Math.ceil(snap.trappedTimer)}s</span>`;
    }
    if (snap.jellySlowTimer > 0) {
      puHtml += `<span class="pu-chip" style="border-color:#f58cff;background:rgba(76,18,98,0.9)">🪼 STUNG ${Math.ceil(snap.jellySlowTimer)}s</span>`;
    }
    if (snap.turboTimer > 0) {
      puHtml += `<span class="pu-chip" style="border-color:#ffe84d;background:rgba(128,84,0,0.9)">⚡ TURBO ${Math.ceil(snap.turboTimer)}s</span>`;
    }
    if (snap.magnetTimer > 0) {
      puHtml += `<span class="pu-chip" style="border-color:#66d9ff;background:rgba(12,68,136,0.9)">🌀 MAGNET ${Math.ceil(snap.magnetTimer)}s</span>`;
    }
    if (snap.bubbleShieldActive) {
      puHtml += `<span class="pu-chip" style="border-color:#42f5ff;background:rgba(10,92,118,0.9)">🫧 SHIELD</span>`;
    }
    if (snap.goldRushTimer > 0) {
      puHtml += `<span class="pu-chip" style="border-color:#ffd230;background:rgba(136,76,0,0.9)">⭐ 2X GOLD ${Math.ceil(snap.goldRushTimer)}s</span>`;
    }
    if (snap.giantTimer > 0) {
      puHtml += `<span class="pu-chip" style="border-color:#ff6b6b;background:rgba(138,16,24,0.9)">🔴 GIANT ${Math.ceil(snap.giantTimer)}s</span>`;
    }
    if (snap.frenzyTimer > 0) puHtml += `<span class="pu-chip" style="border-color:#ff9922">🔥 2x ${Math.ceil(snap.frenzyTimer)}s</span>`;
    if (snap.ghostTimer > 0) puHtml += `<span class="pu-chip" style="border-color:#42eeff">👻 ${Math.ceil(snap.ghostTimer)}s</span>`;
    this.powerupBarEl.innerHTML = puHtml;

    // Draw Circular Radar Mini-Map
    this.drawMinimap(snap);
  }

  private drawMinimapCrown(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    rank: 1 | 2 | 3,
    scale = 1,
  ): void {
    // #1 King Bounty shark uses a prominent red crown icon on the radar mini-map
    const fill = rank === 1 ? '#ff3b4e' : rank === 2 ? '#e2eef8' : '#e08b46';
    const stroke = rank === 1 ? '#5c0812' : rank === 2 ? '#253c52' : '#4f2204';
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.beginPath();
    ctx.moveTo(-6, 4);
    ctx.lineTo(-7, -3);
    ctx.lineTo(-3, 0);
    ctx.lineTo(0, -5);
    ctx.lineTo(3, 0);
    ctx.lineTo(7, -3);
    ctx.lineTo(6, 4);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = stroke;
    ctx.stroke();
    ctx.restore();
  }

  private drawMinimap(snap: HudSnapshot): void {
    const ctx = this.minimapCtx;
    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const mapR = cx - 9;
    const scale = mapR / snap.minimap.arenaRadius;

    ctx.clearRect(0, 0, w, h);

    // Concentric radar rings & subtle crosshairs
    ctx.strokeStyle = 'rgba(130, 224, 255, 0.22)';
    ctx.lineWidth = 1.4;
    for (const f of [0.33, 0.66, 1.0]) {
      ctx.beginPath();
      ctx.arc(cx, cy, mapR * f, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(cx - mapR, cy);
    ctx.lineTo(cx + mapR, cy);
    ctx.moveTo(cx, cy - mapR);
    ctx.lineTo(cx, cy + mapR);
    ctx.stroke();

    // Glowing Red Danger Arc on the side nearest the player's closest arena wall
    const pDist = Math.hypot(snap.minimap.player.x, snap.minimap.player.y);
    const dangerAngle = pDist > 60 ? Math.atan2(snap.minimap.player.y, snap.minimap.player.x) : 0;
    const arcHalf = 0.72 + Math.min(0.65, (pDist / snap.minimap.arenaRadius) * 0.7);
    ctx.strokeStyle = 'rgba(255, 76, 86, 0.92)';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, mapR - 2, dangerAngle - arcHalf, dangerAngle + arcHalf);
    ctx.stroke();

    // Tidal Royale Shrinking Electric Storm Ring
    if (snap.minimap.stormRingRadius !== null) {
      const sr = Math.max(4, snap.minimap.stormRingRadius * scale);
      ctx.strokeStyle = 'rgba(72, 232, 255, 0.95)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(cx, cy, sr, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Small Water Storms (swirling cyan rings)
    for (const st of snap.minimap.storms) {
      const sx = cx + st.x * scale;
      const sy = cy + st.y * scale;
      ctx.strokeStyle = 'rgba(126, 249, 255, 0.85)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(sx, sy, 4.2, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Jellyfish hazards (soft violet dots)
    for (const jf of snap.minimap.jellyfish) {
      const jx = cx + jf.x * scale;
      const jy = cy + jf.y * scale;
      ctx.fillStyle = 'rgba(242, 132, 255, 0.72)';
      ctx.beginPath();
      ctx.arc(jx, jy, 2.0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Human divers (bright cyan dots)
    for (const dv of snap.minimap.divers) {
      const dx = cx + dv.x * scale;
      const dy = cy + dv.y * scale;
      ctx.fillStyle = '#5ef8ff';
      ctx.beginPath();
      ctx.arc(dx, dy, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Random Shiny Gold Fish dots
    for (const gf of snap.minimap.goldFish) {
      const gx = cx + gf.x * scale;
      const gy = cy + gf.y * scale;
      ctx.fillStyle = '#ffe44d';
      ctx.beginPath();
      ctx.arc(gx, gy, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Battlefield Power-Up Orbs (glowing color-coded dots)
    const puDotColors: Record<string, string> = {
      turbo: '#ffe84d',
      magnet: '#52c8ff',
      shield: '#42f5ff',
      gold_rush: '#ffbe26',
      giant: '#ff5252',
    };
    for (const pu of snap.minimap.powerUps ?? []) {
      const px = cx + pu.x * scale;
      const py = cy + pu.y * scale;
      const col = puDotColors[pu.type] ?? '#ffffff';
      ctx.fillStyle = col;
      ctx.globalAlpha = 0.38;
      ctx.beginPath();
      ctx.arc(px, py, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(px, py, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Rival bots & Allies
    for (const b of snap.minimap.bots) {
      const bx = cx + b.x * scale;
      const by = cy + b.y * scale;
      ctx.fillStyle = b.ally ? '#5ec8ff' : b.big ? 'rgba(255, 118, 134, 0.85)' : 'rgba(170, 236, 255, 0.68)';
      ctx.beginPath();
      ctx.arc(bx, by, b.ally ? 3.2 : b.big ? 2.6 : 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Leviathan Boss Marker
    if (snap.minimap.boss) {
      const bx = cx + snap.minimap.boss.x * scale;
      const by = cy + snap.minimap.boss.y * scale;
      ctx.fillStyle = '#ff2e3b';
      ctx.strokeStyle = '#ffe866';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(bx, by, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // All active Special Fish Golden Star Icons (up to 3 at once)
    for (const sp of snap.minimap.specials) {
      const sx = cx + sp.x * scale;
      const sy = cy + sp.y * scale;
      const pulse = 7.5 + Math.sin(performance.now() * 0.01) * 2.0;
      ctx.strokeStyle = 'rgba(255, 234, 96, 0.72)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(sx, sy, pulse, 0, Math.PI * 2);
      ctx.stroke();

      ctx.save();
      ctx.translate(sx, sy);
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI) / 5 - Math.PI / 2;
        const r = i % 2 === 0 ? 6.5 : 3.0;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fillStyle = '#ffe44d';
      ctx.fill();
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = '#6e3400';
      ctx.stroke();
      ctx.restore();
    }

    // Rare Golden Treasure Chests (pulsing golden chest icons on radar)
    const chestPulse = 0.65 + Math.sin(performance.now() * 0.008) * 0.35;
    for (const ch of snap.minimap.treasureChests ?? []) {
      const tx = cx + ch.x * scale;
      const ty = cy + ch.y * scale;

      // Soft pulsing golden radar halo ring
      ctx.strokeStyle = `rgba(255, 224, 77, ${0.42 + chestPulse * 0.45})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(tx, ty, 6.2 + chestPulse * 2.2, 0, Math.PI * 2);
      ctx.stroke();

      // Crisp miniature golden chest silhouette (rounded box + lid seam + clasp dot)
      ctx.save();
      ctx.translate(tx, ty);
      ctx.fillStyle = '#ffd22e';
      ctx.strokeStyle = '#5c2a00';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-4.6, -3.6, 9.2, 7.2, 1.8);
      ctx.fill();
      ctx.stroke();
      // Lid seam
      ctx.beginPath();
      ctx.moveTo(-4.4, -0.4);
      ctx.lineTo(4.4, -0.4);
      ctx.strokeStyle = '#7a3c00';
      ctx.lineWidth = 1.1;
      ctx.stroke();
      // Bright centre lock clasp
      ctx.fillStyle = '#fff9c4';
      ctx.beginPath();
      ctx.arc(0, -0.3, 1.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Top 3 Sharks on Mini-Map (#1 King Bounty with Red Crown icon!)
    const topThree = snap.minimap.topThree ?? [];
    const orderedTop = [...topThree].sort((a, b) => b.rank - a.rank);
    const pulseNow = performance.now() * 0.008;
    for (const entry of orderedTop) {
      if (entry.isPlayer) continue;
      const tx = cx + entry.x * scale;
      const ty = cy + entry.y * scale;
      const isKing = entry.rank === 1;
      const isSilver = entry.rank === 2;
      const dotColor = isKing ? '#ff3b4e' : isSilver ? '#dce9f5' : '#e08b46';
      const ringColor = isKing
        ? 'rgba(255, 72, 88, 0.85)'
        : isSilver
          ? 'rgba(216, 232, 248, 0.7)'
          : 'rgba(224, 139, 70, 0.7)';
      const strokeColor = isKing ? '#5c0812' : isSilver ? '#243a52' : '#4f2204';
      const dotR = isKing ? 4.4 : isSilver ? 3.8 : 3.4;

      ctx.strokeStyle = ringColor;
      ctx.lineWidth = isKing ? 1.8 : 1.3;
      ctx.beginPath();
      ctx.arc(tx, ty, dotR + 2.4 + (isKing ? Math.sin(pulseNow) * 1.4 : 0), 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = dotColor;
      ctx.beginPath();
      ctx.arc(tx, ty, dotR, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 1.3;
      ctx.strokeStyle = strokeColor;
      ctx.stroke();

      const crownScale = isKing ? 0.98 : isSilver ? 0.84 : 0.76;
      this.drawMinimapCrown(ctx, tx, ty - (dotR + 5.2), entry.rank, crownScale);
    }

    // Player White Directional Arrow (pointing in exact swim heading!)
    if (snap.minimap.player.alive) {
      const px = cx + snap.minimap.player.x * scale;
      const py = cy + snap.minimap.player.y * scale;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(snap.minimap.player.angle);
      ctx.beginPath();
      ctx.moveTo(9, 0);
      ctx.lineTo(-6, -5.8);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-6, 5.8);
      ctx.closePath();
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = '#08284a';
      ctx.stroke();
      ctx.restore();

      const playerTop = topThree.find((t) => t.isPlayer);
      if (playerTop) {
        const crownScale = playerTop.rank === 1 ? 0.96 : playerTop.rank === 2 ? 0.84 : 0.76;
        this.drawMinimapCrown(ctx, px, py - 11.5, playerTop.rank, crownScale);
      }
    }
  }

  private renderShop(): void {
    this.q('#shop-coins').textContent = this.save.data.coins.toLocaleString();
    this.q('#shop-gems').textContent = (this.save.data.gems ?? 0).toLocaleString();

    this.shopModal.querySelectorAll<HTMLButtonElement>('.shop-nav-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.shopTab === this.shopTab);
    });

    const grid = this.q('#shop-grid');
    grid.innerHTML = '';

    if (this.shopTab === 'upgrades') {
      this.renderShopUpgrades(grid);
      return;
    }

    const trials = this.save.data.trialSkins ?? {};
    const isSkinOwned = (skin: SharkSkinDef): boolean => {
      const milestoneReached =
        (skin.unlockKills !== undefined && this.save.data.totalKills >= skin.unlockKills) ||
        (skin.unlockLength !== undefined && this.save.data.bestLength >= skin.unlockLength);
      return this.save.data.unlockedSkins.includes(skin.id) || milestoneReached;
    };

    let skins: SharkSkinDef[] = SHARK_SKINS;
    if (this.shopTab === 'owned') {
      skins = SHARK_SKINS.filter((s) => isSkinOwned(s) || (trials[s.id] ?? 0) > 0);
    } else if (this.shopTab === 'specials') {
      skins = SHARK_SKINS.filter((s) => Boolean(s.promoTrial) || s.unlockKills !== undefined || s.unlockLength !== undefined);
    }

    if (skins.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'shop-empty-msg text-outline-sm';
      empty.textContent = 'No sharks here yet — unlock or try sharks from ALL SHARKS!';
      grid.appendChild(empty);
      return;
    }

    const equipSkin = (skin: SharkSkinDef, permanentlyOwned: boolean) => {
      this.sound.play('click');
      if (permanentlyOwned && !this.save.data.unlockedSkins.includes(skin.id)) {
        this.save.data.unlockedSkins.push(skin.id);
      }
      this.save.data.equippedSkin = skin.id;
      this.save.save();
      this.scene.refreshPlayerCosmetics();
      this.refreshLobbyBadges();
      this.renderShop();
    };

    const buySkin = (skin: SharkSkinDef) => {
      if (this.save.data.coins >= skin.price) {
        this.sound.play('powerup');
        this.save.data.coins -= skin.price;
        if (!this.save.data.unlockedSkins.includes(skin.id)) {
          this.save.data.unlockedSkins.push(skin.id);
        }
        if (this.save.data.trialSkins && this.save.data.trialSkins[skin.id]) {
          delete this.save.data.trialSkins[skin.id];
        }
        this.save.data.equippedSkin = skin.id;
        this.save.save();
        this.scene.refreshPlayerCosmetics();
        this.refreshLobbyBadges();
        this.renderShop();
        this.showLobbyToast(`UNLOCKED ${skin.name.toUpperCase()}!`);
      } else {
        this.sound.play('clash', { volume: 0.35 });
        const needed = skin.price - this.save.data.coins;
        this.showLobbyToast(`NEED ${needed.toLocaleString()} MORE COINS!`);
      }
    };

    const buySkinWithGems = (skin: SharkSkinDef) => {
      const gemCost = skin.gemPrice ?? DEFAULT_SKIN_GEM_PRICE;
      const currentGems = this.save.data.gems ?? 0;
      if (currentGems >= gemCost) {
        this.sound.play('powerup');
        this.save.data.gems = currentGems - gemCost;
        if (!this.save.data.unlockedSkins.includes(skin.id)) {
          this.save.data.unlockedSkins.push(skin.id);
        }
        if (this.save.data.trialSkins && this.save.data.trialSkins[skin.id]) {
          delete this.save.data.trialSkins[skin.id];
        }
        this.save.data.equippedSkin = skin.id;
        this.save.save();
        this.scene.refreshPlayerCosmetics();
        this.refreshLobbyBadges();
        this.renderShop();
        this.showLobbyToast(`UNLOCKED ${skin.name.toUpperCase()}!`);
      } else {
        this.sound.play('clash', { volume: 0.35 });
        const needed = gemCost - currentGems;
        this.showLobbyToast(`NEED ${needed.toLocaleString()} MORE GEMS!`);
      }
    };

    const startTrial = (skin: SharkSkinDef) => {
      this.sound.play('powerup');
      if (!this.save.data.trialSkins) this.save.data.trialSkins = {};
      this.save.data.trialSkins[skin.id] = 3;
      this.save.data.equippedSkin = skin.id;
      this.save.save();
      this.scene.refreshPlayerCosmetics();
      this.refreshLobbyBadges();
      this.renderShop();
      this.showLobbyToast(`${skin.name.toUpperCase()} — 3-ROUND TRIAL ACTIVE!`);
    };

    const playScreenSvg = `<svg width="20" height="16" viewBox="0 0 22 16" fill="none" aria-hidden="true"><rect x="1" y="1" width="20" height="14" rx="3" fill="#5e2a00" stroke="#fff3b0" stroke-width="1.5"/><path d="M9 4.5L15 8L9 11.5V4.5Z" fill="#ffe670"/></svg>`;
    const clapperSvg = `<svg width="22" height="20" viewBox="0 0 24 22" fill="none" aria-hidden="true"><rect x="2" y="7" width="20" height="13" rx="2.5" fill="#233044" stroke="#ffffff" stroke-width="1.6"/><path d="M2 8L21 4L22 8L3 12L2 8Z" fill="#ffffff" stroke="#233044" stroke-width="1.2"/><path d="M7 6.8L9 10.6M13 5.5L15 9.3M18 4.4L20 8.2" stroke="#233044" stroke-width="2"/><path d="M10 11L15 13.8L10 16.6V11Z" fill="#ffe670"/></svg>`;
    const trophySvg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 4H18V10C18 13.5 15.3 16 12 16C8.7 16 6 13.5 6 10V4Z" fill="#ffd447" stroke="#6e3a00" stroke-width="1.8"/><path d="M6 6H3.5C3.2 9.5 4.8 11.5 6.8 11.5M18 6H20.5C20.8 9.5 19.2 11.5 17.2 11.5" stroke="#f5b01e" stroke-width="2" stroke-linecap="round"/><rect x="10.2" y="16" width="3.6" height="3.2" fill="#e59a12"/><rect x="7.5" y="19" width="9" height="2.4" rx="1" fill="#8a4c14"/></svg>`;
    const checkSvg = `<svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M4 10.5L8.2 14.8L16.5 5.5" stroke="#ffffff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    const miniGemSvg = `<span class="shop-mini-gem" aria-hidden="true"><svg width="17" height="15" viewBox="0 0 40 36" fill="none"><path d="M10 4H30L38 14L20 34L2 14L10 4Z" fill="#5ee7ff" stroke="#083254" stroke-width="3" stroke-linejoin="round"/><path d="M2 14H38" stroke="#d4fbff" stroke-width="2"/><path d="M10 4L20 14L30 4" fill="rgba(255,255,255,0.45)"/></svg></span>`;

    for (const skin of skins) {
      const owned = isSkinOwned(skin);
      const trialRounds = owned ? 0 : trials[skin.id] ?? 0;
      const canUse = owned || trialRounds > 0;
      const equipped = this.save.data.equippedSkin === skin.id;
      const showPromo = !canUse && skin.promoTrial === 'promo';
      const showAdTrial = !canUse && skin.promoTrial === 'ad_trial';
      const gemCost = skin.gemPrice ?? DEFAULT_SKIN_GEM_PRICE;

      const card = document.createElement('div');
      card.className = 'shop-card';
      if (equipped) card.classList.add('is-equipped');
      else if (showPromo) card.classList.add('is-promo');
      else if (showAdTrial) card.classList.add('is-ad-trial');

      // Top Golden Promo / Ad Trial Ribbon
      if (showPromo) {
        const ribbon = document.createElement('div');
        ribbon.className = 'shop-promo-ribbon';
        ribbon.innerHTML = `<span class="shop-promo-ribbon-title">PROMO TRIAL!</span><span class="shop-promo-ribbon-sub">Watch Ad to Play 3 Rounds</span>`;
        card.appendChild(ribbon);
      } else if (showAdTrial) {
        const ribbon = document.createElement('div');
        ribbon.className = 'shop-promo-ribbon';
        ribbon.innerHTML = `<span class="shop-promo-ribbon-title">AD TRIAL AVAILABLE!</span>`;
        card.appendChild(ribbon);
      }

      // Glossy 2.5D Shark Illustration
      const artWrap = document.createElement('div');
      artWrap.className = 'shop-card-art';
      const mapping = getSkinRasterMapping(skin.id);
      const img = document.createElement('img');
      img.src = mapping.assetPath;
      img.alt = skin.name;
      img.decoding = 'sync';
      const tightAssets = new Set([
        'raw_shark_goblin',
        'raw_shark_whale',
        'raw_shark_pirate',
        'raw_shark_ice',
        'raw_shark_neon',
        'raw_shark_venom_viper',
        'raw_shark_steampunk',
        'raw_shark_sunburst_tiger',
        'raw_shark_apex_kraken',
      ]);
      if (!tightAssets.has(mapping.assetKey)) {
        img.className = 'padded-art';
      }
      if (mapping.filter) {
        img.style.filter = `${mapping.filter} drop-shadow(0 6px 8px rgba(0, 12, 28, 0.48))`;
      }
      artWrap.appendChild(img);
      card.appendChild(artWrap);

      // Name + Colored Rarity / Type Pill
      const nameEl = document.createElement('div');
      nameEl.className = 'shop-card-name';
      nameEl.textContent = skin.name;
      card.appendChild(nameEl);

      if (!showPromo && !showAdTrial) {
        const pill = document.createElement('span');
        pill.className = `shop-type-pill pill-${skin.badgeStyle ?? 'ocean'}`;
        pill.textContent = (skin.speciesLabel ?? skin.shape).toUpperCase();
        card.appendChild(pill);
      }

      // Actions Footer
      const actions = document.createElement('div');
      actions.className = 'shop-card-actions';

      if (equipped) {
        const btn = document.createElement('button');
        btn.className = 'shop-btn-equipped';
        btn.innerHTML = `${checkSvg}<span>${trialRounds > 0 ? `TRIAL (${trialRounds})` : 'EQUIPPED'}</span>`;
        actions.appendChild(btn);
      } else if (canUse) {
        const btn = document.createElement('button');
        btn.className = 'shop-btn-equip';
        btn.textContent = trialRounds > 0 ? `EQUIP (${trialRounds} TRIES)` : 'EQUIP';
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          equipSkin(skin, owned);
        });
        actions.appendChild(btn);
      } else if (showPromo || showAdTrial) {
        const trialBtn = document.createElement('button');
        trialBtn.className = 'shop-btn-trial';
        trialBtn.innerHTML = `${playScreenSvg}<span class="shop-btn-trial-copy">WATCH AD:<br/>TRY 3 ROUNDS</span>${clapperSvg}`;
        trialBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          startTrial(skin);
        });
        actions.appendChild(trialBtn);

        const dualRow = document.createElement('div');
        dualRow.className = 'shop-dual-inline-row';

        const orBtn = document.createElement('button');
        orBtn.className = 'shop-or-price text-outline-sm';
        orBtn.innerHTML = `<span class="shop-mini-coin">$</span><span>${skin.price.toLocaleString()}</span>`;
        orBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          buySkin(skin);
        });
        dualRow.appendChild(orBtn);

        const gemInlineBtn = document.createElement('button');
        gemInlineBtn.className = 'shop-btn-buy-gem-inline text-outline-sm';
        gemInlineBtn.dataset.buyGemSkin = skin.id;
        gemInlineBtn.innerHTML = `${miniGemSvg}<span>${gemCost.toLocaleString()}</span>`;
        gemInlineBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          buySkinWithGems(skin);
        });
        dualRow.appendChild(gemInlineBtn);

        actions.appendChild(dualRow);
      } else if (skin.unlockKills !== undefined || skin.unlockLength !== undefined) {
        const isKills = skin.unlockKills !== undefined;
        const cur = isKills ? this.save.data.totalKills : this.save.data.bestLength;
        const target = isKills ? (skin.unlockKills ?? 1) : (skin.unlockLength ?? 1);
        const pct = Math.max(4, Math.min(100, Math.round((cur / target) * 100)));
        const label = isKills ? `${Math.min(cur, target)}/${target} KILLS` : `${Math.min(cur, target).toLocaleString()}/${target.toLocaleString()}m`;

        const mRow = document.createElement('div');
        mRow.className = 'shop-milestone-row';
        mRow.innerHTML = `${trophySvg}<div class="shop-milestone-bar"><div class="shop-milestone-fill" style="width:${pct}%"></div><span class="shop-milestone-text">${label}</span></div>`;
        actions.appendChild(mRow);

        const dualRow = document.createElement('div');
        dualRow.className = 'shop-dual-inline-row';

        const priceBtn = document.createElement('button');
        priceBtn.className = 'shop-btn-buy-inline text-outline-sm';
        priceBtn.innerHTML = `<span class="shop-mini-coin">$</span><span>${skin.price.toLocaleString()}</span>`;
        priceBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          buySkin(skin);
        });
        dualRow.appendChild(priceBtn);

        const gemInlineBtn = document.createElement('button');
        gemInlineBtn.className = 'shop-btn-buy-gem-inline text-outline-sm';
        gemInlineBtn.dataset.buyGemSkin = skin.id;
        gemInlineBtn.innerHTML = `${miniGemSvg}<span>${gemCost.toLocaleString()}</span>`;
        gemInlineBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          buySkinWithGems(skin);
        });
        dualRow.appendChild(gemInlineBtn);

        actions.appendChild(dualRow);
      } else {
        const dualRow = document.createElement('div');
        dualRow.className = 'shop-dual-buy-row';

        const buyBtn = document.createElement('button');
        buyBtn.className = 'shop-btn-buy text-outline-sm';
        buyBtn.innerHTML = `<span class="shop-mini-coin">$</span><span>${skin.price.toLocaleString()}</span>`;
        buyBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          buySkin(skin);
        });
        dualRow.appendChild(buyBtn);

        const buyGemBtn = document.createElement('button');
        buyGemBtn.className = 'shop-btn-buy-gem text-outline-sm';
        buyGemBtn.dataset.buyGemSkin = skin.id;
        buyGemBtn.innerHTML = `${miniGemSvg}<span>${gemCost.toLocaleString()}</span>`;
        buyGemBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          buySkinWithGems(skin);
        });
        dualRow.appendChild(buyGemBtn);

        actions.appendChild(dualRow);
      }

      card.appendChild(actions);
      grid.appendChild(card);
    }
  }

  private renderShopUpgrades(grid: HTMLElement): void {
    const upgrades = this.save.data.upgrades ?? { speed: 0, boost: 0, magnet: 0, coinBonus: 0 };
    this.save.data.upgrades = upgrades;

    const iconMap: Record<'speed' | 'boost' | 'magnet' | 'coinBonus', string> = {
      speed: '⚡',
      boost: '🚀',
      magnet: '🧲',
      coinBonus: '💰',
    };
    const pillMap: Record<'speed' | 'boost' | 'magnet' | 'coinBonus', string> = {
      speed: 'pill-cyber',
      boost: 'pill-lava',
      magnet: 'pill-neon',
      coinBonus: 'pill-royal',
    };

    for (const up of SHOP_UPGRADES) {
      const lv = upgrades[up.id] ?? 0;
      const maxed = lv >= up.maxLevel;
      const cost = up.basePrice + lv * up.priceStep;

      const card = document.createElement('div');
      card.className = `shop-card ${maxed ? 'is-equipped' : ''}`;

      const art = document.createElement('div');
      art.className = 'shop-card-art';
      art.style.fontSize = '44px';
      art.textContent = iconMap[up.id];
      card.appendChild(art);

      const nameEl = document.createElement('div');
      nameEl.className = 'shop-card-name';
      nameEl.textContent = up.name;
      card.appendChild(nameEl);

      const pill = document.createElement('span');
      pill.className = `shop-type-pill ${pillMap[up.id]}`;
      pill.textContent = `LV ${lv}/${up.maxLevel} • ${up.bonusPerLevel}`;
      card.appendChild(pill);

      const pips = document.createElement('div');
      pips.className = 'shop-upgrade-pips';
      for (let i = 0; i < up.maxLevel; i++) {
        const pip = document.createElement('span');
        pip.className = `shop-upgrade-pip ${i < lv ? 'filled' : ''}`;
        pips.appendChild(pip);
      }
      card.appendChild(pips);

      const desc = document.createElement('div');
      desc.className = 'shop-upgrade-desc';
      desc.textContent = up.description;
      card.appendChild(desc);

      const actions = document.createElement('div');
      actions.className = 'shop-card-actions';
      if (maxed) {
        const btn = document.createElement('button');
        btn.className = 'shop-btn-equipped';
        btn.textContent = '✓ MAXED';
        actions.appendChild(btn);
      } else {
        const btn = document.createElement('button');
        btn.className = 'shop-btn-buy text-outline-sm';
        btn.innerHTML = `<span class="shop-mini-coin">$</span><span>${cost.toLocaleString()}</span>`;
        btn.addEventListener('click', () => {
          if (this.save.data.coins >= cost) {
            this.sound.play('powerup');
            this.save.data.coins -= cost;
            upgrades[up.id] = lv + 1;
            this.save.save();
            this.refreshLobbyBadges();
            this.renderShop();
            this.showLobbyToast(`${up.name.toUpperCase()} UPGRADED TO LV ${lv + 1}!`);
          } else {
            this.sound.play('clash', { volume: 0.35 });
            this.showLobbyToast(`NEED ${(cost - this.save.data.coins).toLocaleString()} MORE COINS!`);
          }
        });
        actions.appendChild(btn);
      }
      card.appendChild(actions);
      grid.appendChild(card);
    }
  }

  private drawWheelIcon(
    ctx: CanvasRenderingContext2D,
    icon: (typeof SPIN_REWARDS)[number]['icon'],
  ): void {
    ctx.save();
    if (icon === 'coins_small' || icon === 'coins_medium') {
      // Glossy gold coin stack
      const drawCoin = (x: number, y: number, r: number) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.beginPath();
        ctx.arc(0, 3, r, 0, Math.PI * 2);
        ctx.fillStyle = '#9e5300';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        const g = ctx.createRadialGradient(-r * 0.3, -r * 0.35, 1, 0, 0, r);
        g.addColorStop(0, '#fff7a8');
        g.addColorStop(0.55, '#ffd02e');
        g.addColorStop(1, '#d97e00');
        ctx.fillStyle = g;
        ctx.fill();
        ctx.lineWidth = 2.2;
        ctx.strokeStyle = '#6e3400';
        ctx.stroke();
        ctx.fillStyle = '#8c4400';
        ctx.font = `bold ${Math.round(r * 1.15)}px "Lilita One", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('$', 0, 1);
        ctx.restore();
      };
      drawCoin(-14, 10, 13);
      drawCoin(14, 12, 13);
      drawCoin(2, -7, 14.5);
    } else if (icon === 'money_bag') {
      // Gold money bag with '$' and stray coins
      ctx.beginPath();
      ctx.moveTo(-10, -16);
      ctx.lineTo(10, -16);
      ctx.lineTo(7, -8);
      ctx.lineTo(-7, -8);
      ctx.closePath();
      ctx.fillStyle = '#e5a428';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#5c2c00';
      ctx.stroke();

      ctx.beginPath();
      ctx.ellipse(0, 6, 19, 17, 0, 0, Math.PI * 2);
      const bg = ctx.createRadialGradient(-6, 0, 2, 0, 6, 20);
      bg.addColorStop(0, '#ffe88a');
      bg.addColorStop(0.6, '#d99a32');
      bg.addColorStop(1, '#a66812');
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = '#5c2c00';
      ctx.stroke();

      ctx.fillStyle = '#5c2c00';
      ctx.font = 'bold 20px "Lilita One", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('$', 0, 8);

      // Small coins around base
      for (const [cx, cy] of [[-18, 17], [17, 18]]) {
        ctx.beginPath();
        ctx.arc(cx, cy, 7.5, 0, Math.PI * 2);
        ctx.fillStyle = '#ffd538';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#6e3400';
        ctx.stroke();
      }
    } else if (icon === 'boost_rocket') {
      // Yellow lightning bolt + red/white rocket
      ctx.save();
      ctx.translate(-10, -12);
      ctx.beginPath();
      ctx.moveTo(4, -14);
      ctx.lineTo(-8, 2);
      ctx.lineTo(0, 2);
      ctx.lineTo(-4, 15);
      ctx.lineTo(11, -2);
      ctx.lineTo(2, -2);
      ctx.closePath();
      ctx.fillStyle = '#ffe94d';
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = '#6e3400';
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.translate(8, 10);
      ctx.rotate(-0.45);
      // Rocket flame
      ctx.beginPath();
      ctx.moveTo(-18, -5);
      ctx.lineTo(-28, 0);
      ctx.lineTo(-18, 5);
      ctx.closePath();
      ctx.fillStyle = '#ffd83d';
      ctx.fill();
      // Rocket body
      ctx.beginPath();
      ctx.ellipse(0, 0, 18, 9, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#f5f8fc';
      ctx.fill();
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = '#2d3b4e';
      ctx.stroke();
      // Red nose cone
      ctx.beginPath();
      ctx.arc(10, 0, 8, -Math.PI * 0.45, Math.PI * 0.45);
      ctx.fillStyle = '#e83838';
      ctx.fill();
      // Blue window
      ctx.beginPath();
      ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = '#47b8ff';
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = '#1b3d63';
      ctx.stroke();
      ctx.restore();
    } else if (icon === 'mystery_gift') {
      // Dark purple mystery gift box with '?'
      ctx.beginPath();
      ctx.roundRect(-18, -12, 36, 30, 5);
      ctx.fillStyle = '#4a1d78';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#2a0c4a';
      ctx.stroke();
      // Lid
      ctx.beginPath();
      ctx.roundRect(-21, -18, 42, 9, 3);
      ctx.fillStyle = '#5e2894';
      ctx.fill();
      ctx.stroke();
      // Bow loops
      ctx.beginPath();
      ctx.ellipse(-6, -21, 7, 4, -0.35, 0, Math.PI * 2);
      ctx.ellipse(6, -21, 7, 4, 0.35, 0, Math.PI * 2);
      ctx.fillStyle = '#6c32a8';
      ctx.fill();
      ctx.stroke();
      // Bold '?' mark
      ctx.fillStyle = '#e7d4ff';
      ctx.font = 'bold 22px "Lilita One", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', 0, 4);
    } else if (icon === 'treasure_chest') {
      // Overflowing golden treasure chest
      ctx.save();
      // Open lid
      ctx.beginPath();
      ctx.roundRect(-21, -22, 42, 14, [8, 8, 2, 2]);
      ctx.fillStyle = '#9e5316';
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#4a2104';
      ctx.stroke();
      // Gold mound overflowing
      ctx.beginPath();
      ctx.ellipse(0, -6, 19, 10, 0, Math.PI, Math.PI * 2);
      ctx.fillStyle = '#ffe44d';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#8c4b00';
      ctx.stroke();
      // Chest base
      ctx.beginPath();
      ctx.roundRect(-21, -6, 42, 24, [2, 2, 6, 6]);
      ctx.fillStyle = '#b5631e';
      ctx.fill();
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = '#4a2104';
      ctx.stroke();
      // Gold trim bands & clasp
      ctx.fillStyle = '#ffd02e';
      ctx.fillRect(-15, -6, 5, 24);
      ctx.fillRect(10, -6, 5, 24);
      ctx.fillRect(-5, -8, 10, 10);
      ctx.strokeRect(-5, -8, 10, 10);
      ctx.restore();
    } else if (icon === 'shield') {
      // Glowing cyan-blue gold-trimmed shield
      ctx.beginPath();
      ctx.moveTo(0, -22);
      ctx.lineTo(19, -13);
      ctx.quadraticCurveTo(19, 8, 0, 22);
      ctx.quadraticCurveTo(-19, 8, -19, -13);
      ctx.closePath();
      const sg = ctx.createLinearGradient(0, -22, 0, 22);
      sg.addColorStop(0, '#96f2ff');
      sg.addColorStop(0.5, '#2fa8f5');
      sg.addColorStop(1, '#125db3');
      ctx.fillStyle = sg;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#ffe052';
      ctx.stroke();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = '#6e3c00';
      ctx.stroke();
      // Glossy inner facet
      ctx.beginPath();
      ctx.moveTo(0, -15);
      ctx.lineTo(12, -9);
      ctx.quadraticCurveTo(10, 3, 0, 13);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.32)';
      ctx.fill();
    } else if (icon === 'gems_small' || icon === 'gems_pile') {
      const drawGem = (x: number, y: number, s: number, tintTop: string, tintMid: string, tintBot: string) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(s, s);
        ctx.beginPath();
        ctx.moveTo(-11, -14);
        ctx.lineTo(11, -14);
        ctx.lineTo(19, -3);
        ctx.lineTo(0, 19);
        ctx.lineTo(-19, -3);
        ctx.closePath();
        const gg = ctx.createLinearGradient(0, -14, 0, 19);
        gg.addColorStop(0, tintTop);
        gg.addColorStop(0.45, tintMid);
        gg.addColorStop(1, tintBot);
        ctx.fillStyle = gg;
        ctx.fill();
        ctx.lineWidth = 2.6;
        ctx.strokeStyle = '#083254';
        ctx.lineJoin = 'round';
        ctx.stroke();

        // Facet lines
        ctx.beginPath();
        ctx.moveTo(-19, -3);
        ctx.lineTo(19, -3);
        ctx.moveTo(-11, -14);
        ctx.lineTo(-7, -3);
        ctx.lineTo(0, 19);
        ctx.lineTo(7, -3);
        ctx.lineTo(11, -14);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.lineWidth = 1.6;
        ctx.stroke();

        // Top highlight triangle
        ctx.beginPath();
        ctx.moveTo(-11, -14);
        ctx.lineTo(11, -14);
        ctx.lineTo(0, -3);
        ctx.closePath();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
        ctx.fill();
        ctx.restore();
      };

      if (icon === 'gems_small') {
        drawGem(-10, 7, 0.72, '#d8ffff', '#3de2ff', '#0d7cb8');
        drawGem(8, -2, 0.92, '#e2ffff', '#4df2ff', '#128fd1');
      } else {
        drawGem(-14, 9, 0.72, '#ffe0ff', '#ff70e5', '#9e1980');
        drawGem(14, 9, 0.72, '#d8ffff', '#3de2ff', '#0d7cb8');
        drawGem(0, -4, 0.98, '#e8ffff', '#52f5ff', '#1286cc');
      }
    }
    ctx.restore();
  }

  private drawSpinWheel(rot: number): void {
    const canvas = this.q('#spin-wheel-canvas') as HTMLCanvasElement;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5 + 4;
    const outerRimR = w * 0.455;
    const innerR = outerRimR - 26;
    const n = SPIN_REWARDS.length;
    const arc = (Math.PI * 2) / n;

    ctx.clearRect(0, 0, w, h);

    // 1. Rotating wheel slices (index 0 centered at top -PI/2 when rot === 0)
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);

    for (let i = 0; i < n; i++) {
      const seg = SPIN_REWARDS[i];
      const a0 = -Math.PI / 2 - arc / 2 + i * arc;
      const a1 = a0 + arc;
      const mid = a0 + arc / 2;

      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, innerR, a0, a1);
      ctx.closePath();

      const gx = Math.cos(mid) * innerR;
      const gy = Math.sin(mid) * innerR;
      const grad = ctx.createLinearGradient(0, 0, gx, gy);
      grad.addColorStop(0, seg.colorTop);
      grad.addColorStop(0.7, seg.colorTop);
      grad.addColorStop(1, seg.colorBottom);
      ctx.fillStyle = grad;
      ctx.fill();

      // Subtle glossy sunburst sheen on Jackpot wedge
      if (seg.isJackpot) {
        ctx.save();
        ctx.clip();
        const jg = ctx.createRadialGradient(gx * 0.45, gy * 0.45, 6, gx * 0.45, gy * 0.45, 110);
        jg.addColorStop(0, 'rgba(255, 255, 225, 0.65)');
        jg.addColorStop(1, 'rgba(255, 230, 80, 0)');
        ctx.fillStyle = jg;
        ctx.fillRect(-innerR, -innerR, innerR * 2, innerR * 2);
        ctx.restore();
      }

      // Crisp dark-gold wedge divider
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(24, 54, 92, 0.55)';
      ctx.stroke();

      // Draw wedge text (outer arc) + custom icon (mid-radius)
      // Bottom 3 wedges (indices 3, 4, 5) are oriented right-side up just like the reference image
      const isBottomWedge = i === 3 || i === 4 || i === 5;
      ctx.save();
      ctx.rotate(isBottomWedge ? mid - Math.PI / 2 : mid + Math.PI / 2);

      // Outlined bold label
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';

      const topY = isBottomWedge ? innerR * 0.67 : -innerR * 0.78;
      const botY = isBottomWedge ? innerR * 0.8 : -innerR * 0.65;
      ctx.font = seg.isJackpot ? 'bold 23px "Lilita One", sans-serif' : 'bold 24px "Lilita One", sans-serif';
      ctx.lineWidth = 5.5;
      ctx.strokeStyle = seg.isJackpot ? '#6e3400' : '#0f2b4d';
      ctx.strokeText(seg.labelTop, 0, topY);
      ctx.fillStyle = seg.isJackpot ? '#fff7b2' : '#ffffff';
      ctx.fillText(seg.labelTop, 0, topY);

      ctx.font = seg.isJackpot ? 'bold 18px "Lilita One", sans-serif' : 'bold 19px "Lilita One", sans-serif';
      ctx.lineWidth = 4.8;
      ctx.strokeText(seg.labelBottom, 0, botY);
      ctx.fillStyle = seg.isJackpot ? '#ffe266' : '#ffffff';
      ctx.fillText(seg.labelBottom, 0, botY);

      // Custom prize icon positioned cleanly between hub and label
      ctx.translate(0, isBottomWedge ? innerR * 0.42 : -innerR * 0.41);
      this.drawWheelIcon(ctx, seg.icon);
      ctx.restore();
    }

    // Inner bevel shadow around wheel edge
    ctx.beginPath();
    ctx.arc(0, 0, innerR, 0, Math.PI * 2);
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(12, 34, 64, 0.35)';
    ctx.stroke();

    ctx.restore();

    // 2. Stationary 3D Metallic Gold Rim with 16 Glowing Studded Marquee Lights
    ctx.save();
    ctx.translate(cx, cy);

    // Outer dark bronze edge (stroked ring so it does not cover the 8 slices)
    ctx.beginPath();
    ctx.arc(0, 0, outerRimR + 2, 0, Math.PI * 2);
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#6e3d05';
    ctx.stroke();

    // Main gold rim ring
    ctx.beginPath();
    ctx.arc(0, 0, outerRimR, 0, Math.PI * 2);
    ctx.arc(0, 0, innerR, 0, Math.PI * 2, true);
    const rimGrad = ctx.createLinearGradient(-outerRimR, -outerRimR, outerRimR, outerRimR);
    rimGrad.addColorStop(0, '#fff4ad');
    rimGrad.addColorStop(0.28, '#f4c542');
    rimGrad.addColorStop(0.55, '#d48d16');
    rimGrad.addColorStop(0.82, '#ffe885');
    rimGrad.addColorStop(1, '#b56e0a');
    ctx.fillStyle = rimGrad;
    ctx.fill();

    // Inner rim highlight ring
    ctx.beginPath();
    ctx.arc(0, 0, innerR + 1.5, 0, Math.PI * 2);
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#7a4506';
    ctx.stroke();

    // 16 glowing studded marquee lights evenly spaced around rim
    const bulbR = (outerRimR + innerR) * 0.5;
    const chasePhase = Math.floor(performance.now() / 220);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const bx = Math.cos(a) * bulbR;
      const by = Math.sin(a) * bulbR;
      const bright = !this.spinning || (i + chasePhase) % 2 === 0;
      ctx.beginPath();
      ctx.arc(bx, by, 7.2, 0, Math.PI * 2);
      ctx.fillStyle = '#8c4f08';
      ctx.fill();

      const bg = ctx.createRadialGradient(bx - 1.5, by - 1.5, 1, bx, by, 6);
      bg.addColorStop(0, '#ffffff');
      bg.addColorStop(0.55, bright ? '#fff6a8' : '#ffd257');
      bg.addColorStop(1, '#d98c14');
      ctx.beginPath();
      ctx.arc(bx, by, 5.6, 0, Math.PI * 2);
      ctx.fillStyle = bg;
      ctx.fill();
    }

    // 3. Center Blue & Gold Medallion with Nautical Anchor Emblem + top gold notch
    const hubR = 48;
    // Small upward gold triangle notch on top of center hub
    ctx.beginPath();
    ctx.moveTo(0, -hubR - 17);
    ctx.lineTo(13, -hubR + 4);
    ctx.lineTo(-13, -hubR + 4);
    ctx.closePath();
    ctx.fillStyle = '#f8d24c';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#6b3800';
    ctx.stroke();

    // Outer gold hub ring
    ctx.beginPath();
    ctx.arc(0, 0, hubR, 0, Math.PI * 2);
    const hubGold = ctx.createLinearGradient(-hubR, -hubR, hubR, hubR);
    hubGold.addColorStop(0, '#fff5a8');
    hubGold.addColorStop(0.5, '#f2bc2e');
    hubGold.addColorStop(1, '#b86d08');
    ctx.fillStyle = hubGold;
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#5c2d00';
    ctx.stroke();

    // Deep glossy blue inner circle
    ctx.beginPath();
    ctx.arc(0, 0, hubR - 9, 0, Math.PI * 2);
    const hubBlue = ctx.createRadialGradient(-10, -14, 4, 0, 0, hubR - 8);
    hubBlue.addColorStop(0, '#4daef0');
    hubBlue.addColorStop(0.55, '#1d69b0');
    hubBlue.addColorStop(1, '#0e3c73');
    ctx.fillStyle = hubBlue;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#754106';
    ctx.stroke();

    // Golden nautical anchor emblem in center
    ctx.save();
    ctx.strokeStyle = '#6b3600';
    ctx.fillStyle = '#ffd847';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // Top ring
    ctx.beginPath();
    ctx.arc(0, -19, 6.5, 0, Math.PI * 2);
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#ffd847';
    ctx.stroke();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#6b3600';
    ctx.stroke();
    // Vertical shank + crossbar
    ctx.fillStyle = '#ffd847';
    ctx.beginPath();
    ctx.roundRect(-3.8, -13, 7.6, 36, 3);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(-14, -7, 28, 6, 3);
    ctx.fill();
    ctx.stroke();
    // Curved anchor fluke arms
    ctx.beginPath();
    ctx.arc(0, 5, 19, 0.18 * Math.PI, 0.82 * Math.PI);
    ctx.lineWidth = 6.5;
    ctx.strokeStyle = '#6b3600';
    ctx.stroke();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#ffd847';
    ctx.stroke();
    // Arrowhead tips on left & right flukes
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(dir * 20, 12);
      ctx.lineTo(dir * 13, 14);
      ctx.lineTo(dir * 17, 21);
      ctx.closePath();
      ctx.fillStyle = '#ffd847';
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = '#6b3600';
      ctx.stroke();
    }
    ctx.restore();

    // 4. Top Gold Teardrop Pointer overlapping 12 o'clock rim
    ctx.save();
    ctx.translate(0, -outerRimR + 6);
    ctx.beginPath();
    ctx.moveTo(0, 32);
    ctx.bezierCurveTo(18, 8, 22, -16, 0, -20);
    ctx.bezierCurveTo(-22, -16, -18, 8, 0, 32);
    ctx.closePath();
    const ptrGrad = ctx.createLinearGradient(-16, -20, 16, 30);
    ptrGrad.addColorStop(0, '#fff7b0');
    ptrGrad.addColorStop(0.5, '#f5c032');
    ptrGrad.addColorStop(1, '#ba6f08');
    ctx.fillStyle = ptrGrad;
    ctx.fill();
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = '#6b3600';
    ctx.stroke();
    // Center rivet dot
    ctx.beginPath();
    ctx.arc(0, -4, 6.5, 0, Math.PI * 2);
    ctx.fillStyle = '#ffe875';
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#6b3600';
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  private runSpinWheel(isFreeSpin: boolean): void {
    if (this.spinning) return;
    this.save.ensureDailyReset();

    if (isFreeSpin && !this.save.canSpinToday()) {
      this.sound.play('clash', { volume: 0.35 });
      const adLeft = this.save.getAdSpinsRemaining();
      this.q('#spin-result').textContent =
        adLeft > 0
          ? `Free spin used today — ${adLeft} ad spin${adLeft === 1 ? '' : 's'} left!`
          : 'All daily spins used! Come back tomorrow.';
      this.syncSpinButtons();
      return;
    }

    if (!isFreeSpin && !this.save.canAdSpinToday()) {
      this.sound.play('clash', { volume: 0.35 });
      this.q('#spin-result').textContent = 'All 3 ad spins used today — come back tomorrow!';
      this.syncSpinButtons();
      return;
    }

    // Consume the spin immediately so closing the modal mid-spin cannot bypass daily limits
    if (isFreeSpin) {
      this.save.markSpinUsed();
    } else {
      this.save.markAdSpinUsed();
    }
    this.syncSpinButtons();
    this.refreshLobbyBadges();

    this.spinning = true;
    this.sound.play('click');
    this.q('#spin-result').textContent = isFreeSpin ? 'Spinning...' : 'Bonus Ad Spin!';

    const winIdx = Math.floor(Math.random() * SPIN_REWARDS.length);
    const n = SPIN_REWARDS.length;
    const arc = (Math.PI * 2) / n;
    // Slice i is centered at (-PI/2 + i*arc) when rot === 0, so to bring slice winIdx to top (-PI/2), rot === -winIdx * arc
    const targetMod = -winIdx * arc;
    const startAngle = this.wheelAngle;
    const baseTurns = Math.ceil((startAngle - targetMod) / (Math.PI * 2)) + 5;
    const endAngle = targetMod + Math.PI * 2 * baseTurns;
    const startTime = performance.now();
    const duration = 2800;

    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const ease = 1 - Math.pow(1 - t, 3.2);
      this.wheelAngle = startAngle + (endAngle - startAngle) * ease;
      this.drawSpinWheel(this.wheelAngle);
      if (t < 1) {
        requestAnimationFrame(tick);
      } else {
        this.spinning = false;
        const reward = SPIN_REWARDS[winIdx];
        let msg = '';
        if (reward.kind === 'gems' && reward.gems) {
          this.save.data.gems = (this.save.data.gems ?? 0) + reward.gems;
          msg = `WON +${reward.gems.toLocaleString()} GEMS!`;
        } else if (reward.kind === 'coins' && reward.coins) {
          this.save.data.coins += reward.coins;
          if (reward.gems && reward.gems > 0) {
            this.save.data.gems = (this.save.data.gems ?? 0) + reward.gems;
          }
          msg = reward.isJackpot
            ? `JACKPOT! +${reward.coins.toLocaleString()} COINS${reward.gems ? ` & +${reward.gems} GEMS` : ''}!`
            : `WON +${reward.coins.toLocaleString()} COINS!`;
        } else if (reward.kind === 'boost') {
          this.save.data.bonusBoostCharges = (this.save.data.bonusBoostCharges ?? 0) + 1;
          msg = 'WON 2X BOOST POWERUP (NEXT MATCH)!';
        } else if (reward.kind === 'shield') {
          this.save.data.bonusShieldCharges = (this.save.data.bonusShieldCharges ?? 0) + 1;
          msg = 'WON SHIELD POWERUP (NEXT MATCH)!';
        } else if (reward.kind === 'mystery_skin') {
          const locked = SHARK_SKINS.filter((s) => !this.save.data.unlockedSkins.includes(s.id));
          if (locked.length > 0) {
            const pick = locked[Math.floor(Math.random() * locked.length)];
            this.save.data.unlockedSkins.push(pick.id);
            this.save.data.equippedSkin = pick.id;
            this.scene.refreshPlayerCosmetics();
            msg = `UNLOCKED ${pick.name.toUpperCase()}!`;
          } else {
            this.save.data.coins += 1500;
            this.save.data.gems = (this.save.data.gems ?? 0) + 40;
            msg = 'ALL SKINS OWNED! +1,500 COINS & +40 GEMS!';
          }
        }
        this.save.save();
        this.sound.play('busted');
        this.q('#spin-result').textContent = msg;
        this.syncSpinButtons();
        this.refreshLobbyBadges();
      }
    };
    requestAnimationFrame(tick);
  }

  private renderLeaderboardModal(): void {
    const list = this.q('#leaderboard-list');
    const lastMatch = this.save.data.lastMatchLeaderboard ?? [];

    if (lastMatch.length === 0) {
      list.innerHTML = `
        <div class="mission-row" style="justify-content:center;text-align:center;padding:24px 16px">
          <div>
            <div class="font-display text-outline-sm" style="font-size:19px;color:#ffe45e">NO MATCH PLAYED YET</div>
            <div style="font-size:13px;color:#c8f3ff;margin-top:6px">Finish an ocean battle to see the Last Match Leaderboard here!</div>
          </div>
        </div>
      `;
      return;
    }

    list.innerHTML = lastMatch
      .map(
        (r, idx) => `
      <div class="mission-row" style="${r.isPlayer ? 'border-color:#ffe45e;background:rgba(28,118,196,0.92)' : ''}">
        <div style="display:flex;align-items:center;gap:10px">
          <span class="font-display text-outline-sm" style="font-size:20px;color:${idx === 0 ? '#ffe44d' : '#c8f2ff'};min-width:30px">#${idx + 1}</span>
          <div>
            <div class="font-display text-outline-sm" style="font-size:17px">${idx === 0 ? '👑 ' : ''}${r.isPlayer ? 'PLAYER 1 (YOU)' : r.name}</div>
            <div style="font-size:12px;color:#b8f0ff">Kills: ${r.kills}</div>
          </div>
        </div>
        <div class="font-display text-outline-sm" style="font-size:19px;color:#ffe45e">${r.length.toLocaleString()}m</div>
      </div>`,
      )
      .join('');
  }

  private renderMissions(): void {
    this.save.ensureDailyReset();
    const daily = this.save.getDailyProgress();
    const streak = this.save.getDailyRewardStreak();
    const canClaimToday = this.save.canClaimDailyRewardToday();
    const list = this.q('#missions-list');
    list.innerHTML = '';

    // 1. 7-Day Daily Rewards Calendar Section
    const rewardsHeader = document.createElement('div');
    rewardsHeader.className = 'daily-section-title text-outline-sm';
    rewardsHeader.innerHTML = `
      <span>🎁 7-DAY DAILY REWARDS</span>
      <span style="font-size:12px;color:${canClaimToday ? '#8dff75' : '#b8e8ff'}">${
        canClaimToday ? `DAY ${Math.min(7, streak + 1)} READY!` : 'COME BACK TOMORROW!'
      }</span>
    `;
    list.appendChild(rewardsHeader);

    const grid = document.createElement('div');
    grid.className = 'daily-rewards-grid';

    DAILY_REWARDS.forEach((reward, idx) => {
      const claimed = idx < streak;
      const isToday = canClaimToday && idx === streak;
      const card = document.createElement('div');
      card.className = `daily-reward-card ${reward.isGrandPrize ? 'is-grand' : ''} ${isToday ? 'is-today' : ''} ${claimed ? 'is-claimed' : ''}`;

      const bonusParts: string[] = [];
      if (reward.boostCharges) bonusParts.push(`⚡ ${reward.boostCharges}x Boost`);
      if (reward.shieldCharges) bonusParts.push(`🫧 ${reward.shieldCharges}x Shield`);
      const bonusHtml = bonusParts.length > 0 ? `<div class="daily-reward-bonus">${bonusParts.join(' • ')}</div>` : '';

      card.innerHTML = `
        <div class="daily-reward-day text-outline-sm">${reward.isGrandPrize ? '👑 DAY 7 MEGA' : `DAY ${reward.day}`}</div>
        <div class="daily-reward-loot">
          <div class="daily-reward-coins text-outline-sm">🪙 +${reward.coins.toLocaleString()}</div>
          <div class="daily-reward-gems text-outline-sm">💎 +${reward.gems}</div>
          ${bonusHtml}
        </div>
      `;

      if (claimed) {
        const status = document.createElement('div');
        status.className = 'daily-reward-status';
        status.textContent = '✓ CLAIMED';
        card.appendChild(status);
      } else if (isToday) {
        const claimBtn = document.createElement('button');
        claimBtn.type = 'button';
        claimBtn.className = 'glossy-btn btn-gold daily-reward-btn text-outline-sm';
        claimBtn.dataset.claimDailyDay = String(reward.day);
        claimBtn.textContent = 'CLAIM!';
        claimBtn.addEventListener('click', () => {
          if (!this.save.canClaimDailyRewardToday()) return;
          this.save.data.coins += reward.coins;
          this.save.data.gems = (this.save.data.gems ?? 0) + reward.gems;
          if (reward.boostCharges) {
            this.save.data.bonusBoostCharges = (this.save.data.bonusBoostCharges ?? 0) + reward.boostCharges;
          }
          if (reward.shieldCharges) {
            this.save.data.bonusShieldCharges = (this.save.data.bonusShieldCharges ?? 0) + reward.shieldCharges;
          }
          this.save.markDailyRewardClaimed();
          this.sound.play('powerup');
          this.sound.play('coin', { volume: 0.75 });
          this.refreshLobbyBadges();
          this.renderMissions();
          this.showLobbyToast(
            `DAY ${reward.day} CLAIMED: +${reward.coins.toLocaleString()} COINS & +${reward.gems} GEMS!`,
          );
        });
        card.appendChild(claimBtn);
      } else {
        const status = document.createElement('div');
        status.className = 'daily-reward-status is-locked';
        status.textContent = `DAY ${reward.day}`;
        card.appendChild(status);
      }

      grid.appendChild(card);
    });
    list.appendChild(grid);

    // 2. Daily Missions Section (Refreshes Every Day)
    const missionsHeader = document.createElement('div');
    missionsHeader.className = 'daily-section-title text-outline-sm';
    missionsHeader.innerHTML = `
      <span>⭐ DAILY MISSIONS</span>
      <span style="font-size:12px;color:#b8e8ff">REFRESHES DAILY</span>
    `;
    list.appendChild(missionsHeader);

    for (const m of MISSIONS) {
      const cur = Math.min(m.target, daily[m.metric]);
      const claimed = this.save.data.claimedMissions.includes(m.id);
      const ready = cur >= m.target && !claimed;
      const pct = Math.min(100, Math.round((cur / m.target) * 100));
      const gemReward = m.rewardGems ?? 0;
      const rewardLabel = gemReward > 0 ? `🪙${m.rewardCoins} 💎${gemReward}` : `🪙 ${m.rewardCoins}`;

      const row = document.createElement('div');
      row.className = 'mission-row';
      row.innerHTML = `
        <div>
          <div class="font-display text-outline-sm" style="font-size:17px">${m.title}</div>
          <div style="font-size:12px;color:#b8f0ff">${cur.toLocaleString()} / ${m.target.toLocaleString()}</div>
          <div class="mission-bar-bg"><div class="mission-bar-fill" style="width:${pct}%"></div></div>
        </div>
      `;
      const btn = document.createElement('button');
      btn.className = `glossy-btn text-outline-sm ${ready ? 'btn-gold' : 'btn-blue'}`;
      btn.style.fontSize = '13px';
      btn.style.minWidth = '118px';
      btn.textContent = claimed ? '✓ DONE' : ready ? `CLAIM!` : rewardLabel;
      if (!ready) btn.style.opacity = '0.72';
      btn.addEventListener('click', () => {
        if (!ready) return;
        this.sound.play('powerup');
        this.save.data.coins += m.rewardCoins;
        if (gemReward > 0) {
          this.save.data.gems = (this.save.data.gems ?? 0) + gemReward;
        }
        this.save.data.claimedMissions.push(m.id);
        this.save.save();
        this.refreshLobbyBadges();
        this.renderMissions();
        this.showLobbyToast(
          `MISSION COMPLETE: +${m.rewardCoins} COINS${gemReward > 0 ? ` & +${gemReward} GEMS` : ''}!`,
        );
      });
      row.appendChild(btn);
      list.appendChild(row);
    }
  }
}

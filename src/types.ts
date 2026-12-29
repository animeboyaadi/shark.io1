export type ScreenMode = 'title' | 'playing' | 'paused' | 'revive' | 'gameover';

export type GameModeId = 'classic' | 'duel' | 'tidal' | 'frenzy' | 'leviathan' | 'nightmare';

export interface GameModeDef {
  id: GameModeId;
  title: string;
  subtitle: string;
  onlineCount: string;
  artPath: string;
  badgeIcon?: 'trophy' | 'stopwatch' | 'skull';
}

export type EmoteId = 'chomp' | 'oops' | 'gg' | 'run' | 'yum' | 'hehe' | 'king';

export interface EmoteDef {
  id: EmoteId;
  label: string;
  bgTop: string;
  bgBottom: string;
  borderColor: string;
  accentColor: string;
  keyHint: string;
}

export type SharkShape =
  | 'classic'
  | 'hammerhead'
  | 'mako'
  | 'megalodon'
  | 'sawshark'
  | 'orca'
  | 'goblin'
  | 'whale'
  | 'pirate'
  | 'ice'
  | 'neon'
  | 'viper'
  | 'steampunk'
  | 'kraken';

export type SharkPattern =
  | 'none'
  | 'tiger'
  | 'cyber'
  | 'lava'
  | 'spots'
  | 'frost'
  | 'galaxy'
  | 'royal';

export type SharkBadgeStyle =
  | 'neon'
  | 'cyber'
  | 'frost'
  | 'goblin'
  | 'mythic'
  | 'pirate'
  | 'classic'
  | 'lava'
  | 'galaxy'
  | 'royal'
  | 'toxic'
  | 'ocean';

export interface SharkSkinDef {
  id: string;
  name: string;
  speciesLabel?: string;
  badgeStyle?: SharkBadgeStyle;
  promoTrial?: 'promo' | 'ad_trial';
  bodyColor: string;
  bodyShade: string;
  bellyColor: string;
  finColor: string;
  accentColor: string;
  eyeColor: string;
  shape: SharkShape;
  pattern: SharkPattern;
  price: number;
  gemPrice?: number;
  unlockKills?: number;
  unlockLength?: number;
}

export interface ShopUpgradeDef {
  id: 'speed' | 'boost' | 'magnet' | 'coinBonus';
  name: string;
  badge: string;
  description: string;
  basePrice: number;
  priceStep: number;
  maxLevel: number;
  bonusPerLevel: string;
}

export type SharkStatUpgradeId =
  | 'swimSpeed'
  | 'boostDuration'
  | 'biteSize'
  | 'foodMagnet'
  | 'goldGreed'
  | 'dashPower';

export interface SharkStatUpgrades {
  swimSpeed: number;
  boostDuration: number;
  biteSize: number;
  foodMagnet: number;
  goldGreed: number;
  dashPower: number;
}

export type BotArchetype = 'hunter' | 'scavenger' | 'survivor';

export type PowerUpType = 'turbo' | 'magnet' | 'shield' | 'gold_rush' | 'giant';

export type SpecialFishKind = 'golden_tuna' | 'rainbow_swordfish' | 'electric_manta';

export interface WakePoint {
  x: number;
  y: number;
  angle: number;
}

export interface SharkEntity {
  id: string;
  name: string;
  isPlayer: boolean;
  skinId: string;
  archetype: BotArchetype;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  targetAngle: number;
  angularVel: number;
  speed: number;
  boosting: boolean;
  boostEnergy: number;
  boostCooldown: number;
  botBoostDuration?: number;
  mass: number;
  lengthMeters: number;
  radius: number;
  tier: number;
  rank: number;
  kills: number;
  alive: boolean;
  respawnTimer: number;
  stunTimer: number;
  jellySlowTimer: number;
  jellyImmunityTimer: number;
  biteTimer: number;
  biteDuration: number;
  jawOpen: number;
  swimPhase: number;
  squash: number;
  comboCount: number;
  comboTimer: number;
  magnetTimer: number;
  frenzyTimer: number;
  ghostTimer: number;
  turboTimer: number;
  bubbleShieldActive: boolean;
  goldRushTimer: number;
  giantTimer: number;
  spawnShieldTimer: number;
  isLeader: boolean;
  wakePoints: WakePoint[];
  // Emote fields
  activeEmoteId: EmoteId | null;
  emoteTimer: number;
  emoteDuration: number;
  emoteCooldown: number;
  // AI fields
  aiDecisionTimer: number;
  aiReactionDelay: number;
  aiTargetX: number;
  aiTargetY: number;
  aiWantBoost: boolean;
  aiBoostBurstTimer: number;
  aiChaseTargetId: string | null;
  aiChaseTimer: number;
  aiChaseCooldown: number;
  aiPlayerChaseElapsed: number;
  aiPlayerChaseCooldown: number;
  aiAggression: number;
  aiBoostHabit: number;
  aiWanderPhase: number;
  aiPatrolTimer: number;
  aiRoamState: 'patrol' | 'forage';
  // Water storm trap fields
  trappedStormId: number | null;
  trappedTimer: number;
  stormImmunityTimer: number;
  trapOrbitAngle: number;
  // Mode-specific co-op / boss fields
  isAlly?: boolean;
  isBoss?: boolean;
  hp?: number;
  maxHp?: number;
  hitCooldown?: number;
}

export type LootKind = 'pellet' | 'pearl' | 'sushi' | 'starfish' | 'coin';

export interface LootEntity {
  id: number;
  kind: LootKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  value: number;
  coinValue: number;
  radius: number;
  color: string;
  spin: number;
  age: number;
  maxAge: number;
  magnetById: string | null;
}

export interface FishEntity {
  id: number;
  species: number; // 0-3 classic reef fish, 4-11 reference small fish designs
  tiny: boolean;
  x: number;
  y: number;
  angle: number;
  speed: number;
  turnTimer: number;
  radius: number;
  value: number;
  swimPhase: number;
}

export interface JellyfishEntity {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  pulsePhase: number;
  driftTimer: number;
}

export interface DiverEntity {
  id: number;
  x: number;
  y: number;
  angle: number;
  speed: number;
  turnTimer: number;
  radius: number;
  swimPhase: number;
  bubbleTimer: number;
}

export interface GoldFishEntity {
  id: number;
  x: number;
  y: number;
  angle: number;
  speed: number;
  turnTimer: number;
  radius: number;
  value: number;
  coinValue: number;
  swimPhase: number;
  life: number;
  maxLife: number;
}

export interface WaterStormEntity {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  life: number;
  maxLife: number;
  spinAngle: number;
}

export interface SpecialFishEntity {
  id: number;
  kind: SpecialFishKind;
  name: string;
  x: number;
  y: number;
  angle: number;
  speed: number;
  radius: number;
  timeLeft: number;
  maxTime: number;
  turnTimer: number;
  swimPhase: number;
}

export interface PowerUpEntity {
  id: number;
  type: PowerUpType;
  x: number;
  y: number;
  radius: number;
  bobPhase: number;
}

export interface TreasureChestEntity {
  id: number;
  x: number;
  y: number;
  radius: number;
  gemReward: number;
  scoreBonus: number;
  bobPhase: number;
  shimmerPhase: number;
  bubbleTimer: number;
}

export interface SimEvent {
  type:
    | 'eat'
    | 'gold_fish_eaten'
    | 'chest_opened'
    | 'chomp'
    | 'busted'
    | 'clash'
    | 'powerup'
    | 'special_spawn'
    | 'special_eaten'
    | 'jelly_sting'
    | 'diver_eaten'
    | 'crown_change'
    | 'evolution'
    | 'storm_trap'
    | 'storm_release'
    | 'emote'
    | 'ally_eaten'
    | 'player_death'
    | 'player_victory';
  x: number;
  y: number;
  text?: string;
  subText?: string;
  color?: string;
  isPlayerInvolved?: boolean;
  killerName?: string;
  victimName?: string;
  scoreGain?: number;
  coinGain?: number;
  gemGain?: number;
  sharkId?: string;
  emoteId?: EmoteId;
  eatKind?: 'fish' | 'crunch_loot' | 'loot';
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  score: number;
  kills: number;
  isPlayer: boolean;
  rank: number;
}

export interface LastMatchEntry {
  name: string;
  length: number;
  kills: number;
  isPlayer: boolean;
}

export interface MissionDef {
  id: string;
  title: string;
  metric: 'kills' | 'bestLength' | 'gamesPlayed' | 'specialFishEaten';
  target: number;
  rewardCoins: number;
  rewardGems?: number;
}

export interface DailyRewardDef {
  day: number;
  title: string;
  coins: number;
  gems: number;
  boostCharges?: number;
  shieldCharges?: number;
  isGrandPrize?: boolean;
}

export type SpinRewardKind = 'coins' | 'gems' | 'boost' | 'shield' | 'mystery_skin';

export interface SpinRewardDef {
  id: string;
  kind: SpinRewardKind;
  labelTop: string;
  labelBottom: string;
  coins?: number;
  gems?: number;
  colorTop: string;
  colorBottom: string;
  icon:
    | 'coins_small'
    | 'money_bag'
    | 'boost_rocket'
    | 'mystery_gift'
    | 'treasure_chest'
    | 'shield'
    | 'coins_medium'
    | 'gems_small'
    | 'gems_pile';
  isJackpot?: boolean;
}

export interface DailyMissionProgress {
  kills: number;
  bestLength: number;
  gamesPlayed: number;
  specialFishEaten: number;
}

export interface PlayerSaveData {
  schemaVersion: number;
  coins: number;
  gems?: number;
  equippedSkin: string;
  selectedMode?: GameModeId;
  unlockedModes?: GameModeId[];
  unlockedSkins: string[];
  trialSkins?: Record<string, number>;
  upgrades?: {
    speed: number;
    boost: number;
    magnet: number;
    coinBonus: number;
  };
  sharkUpgrades?: SharkStatUpgrades;
  bestLength: number;
  totalKills: number;
  gamesPlayed: number;
  completedRounds?: number;
  specialFishEaten: number;
  claimedMissions: string[];
  lastMissionDate?: string;
  dailyProgress?: DailyMissionProgress;
  dailyRewardStreak?: number;
  lastDailyRewardDate?: string;
  lastMatchLeaderboard?: LastMatchEntry[];
  lastSpinDate: string;
  adSpinsDate?: string;
  adSpinsUsedToday?: number;
  xp: number;
  bonusBoostCharges?: number;
  bonusShieldCharges?: number;
  adsRemoved?: boolean;
}

export interface HudSnapshot {
  screen: ScreenMode;
  mode: GameModeId;
  modeTitle: string;
  timeLeft: number | null;
  stormRingRadius: number | null;
  boss: { name: string; hp: number; maxHp: number; x: number; y: number } | null;
  squadAlive?: number;
  squadTotal?: number;
  squadPower?: number;
  playerReadyToHunt?: boolean;
  leaderboard: LeaderboardEntry[];
  playerLength: number;
  playerKills: number;
  playerRank: number;
  totalSharks: number;
  maxSharks: number;
  runCoins: number;
  totalCoins: number;
  magnetTimer: number;
  frenzyTimer: number;
  ghostTimer: number;
  turboTimer: number;
  bubbleShieldActive: boolean;
  goldRushTimer: number;
  giantTimer: number;
  trappedTimer: number;
  jellySlowTimer: number;
  specialFish: { name: string; timeLeft: number; x: number; y: number } | null;
  specialFishes: Array<{ name: string; timeLeft: number; x: number; y: number }>;
  minimap: {
    arenaRadius: number;
    stormRingRadius: number | null;
    player: { x: number; y: number; angle: number; alive: boolean };
    leader: { x: number; y: number; isPlayer: boolean } | null;
    boss: { x: number; y: number } | null;
    topThree: Array<{ rank: 1 | 2 | 3; x: number; y: number; isPlayer: boolean }>;
    powerUps: Array<{ x: number; y: number; type: PowerUpType }>;
    special: { x: number; y: number } | null;
    specials: Array<{ x: number; y: number }>;
    treasureChests: Array<{ x: number; y: number }>;
    goldFish: Array<{ x: number; y: number }>;
    divers: Array<{ x: number; y: number }>;
    jellyfish: Array<{ x: number; y: number }>;
    storms: Array<{ x: number; y: number }>;
    bots: Array<{ x: number; y: number; big: boolean; ally?: boolean }>;
  };
  reviveAvailable: boolean;
  deathReason: string;
  boostReady: boolean;
  boostEnergy: number;
  boostCooldown: number;
  boostActive: boolean;
  playerEmoteCooldown: number;
}

export interface SavedSharkState {
  id: string;
  name: string;
  isPlayer: boolean;
  skinId: string;
  archetype: BotArchetype;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  speed: number;
  boostEnergy: number;
  boostCooldown: number;
  botBoostDuration?: number;
  mass: number;
  kills: number;
  alive: boolean;
  respawnTimer: number;
  magnetTimer: number;
  frenzyTimer: number;
  ghostTimer: number;
  turboTimer: number;
  bubbleShieldActive: boolean;
  goldRushTimer: number;
  giantTimer: number;
  spawnShieldTimer: number;
  isAlly?: boolean;
  isBoss?: boolean;
  hp?: number;
  maxHp?: number;
}

export interface ActiveMatchSnapshot {
  version: number;
  savedAt: number;
  mode: GameModeId;
  arenaRadius: number;
  maxSharks: number;
  stormRingRadius: number | null;
  modeTimeLeft: number | null;
  elapsed: number;
  runCoins: number;
  runGems: number;
  runChestGems?: number;
  maxPlayerLength: number;
  reviveUsed: boolean;
  matchAllowsMegaMagnet: boolean;
  megaMagnetSpawnedThisMatch: boolean;
  playerSkinId: string;
  sharks: SavedSharkState[];
  powerUps: Array<{ type: PowerUpType; x: number; y: number }>;
  treasureChests?: Array<{ x: number; y: number; gemReward: number; scoreBonus: number }>;
  specialFishes: Array<{
    kind: SpecialFishKind;
    name: string;
    x: number;
    y: number;
    angle: number;
    speed: number;
    timeLeft: number;
    maxTime: number;
  }>;
  goldFish: Array<{ x: number; y: number; angle: number; life: number; maxLife: number }>;
}

export interface GameHandle {
  state: {
    screen: ScreenMode;
    mode: GameModeId;
    score: number;
    lives: number;
    kills: number;
    coins: number;
    gems: number;
    freeSpinAvailable: boolean;
    adSpinsRemaining: number;
    hasActiveMatch?: boolean;
    adsRemoved?: boolean;
    adOverlayActive?: boolean;
    completedRounds?: number;
    player: { x: number; y: number; length: number; tier: number; alive: boolean } | null;
    botCount: number;
    totalSharks: number;
    arenaRadius: number;
    stormRingRadius: number | null;
    timeLeft: number | null;
    bossHp: number | null;
    reviveAvailable: boolean;
    playerWon: boolean;
    specialFishActive: boolean;
    specialFishCount: number;
    treasureChestCount: number;
    treasureChests: Array<{ x: number; y: number; gemReward: number; scoreBonus: number }>;
    goldFishCount: number;
    jellyfishCount: number;
    diverCount: number;
    waterStormCount: number;
    playerTrappedTimer: number;
    boostCooldown: number;
    leaderId: string | null;
    playerSpeed?: number;
    botAvgSpeed?: number;
    topThree?: Array<{ id: string; rank: number; x: number; y: number; length: number; isPlayer: boolean }>;
  };
  sim(seconds: number): void;
  pause(): void;
  resume(): void;
  startGame(mode?: GameModeId): void;
  resumeSavedMatch?(): boolean;
  setMode?(mode: GameModeId): void;
  openModes?(): void;
  openUpgrades?(): void;
  openShop?(): void;
  openSpin?(): void;
  openMarketplace?(): void;
  triggerEmote?(id: EmoteId): void;
}

declare global {
  interface Window {
    game?: GameHandle;
  }
}

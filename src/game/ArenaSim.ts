import { BOT_NAMES, getModeById, SHARK_SKINS } from '../data/catalog';
import type {
  ActiveMatchSnapshot,
  BotArchetype,
  DiverEntity,
  EmoteId,
  FishEntity,
  GameModeId,
  GoldFishEntity,
  HudSnapshot,
  JellyfishEntity,
  LastMatchEntry,
  LeaderboardEntry,
  LootEntity,
  LootKind,
  PowerUpEntity,
  PowerUpType,
  SavedSharkState,
  ScreenMode,
  SharkEntity,
  SharkStatUpgrades,
  SimEvent,
  SpecialFishEntity,
  SpecialFishKind,
  TreasureChestEntity,
  WaterStormEntity,
} from '../types';

export const ARENA_RADIUS = 7200; // Action-packed open-ocean arena for frequent 30-shark encounters
export const ROUND_SHARK_COUNT = 30;
export const MATCH_COIN_REWARD = 300;
export const MATCH_GEM_REWARD = 15;
export const BOOST_DURATION = 10.0;
export const BOOST_REFILL_DURATION = 5.0;
const PLAYER_BASE_SPEED_MULT = 1.18; // +18% player-only base speed advantage (bots stay at 1.0x)
const BOT_BOOST_INITIAL_DURATION = 4.5;
const BOT_BOOST_COOLDOWN = 8.5;
const PLAYER_CHASE_MAX_DURATION = 8.0;
const BOT_CHASE_MAX_DURATION = 8.0;
const BOT_COUNT = ROUND_SHARK_COUNT - 1;
const EARLY_WAVE_SECONDS = 30.0;
const TARGET_FISH = 650;
const MAX_FISH = 850;
const TARGET_JELLYFISH = 24;
const TARGET_DIVERS = 16;
const MAX_GOLD_FISH = 12;
const MAX_WATER_STORMS = 10;
const STORM_TRAP_DURATION = 5.0;
const MAX_POWERUP_ORBS = 12;
const POWERUP_SPAWN_INTERVAL = 15.0;
const MAX_TREASURE_CHESTS = 4;
const CHEST_RESPAWN_INTERVAL = 22.0;
const WAKE_COUNT = 8;
const WAKE_SPACING = 28;
const SIZE_EAT_RATIO = 1.03;
const EMOTE_DURATION = 2.5;
const PLAYER_EMOTE_COOLDOWN = 1.5;
const MAP_SECTOR_COUNT = 8;
const MAX_BOTS_PER_SHARK_TARGET = 2;
const MAX_BOTS_PER_SPECIAL_TARGET = 2;
const MAX_BOTS_PER_POWERUP_TARGET = 2;
const MAX_BOTS_PER_FOOD_CLUSTER = 2;
const FOOD_CLUSTER_CONTEST_RADIUS = 440;

const TINY_FISH_SPECIES = new Set([4, 5, 10, 11]);
const NON_MAGNET_POWERUP_TYPES: PowerUpType[] = ['turbo', 'shield', 'gold_rush', 'giant'];

function shuffleStrings(list: string[]): string[] {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function distSq(x1: number, y1: number, x2: number, y2: number): number {
  const dx = x1 - x2;
  const dy = y1 - y2;
  return dx * dx + dy * dy;
}

function massToRadius(mass: number, isBoss = false): number {
  if (isBoss) return 134;
  return clamp(22 + Math.pow(Math.max(0, mass - 75), 0.49) * 1.82, 22, 118);
}

function massToLengthMeters(mass: number): number {
  return Math.max(100, Math.round(mass * 2.1));
}

function massToTier(mass: number): number {
  if (mass < 240) return 1;
  if (mass < 520) return 2;
  if (mass < 950) return 3;
  if (mass < 1600) return 4;
  return 5;
}

const PELLET_COLORS = ['#ffe659', '#5ef2ff', '#ff70c8', '#73ff6b', '#ff9b42', '#b88cff'];

export class ArenaSim {
  public screen: ScreenMode = 'title';
  public mode: GameModeId = 'classic';
  public arenaRadius = ARENA_RADIUS;
  public maxSharks = ROUND_SHARK_COUNT;
  public stormRingRadius: number | null = null;
  public modeTimeLeft: number | null = null;
  public bossShark: SharkEntity | null = null;

  public sharks: SharkEntity[] = [];
  public loot: LootEntity[] = [];
  public fish: FishEntity[] = [];
  public jellyfish: JellyfishEntity[] = [];
  public divers: DiverEntity[] = [];
  public goldFish: GoldFishEntity[] = [];
  public waterStorms: WaterStormEntity[] = [];
  public powerUps: PowerUpEntity[] = [];
  public treasureChests: TreasureChestEntity[] = [];
  public specialFishes: SpecialFishEntity[] = [];
  public events: SimEvent[] = [];

  public player: SharkEntity | null = null;
  public runCoins = 0;
  public runGems = 0;
  public runChestGems = 0;
  public maxPlayerLength = 0;
  public reviveUsed = false;
  public playerWon = false;
  public deathReason = '';
  public elapsed = 0;

  private nextId = 1;
  private specialSpawnTimer = 18;
  private goldFishSpawnTimer = 5.5;
  private stormSpawnTimer = 7.5;
  private powerUpSpawnTimer = POWERUP_SPAWN_INTERVAL;
  private chestRespawnTimer = CHEST_RESPAWN_INTERVAL;
  private targetChestCount = MAX_TREASURE_CHESTS;
  private matchAllowsMegaMagnet = false;
  private megaMagnetSpawnedThisMatch = false;
  private matchBonusAwarded = false;
  private lateWaveSpawned = true;
  private lateWaveCount = 0;
  private lateWaveNextIndex = 0;
  private targetFishCount = TARGET_FISH;
  private targetJellyfishCount = TARGET_JELLYFISH;
  private targetDiversCount = TARGET_DIVERS;
  private maxGoldFishCount = MAX_GOLD_FISH;
  public leaderId: string | null = null;
  private prevPlayerRank = 99;
  private playerSkinId = 'crimson_apex';
  private botSpecialTargets = new Map<string, number>();
  private botPowerUpTargets = new Map<string, number>();
  private botFoodSpots = new Map<string, { x: number; y: number }>();
  public playerSpeedUpgradeLevel = 0;
  public playerBoostUpgradeLevel = 0;
  public playerMagnetUpgradeLevel = 0;
  public playerCoinBonusUpgradeLevel = 0;
  public playerSharkUpgrades: SharkStatUpgrades = {
    swimSpeed: 1,
    boostDuration: 1,
    biteSize: 1,
    foodMagnet: 1,
    goldGreed: 1,
    dashPower: 1,
  };

  constructor() {
    this.initLobbyWorld();
  }

  public setPlayerCosmetics(skinId: string): void {
    this.playerSkinId = skinId;
    if (this.player) {
      this.player.skinId = skinId;
    }
  }

  /** Syncs all player-only upgrades (Shark Upgrades + Shop Upgrades). Never affects AI bots. */
  public syncPlayerUpgrades(
    shopUpgrades?: { speed?: number; boost?: number; magnet?: number; coinBonus?: number },
    sharkUpgrades?: SharkStatUpgrades,
  ): void {
    const clampShop = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(5, Math.floor(v))) : 0);
    const clampStat = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(1, Math.min(10, Math.floor(v))) : 1);
    if (shopUpgrades) {
      this.playerSpeedUpgradeLevel = clampShop(shopUpgrades.speed);
      this.playerBoostUpgradeLevel = clampShop(shopUpgrades.boost);
      this.playerMagnetUpgradeLevel = clampShop(shopUpgrades.magnet);
      this.playerCoinBonusUpgradeLevel = clampShop(shopUpgrades.coinBonus);
    }
    if (sharkUpgrades) {
      this.playerSharkUpgrades = {
        swimSpeed: clampStat(sharkUpgrades.swimSpeed),
        boostDuration: clampStat(sharkUpgrades.boostDuration),
        biteSize: clampStat(sharkUpgrades.biteSize),
        foodMagnet: clampStat(sharkUpgrades.foodMagnet),
        goldGreed: clampStat(sharkUpgrades.goldGreed),
        dashPower: clampStat(sharkUpgrades.dashPower),
      };
    }
  }

  private getPlayerCoinMultiplier(): number {
    const greedMult = 1 + this.playerSharkUpgrades.goldGreed * 0.05;
    const shopCoinMult = 1 + this.playerCoinBonusUpgradeLevel * 0.1;
    const rushMult = this.player && this.player.goldRushTimer > 0 ? 2 : 1;
    return greedMult * shopCoinMult * rushMult;
  }

  private addPlayerCoins(baseCoins: number): number {
    if (baseCoins <= 0) return 0;
    const gained = Math.max(1, Math.round(baseCoins * this.getPlayerCoinMultiplier()));
    this.runCoins += gained;
    return gained;
  }

  /** Exports a compact snapshot of the active mid-match state so stopping/restarting can resume seamlessly. */
  public exportActiveMatch(): ActiveMatchSnapshot | null {
    if ((this.screen !== 'playing' && this.screen !== 'paused') || !this.player || !this.player.alive) {
      return null;
    }
    const r1 = (n: number) => Math.round(n * 10) / 10;
    const r2 = (n: number) => Math.round(n * 100) / 100;

    const sharks: SavedSharkState[] = this.sharks.map((s) => ({
      id: s.id,
      name: s.name,
      isPlayer: s.isPlayer,
      skinId: s.skinId,
      archetype: s.archetype,
      x: r1(s.x),
      y: r1(s.y),
      vx: r1(s.vx),
      vy: r1(s.vy),
      angle: r2(s.angle),
      speed: r1(s.speed),
      boostEnergy: r1(s.boostEnergy),
      boostCooldown: r2(s.boostCooldown),
      botBoostDuration: s.botBoostDuration !== undefined ? r2(s.botBoostDuration) : undefined,
      mass: r1(s.mass),
      kills: s.kills,
      alive: s.alive,
      respawnTimer: r2(s.respawnTimer),
      magnetTimer: r2(s.magnetTimer),
      frenzyTimer: r2(s.frenzyTimer),
      ghostTimer: r2(s.ghostTimer),
      turboTimer: r2(s.turboTimer),
      bubbleShieldActive: s.bubbleShieldActive,
      goldRushTimer: r2(s.goldRushTimer),
      giantTimer: r2(s.giantTimer),
      spawnShieldTimer: r2(s.spawnShieldTimer),
      isAlly: s.isAlly,
      isBoss: s.isBoss,
      hp: s.hp !== undefined ? r1(s.hp) : undefined,
      maxHp: s.maxHp !== undefined ? r1(s.maxHp) : undefined,
    }));

    return {
      version: 1,
      savedAt: Date.now(),
      mode: this.mode,
      arenaRadius: this.arenaRadius,
      maxSharks: this.maxSharks,
      stormRingRadius: this.stormRingRadius !== null ? r1(this.stormRingRadius) : null,
      modeTimeLeft: this.modeTimeLeft !== null ? r2(this.modeTimeLeft) : null,
      elapsed: r2(this.elapsed),
      runCoins: this.runCoins,
      runGems: this.runGems,
      runChestGems: this.runChestGems,
      maxPlayerLength: this.maxPlayerLength,
      reviveUsed: this.reviveUsed,
      matchAllowsMegaMagnet: this.matchAllowsMegaMagnet,
      megaMagnetSpawnedThisMatch: this.megaMagnetSpawnedThisMatch,
      playerSkinId: this.playerSkinId,
      sharks,
      powerUps: this.powerUps.slice(0, MAX_POWERUP_ORBS).map((p) => ({
        type: p.type,
        x: r1(p.x),
        y: r1(p.y),
      })),
      treasureChests: this.treasureChests.slice(0, MAX_TREASURE_CHESTS).map((c) => ({
        x: r1(c.x),
        y: r1(c.y),
        gemReward: c.gemReward,
        scoreBonus: c.scoreBonus,
      })),
      specialFishes: this.specialFishes.slice(0, 3).map((sf) => ({
        kind: sf.kind,
        name: sf.name,
        x: r1(sf.x),
        y: r1(sf.y),
        angle: r2(sf.angle),
        speed: r1(sf.speed),
        timeLeft: r2(sf.timeLeft),
        maxTime: r2(sf.maxTime),
      })),
      goldFish: this.goldFish.slice(0, 24).map((gf) => ({
        x: r1(gf.x),
        y: r1(gf.y),
        angle: r2(gf.angle),
        life: r2(gf.life),
        maxLife: r2(gf.maxLife),
      })),
    };
  }

  /** Restores an interrupted match snapshot cleanly without resetting progression or match progress to 0. */
  public restoreActiveMatch(
    snap: ActiveMatchSnapshot,
    skinId: string,
    shopUpgrades?: { speed?: number; boost?: number; magnet?: number; coinBonus?: number },
    sharkUpgrades?: SharkStatUpgrades,
  ): boolean {
    if (!snap || snap.version !== 1 || !Array.isArray(snap.sharks) || snap.sharks.length === 0) {
      return false;
    }

    this.mode = snap.mode;
    this.playerSkinId = skinId || snap.playerSkinId || 'crimson_apex';
    this.syncPlayerUpgrades(shopUpgrades, sharkUpgrades);

    // Apply mode-specific ecosystem targets
    if (this.mode === 'duel') {
      this.arenaRadius = 3200;
      this.maxSharks = 2;
      this.targetFishCount = 220;
      this.targetJellyfishCount = 8;
      this.targetDiversCount = 6;
      this.maxGoldFishCount = 8;
      this.targetChestCount = 2;
    } else if (this.mode === 'tidal') {
      this.arenaRadius = 6200;
      this.maxSharks = 24;
      this.targetFishCount = 520;
      this.targetJellyfishCount = 18;
      this.targetDiversCount = 14;
      this.maxGoldFishCount = 12;
      this.targetChestCount = 4;
    } else if (this.mode === 'frenzy') {
      this.arenaRadius = 3600;
      this.maxSharks = 16;
      this.targetFishCount = 380;
      this.targetJellyfishCount = 5;
      this.targetDiversCount = 10;
      this.maxGoldFishCount = 24;
      this.targetChestCount = 3;
    } else if (this.mode === 'leviathan') {
      this.arenaRadius = 4800;
      this.maxSharks = 9;
      this.targetFishCount = 380;
      this.targetJellyfishCount = 10;
      this.targetDiversCount = 12;
      this.maxGoldFishCount = 16;
      this.targetChestCount = 3;
    } else if (this.mode === 'nightmare') {
      this.arenaRadius = ARENA_RADIUS;
      this.maxSharks = ROUND_SHARK_COUNT;
      this.targetFishCount = 720;
      this.targetJellyfishCount = 26;
      this.targetDiversCount = 20;
      this.maxGoldFishCount = 16;
      this.targetChestCount = 4;
    } else {
      this.arenaRadius = ARENA_RADIUS;
      this.maxSharks = ROUND_SHARK_COUNT;
      this.targetFishCount = TARGET_FISH;
      this.targetJellyfishCount = TARGET_JELLYFISH;
      this.targetDiversCount = TARGET_DIVERS;
      this.maxGoldFishCount = MAX_GOLD_FISH;
      this.targetChestCount = 4;
    }

    if (Number.isFinite(snap.arenaRadius) && snap.arenaRadius >= 1200) {
      this.arenaRadius = snap.arenaRadius;
    }
    if (Number.isFinite(snap.maxSharks) && snap.maxSharks >= 2) {
      this.maxSharks = snap.maxSharks;
    }
    this.stormRingRadius =
      snap.stormRingRadius !== null && Number.isFinite(snap.stormRingRadius)
        ? clamp(snap.stormRingRadius, 800, this.arenaRadius)
        : null;
    this.modeTimeLeft =
      snap.modeTimeLeft !== null && Number.isFinite(snap.modeTimeLeft) ? Math.max(0.5, snap.modeTimeLeft) : null;
    this.elapsed = Number.isFinite(snap.elapsed) ? Math.max(0, snap.elapsed) : 0;
    this.runCoins = Number.isFinite(snap.runCoins) ? Math.max(0, Math.floor(snap.runCoins)) : 0;
    this.runGems = Number.isFinite(snap.runGems) ? Math.max(0, Math.floor(snap.runGems)) : 0;
    this.runChestGems = Number.isFinite(snap.runChestGems) ? Math.max(0, Math.floor(snap.runChestGems as number)) : 0;
    this.maxPlayerLength = Number.isFinite(snap.maxPlayerLength) ? Math.max(250, Math.floor(snap.maxPlayerLength)) : 250;
    this.reviveUsed = Boolean(snap.reviveUsed);
    this.playerWon = false;
    this.matchBonusAwarded = false;
    this.deathReason = '';
    this.matchAllowsMegaMagnet = Boolean(snap.matchAllowsMegaMagnet);
    this.megaMagnetSpawnedThisMatch = Boolean(snap.megaMagnetSpawnedThisMatch);
    this.lateWaveSpawned = true;
    this.lateWaveCount = 0;
    this.lateWaveNextIndex = 0;
    this.specialSpawnTimer = 14;
    this.goldFishSpawnTimer = 4.5;
    this.stormSpawnTimer = 8.0;
    this.powerUpSpawnTimer = POWERUP_SPAWN_INTERVAL;
    this.chestRespawnTimer = CHEST_RESPAWN_INTERVAL;
    this.leaderId = null;
    this.prevPlayerRank = 99;

    this.sharks = [];
    this.loot = [];
    this.fish = [];
    this.jellyfish = [];
    this.divers = [];
    this.goldFish = [];
    this.waterStorms = [];
    this.powerUps = [];
    this.treasureChests = [];
    this.specialFishes = [];
    this.events = [];
    this.botSpecialTargets.clear();
    this.botPowerUpTargets.clear();
    this.botFoodSpots.clear();
    this.player = null;
    this.bossShark = null;

    const validSkinIds = new Set(SHARK_SKINS.map((s) => s.id));
    for (const saved of snap.sharks) {
      if (!saved || typeof saved !== 'object') continue;
      const safeMass = Number.isFinite(saved.mass) && saved.mass > 40 ? saved.mass : 150;
      const safeX = Number.isFinite(saved.x) ? clamp(saved.x, -this.arenaRadius + 120, this.arenaRadius - 120) : 0;
      const safeY = Number.isFinite(saved.y) ? clamp(saved.y, -this.arenaRadius + 120, this.arenaRadius - 120) : 0;
      const s = this.createShark({
        id: typeof saved.id === 'string' ? saved.id : `bot_${this.nextId++}`,
        name: typeof saved.name === 'string' ? saved.name : 'SHARK',
        isPlayer: Boolean(saved.isPlayer),
        skinId: saved.isPlayer
          ? this.playerSkinId
          : validSkinIds.has(saved.skinId)
            ? saved.skinId
            : 'great_white',
        archetype: saved.archetype === 'scavenger' || saved.archetype === 'survivor' ? saved.archetype : 'hunter',
        x: safeX,
        y: safeY,
        mass: safeMass,
        isAlly: Boolean(saved.isAlly),
        isBoss: Boolean(saved.isBoss),
      });
      s.angle = Number.isFinite(saved.angle) ? wrapAngle(saved.angle) : s.angle;
      s.targetAngle = s.angle;
      s.speed = Number.isFinite(saved.speed) && saved.speed > 40 ? saved.speed : s.speed;
      s.vx = Number.isFinite(saved.vx) ? saved.vx : Math.cos(s.angle) * s.speed;
      s.vy = Number.isFinite(saved.vy) ? saved.vy : Math.sin(s.angle) * s.speed;
      s.boostEnergy = Number.isFinite(saved.boostEnergy) ? clamp(saved.boostEnergy, 0, 100) : 100;
      s.boostCooldown = Number.isFinite(saved.boostCooldown) ? Math.max(0, saved.boostCooldown) : 0;
      if (!s.isPlayer && Number.isFinite(saved.botBoostDuration)) {
        s.botBoostDuration = Math.max(2, saved.botBoostDuration as number);
      }
      s.kills = Number.isFinite(saved.kills) ? Math.max(0, Math.floor(saved.kills)) : 0;
      s.alive = Boolean(saved.alive);
      s.respawnTimer = Number.isFinite(saved.respawnTimer) ? Math.max(0, saved.respawnTimer) : 0;
      s.magnetTimer = Number.isFinite(saved.magnetTimer) ? Math.max(0, saved.magnetTimer) : 0;
      s.frenzyTimer = Number.isFinite(saved.frenzyTimer) ? Math.max(0, saved.frenzyTimer) : 0;
      s.ghostTimer = Number.isFinite(saved.ghostTimer) ? Math.max(0, saved.ghostTimer) : 0;
      s.turboTimer = Number.isFinite(saved.turboTimer) ? Math.max(0, saved.turboTimer) : 0;
      s.bubbleShieldActive = Boolean(saved.bubbleShieldActive);
      s.goldRushTimer = Number.isFinite(saved.goldRushTimer) ? Math.max(0, saved.goldRushTimer) : 0;
      s.giantTimer = Number.isFinite(saved.giantTimer) ? Math.max(0, saved.giantTimer) : 0;
      s.spawnShieldTimer = Number.isFinite(saved.spawnShieldTimer) ? Math.max(0, saved.spawnShieldTimer) : 0;
      if (s.isBoss) {
        s.maxHp = Number.isFinite(saved.maxHp) ? (saved.maxHp as number) : 2400;
        s.hp = Number.isFinite(saved.hp) ? clamp(saved.hp as number, 1, s.maxHp) : s.maxHp;
        s.hitCooldown = 0;
        this.bossShark = s;
      }
      if (s.isPlayer) {
        // Give a brief safety shield when resuming an interrupted match so the player isn't ambushed on frame 1
        s.spawnShieldTimer = Math.max(s.spawnShieldTimer, 2.5);
        this.player = s;
      }
      this.seedWake(s);
      this.sharks.push(s);
    }

    if (!this.player || !this.player.alive) {
      return false;
    }

    if (Array.isArray(snap.powerUps)) {
      for (const pu of snap.powerUps) {
        if (!pu || !Number.isFinite(pu.x) || !Number.isFinite(pu.y)) continue;
        this.powerUps.push({
          id: this.nextId++,
          type: pu.type,
          x: pu.x,
          y: pu.y,
          radius: 30,
          bobPhase: Math.random() * Math.PI * 2,
        });
      }
    }

    if (Array.isArray(snap.treasureChests) && snap.treasureChests.length > 0) {
      for (const ch of snap.treasureChests) {
        if (!ch || !Number.isFinite(ch.x) || !Number.isFinite(ch.y)) continue;
        this.treasureChests.push({
          id: this.nextId++,
          x: ch.x,
          y: ch.y,
          radius: 38,
          gemReward: Number.isFinite(ch.gemReward) ? clamp(Math.round(ch.gemReward), 5, 10) : 7,
          scoreBonus: Number.isFinite(ch.scoreBonus) ? clamp(Math.round(ch.scoreBonus), 250, 400) : 300,
          bobPhase: Math.random() * Math.PI * 2,
          shimmerPhase: Math.random() * Math.PI * 2,
          bubbleTimer: 0.4 + Math.random() * 1.1,
        });
      }
    } else {
      for (let i = 0; i < this.targetChestCount; i++) {
        this.spawnTreasureChest(false);
      }
    }

    if (Array.isArray(snap.specialFishes)) {
      for (const sf of snap.specialFishes) {
        if (!sf || !Number.isFinite(sf.x) || !Number.isFinite(sf.y) || !Number.isFinite(sf.timeLeft) || sf.timeLeft <= 0) {
          continue;
        }
        this.specialFishes.push({
          id: this.nextId++,
          kind: sf.kind,
          name: sf.name,
          x: sf.x,
          y: sf.y,
          angle: Number.isFinite(sf.angle) ? sf.angle : 0,
          speed: Number.isFinite(sf.speed) ? sf.speed : 150,
          radius: 34,
          timeLeft: sf.timeLeft,
          maxTime: Number.isFinite(sf.maxTime) ? sf.maxTime : 30,
          turnTimer: 1.5,
          swimPhase: Math.random() * Math.PI * 2,
        });
      }
    }

    if (Array.isArray(snap.goldFish)) {
      for (const gf of snap.goldFish) {
        if (!gf || !Number.isFinite(gf.x) || !Number.isFinite(gf.y)) continue;
        this.goldFish.push({
          id: this.nextId++,
          x: gf.x,
          y: gf.y,
          angle: Number.isFinite(gf.angle) ? gf.angle : 0,
          speed: 118 + Math.random() * 28,
          turnTimer: 1.4,
          radius: 23,
          value: 95,
          coinValue: 15,
          swimPhase: Math.random() * Math.PI * 2,
          life: Number.isFinite(gf.life) ? gf.life : 0,
          maxLife: Number.isFinite(gf.maxLife) ? gf.maxLife : 45,
        });
      }
    }

    this.fillEcosystem();
    if (this.mode !== 'duel') {
      this.spawnWaterStorm(false);
    }
    this.screen = 'paused';
    this.updateLeader();
    return true;
  }

  public initLobbyWorld(): void {
    this.screen = 'title';
    this.arenaRadius = ARENA_RADIUS;
    this.maxSharks = ROUND_SHARK_COUNT;
    this.stormRingRadius = null;
    this.modeTimeLeft = null;
    this.bossShark = null;
    this.targetFishCount = TARGET_FISH;
    this.targetJellyfishCount = TARGET_JELLYFISH;
    this.targetDiversCount = TARGET_DIVERS;
    this.maxGoldFishCount = MAX_GOLD_FISH;

    this.sharks = [];
    this.loot = [];
    this.fish = [];
    this.jellyfish = [];
    this.divers = [];
    this.goldFish = [];
    this.waterStorms = [];
    this.powerUps = [];
    this.treasureChests = [];
    this.specialFishes = [];
    this.player = null;
    this.events = [];
    this.botSpecialTargets.clear();
    this.botPowerUpTargets.clear();
    this.botFoodSpots.clear();
    this.elapsed = 0;
    this.runChestGems = 0;
    this.playerWon = false;
    this.specialSpawnTimer = 25;
    this.goldFishSpawnTimer = 5.0;
    this.stormSpawnTimer = 6.0;
    this.powerUpSpawnTimer = POWERUP_SPAWN_INTERVAL;
    this.chestRespawnTimer = CHEST_RESPAWN_INTERVAL;
    this.targetChestCount = MAX_TREASURE_CHESTS;
    this.matchAllowsMegaMagnet = false;
    this.megaMagnetSpawnedThisMatch = false;
    this.matchBonusAwarded = false;
    this.lateWaveSpawned = true;
    this.lateWaveCount = 0;
    this.lateWaveNextIndex = 0;
    this.leaderId = null;
    this.prevPlayerRank = 99;

    this.spawnInitialBots(BOT_COUNT, true);
    this.fillEcosystem();
    for (let i = 0; i < 6; i++) this.spawnPowerUpOrb();
    for (let i = 0; i < 3; i++) this.spawnGoldFish(false);
    for (let i = 0; i < 2; i++) this.spawnWaterStorm(false);
    this.updateLeader();
  }

  public startNewRun(
    skinId: string,
    speedUpgradeLevel = 0,
    mode: GameModeId = this.mode,
    sharkUpgrades?: SharkStatUpgrades,
    shopUpgrades?: { speed?: number; boost?: number; magnet?: number; coinBonus?: number },
  ): void {
    this.mode = mode;
    this.playerSkinId = skinId;
    this.syncPlayerUpgrades(
      shopUpgrades ?? { speed: speedUpgradeLevel, boost: 0, magnet: 0, coinBonus: 0 },
      sharkUpgrades ?? { swimSpeed: 1, boostDuration: 1, biteSize: 1, foodMagnet: 1, goldGreed: 1, dashPower: 1 },
    );
    this.screen = 'playing';
    this.sharks = [];
    this.loot = [];
    this.fish = [];
    this.jellyfish = [];
    this.divers = [];
    this.goldFish = [];
    this.waterStorms = [];
    this.powerUps = [];
    this.treasureChests = [];
    this.specialFishes = [];
    this.events = [];
    this.botSpecialTargets.clear();
    this.botPowerUpTargets.clear();
    this.botFoodSpots.clear();
    this.runCoins = 0;
    this.runGems = 0;
    this.runChestGems = 0;
    this.maxPlayerLength = 250;
    this.reviveUsed = false;
    this.playerWon = false;
    this.matchBonusAwarded = false;
    this.lateWaveSpawned = true;
    this.lateWaveCount = 0;
    this.lateWaveNextIndex = 0;
    this.deathReason = '';
    this.elapsed = 0;
    this.bossShark = null;
    this.stormRingRadius = null;
    this.modeTimeLeft = null;
    this.powerUpSpawnTimer = POWERUP_SPAWN_INTERVAL;
    this.chestRespawnTimer = CHEST_RESPAWN_INTERVAL;
    // Ultra / Mega Magnet is ultra-rare: 1 in 1,000 matches (0.1% chance per match)
    this.matchAllowsMegaMagnet = Math.random() < 0.001;
    this.megaMagnetSpawnedThisMatch = false;
    this.leaderId = null;
    this.prevPlayerRank = 99;

    // Configure per-mode tighter, action-packed ocean arena dimensions
    if (mode === 'duel') {
      this.arenaRadius = 3200;
      this.maxSharks = 2;
      this.targetFishCount = 220;
      this.targetJellyfishCount = 8;
      this.targetDiversCount = 6;
      this.maxGoldFishCount = 8;
      this.targetChestCount = 2;
      this.specialSpawnTimer = 12;
      this.goldFishSpawnTimer = 4.0;
      this.stormSpawnTimer = 11.0;
    } else if (mode === 'tidal') {
      this.arenaRadius = 6200;
      this.maxSharks = 24;
      this.stormRingRadius = 6200;
      this.targetFishCount = 520;
      this.targetJellyfishCount = 18;
      this.targetDiversCount = 14;
      this.maxGoldFishCount = 12;
      this.targetChestCount = 4;
      this.specialSpawnTimer = 13;
      this.goldFishSpawnTimer = 5.0;
      this.stormSpawnTimer = 9.0;
    } else if (mode === 'frenzy') {
      this.arenaRadius = 3600;
      this.maxSharks = 16;
      this.modeTimeLeft = 90;
      this.targetFishCount = 380;
      this.targetJellyfishCount = 5;
      this.targetDiversCount = 10;
      this.maxGoldFishCount = 24;
      this.targetChestCount = 3;
      this.specialSpawnTimer = 7;
      this.goldFishSpawnTimer = 1.1;
      this.stormSpawnTimer = 14.0;
    } else if (mode === 'leviathan') {
      this.arenaRadius = 4800;
      this.maxSharks = 9; // Player + 7 AI teammates + 1 Leviathan Boss
      this.modeTimeLeft = 150; // 2:30 raid timer
      this.targetFishCount = 380;
      this.targetJellyfishCount = 10;
      this.targetDiversCount = 12;
      this.maxGoldFishCount = 16;
      this.targetChestCount = 3;
      this.specialSpawnTimer = 18;
      this.goldFishSpawnTimer = 3.2;
      this.stormSpawnTimer = 14.0;
    } else if (mode === 'nightmare') {
      // Very Hard Mode: 29 elite 10,000+ pt apex sharks with faster speed & aggressive high-skill AI
      this.arenaRadius = ARENA_RADIUS;
      this.maxSharks = ROUND_SHARK_COUNT;
      this.targetFishCount = 720;
      this.targetJellyfishCount = 26;
      this.targetDiversCount = 20;
      this.maxGoldFishCount = 16;
      this.targetChestCount = 4;
      this.specialSpawnTimer = 11 + Math.random() * 6;
      this.goldFishSpawnTimer = 4.2;
      this.stormSpawnTimer = 7.0;
    } else {
      // Classic Arena (action-packed 7,200-radius open ocean, 30 sharks total: 29 AI bots + 1 player)
      this.arenaRadius = ARENA_RADIUS;
      this.maxSharks = ROUND_SHARK_COUNT;
      this.targetFishCount = TARGET_FISH;
      this.targetJellyfishCount = TARGET_JELLYFISH;
      this.targetDiversCount = TARGET_DIVERS;
      this.maxGoldFishCount = MAX_GOLD_FISH;
      this.targetChestCount = 4;
      this.specialSpawnTimer = 14 + Math.random() * 8;
      this.goldFishSpawnTimer = 6.0;
      this.stormSpawnTimer = 8.0;
    }

    let startX = 0;
    let startY = mode === 'leviathan' ? 3100 : 0;
    if (mode === 'duel') {
      // Spawn player & rival in opposite diagonal corners with a 700px safe margin from the boundary wall
      const cornerAngles = [Math.PI / 4, (3 * Math.PI) / 4, (-3 * Math.PI) / 4, -Math.PI / 4];
      const duelCornerAngle = cornerAngles[Math.floor(Math.random() * cornerAngles.length)];
      const duelCornerDist = Math.max(900, this.arenaRadius - 700);
      startX = Math.cos(duelCornerAngle) * duelCornerDist;
      startY = Math.sin(duelCornerAngle) * duelCornerDist;
    } else if (mode === 'frenzy') {
      // Randomize player spawn across the arena with a safe margin from the boundary wall
      const randStart = this.randomArenaPos(0, this.arenaRadius - 900);
      startX = randStart.x;
      startY = randStart.y;
    }

    const shuffledSkins = shuffleStrings(SHARK_SKINS.map((s) => s.id));
    const shuffledNames = shuffleStrings(BOT_NAMES);
    const hasPreGrownMasters = mode === 'classic' || mode === 'tidal' || mode === 'nightmare';

    // In Classic Arena and Tidal Royale, spawn pre-grown Master (1st/2nd/3rd), medium, and small bots first
    // so we can place the Tier 1 player in the safest, most isolated ocean pocket away from big sharks.
    if (hasPreGrownMasters) {
      const totalBots = this.maxSharks - 1;
      this.lateWaveCount = 0;
      this.lateWaveNextIndex = totalBots;
      this.lateWaveSpawned = true;
      this.spawnInitialBots(totalBots, true);
      const safePos = this.findSafeSpawnPosition(true);
      startX = safePos.x;
      startY = safePos.y;
    }

    // Player always starts at Tier 1 (small stage, mass < 240)
    const baseStartMass = 150;
    const biteSizeMult = 1 + this.playerSharkUpgrades.biteSize * 0.03;
    const startMass = Math.min(225, Math.round(baseStartMass * biteSizeMult));
    const player = this.createShark({
      id: 'player',
      name: 'YOU',
      isPlayer: true,
      skinId,
      archetype: 'hunter',
      x: startX,
      y: startY,
      mass: startMass,
    });
    if (mode === 'duel') {
      player.angle = Math.atan2(-startY, -startX);
      player.targetAngle = player.angle;
      this.spawnStarterFishPocket(startX, startY, 12);
    } else if (mode === 'leviathan') {
      player.angle = -Math.PI * 0.5;
      player.targetAngle = -Math.PI * 0.5;
    } else {
      // Face gently inward if near outer half, otherwise random heading
      player.angle = Math.hypot(startX, startY) > this.arenaRadius * 0.5 ? Math.atan2(-startY, -startX) : Math.random() * Math.PI * 2;
      player.targetAngle = player.angle;
      this.spawnStarterFishPocket(startX, startY, 14);
    }
    this.seedWake(player);
    player.spawnShieldTimer = 2.5;
    this.player = player;
    this.sharks.unshift(player);

    if (mode === 'duel') {
      const rivalSkin = shuffledSkins.find((id) => id !== skinId) ?? 'great_white';
      const rivalX = -startX;
      const rivalY = -startY;
      const rival = this.createShark({
        id: 'bot_rival',
        name: shuffledNames[0] ?? 'APEX RIVAL',
        isPlayer: false,
        skinId: rivalSkin,
        archetype: 'hunter',
        x: rivalX,
        y: rivalY,
        mass: 150,
      });
      rival.angle = Math.atan2(-rivalY, -rivalX);
      rival.targetAngle = rival.angle;
      rival.aiAggression = 1.0;
      rival.aiBoostHabit = 0.96;
      rival.aiReactionDelay = 0.055;
      rival.botBoostDuration = 7.2;
      rival.spawnShieldTimer = 2.5;
      this.sharks.push(rival);
      this.spawnStarterFishPocket(rivalX, rivalY, 12);
    } else if (mode === 'leviathan') {
      // Spawn 7 AI teammates alongside the player in the safe shallow reef zone on the far southern edge (all Tier 1)
      // Each teammate gets a strictly unique randomized name and unique randomized shark skin (distinct from player & boss)
      const allySkinPool = shuffledSkins.filter((id) => id !== skinId && id !== 'lava_megalodon');
      const allyNamePool = shuffleStrings(BOT_NAMES);
      for (let i = 0; i < 7; i++) {
        const spreadX = (i - 3) * 280 + (Math.random() - 0.5) * 100;
        const spreadY = 2950 + (i % 2) * 300 + (Math.random() - 0.5) * 120;
        const ally = this.createShark({
          id: `ally_${i}`,
          name: allyNamePool[i % allyNamePool.length],
          isPlayer: false,
          skinId: allySkinPool[i % allySkinPool.length],
          archetype: 'hunter',
          x: spreadX,
          y: spreadY,
          mass: 145 + Math.random() * 40,
          isAlly: true,
        });
        ally.angle = -Math.PI * 0.5 + (Math.random() - 0.5) * 0.8;
        ally.targetAngle = ally.angle;
        ally.spawnShieldTimer = 3.5;
        this.sharks.push(ally);
      }

      // Giant Leviathan Boss spawns on the far opposite northern edge of the map
      const boss = this.createShark({
        id: 'boss_leviathan',
        name: 'THE LEVIATHAN',
        isPlayer: false,
        skinId: 'lava_megalodon',
        archetype: 'hunter',
        x: 0,
        y: -2900,
        mass: 2600,
        isBoss: true,
      });
      boss.angle = Math.PI * 0.5;
      boss.targetAngle = Math.PI * 0.5;
      boss.hp = 2400;
      boss.maxHp = 2400;
      boss.hitCooldown = 0;
      boss.aiAggression = 0.95;
      boss.aiBoostHabit = 0.65;
      boss.spawnShieldTimer = 2.0;
      this.bossShark = boss;
      this.sharks.push(boss);
    } else if (!hasPreGrownMasters) {
      // Feeding Frenzy: all sharks start small at Tier 1 for a fair 90s blitz
      const totalBots = this.maxSharks - 1;
      this.lateWaveCount = 0;
      this.lateWaveNextIndex = totalBots;
      this.lateWaveSpawned = true;
      this.spawnInitialBots(totalBots, false);
    }

    this.fillEcosystem();

    // Seed extra lush fish schools & golden fish in the safe southern reef for Phase 1 growth in Leviathan Hunt
    if (mode === 'leviathan') {
      for (let s = 0; s < 14; s++) {
        const cx = (Math.random() - 0.5) * 2600;
        const cy = 1300 + Math.random() * 1800;
        if (Math.hypot(cx, cy) > this.arenaRadius - 350) continue;
        for (let k = 0; k < 5; k++) {
          const species = Math.floor(Math.random() * 12);
          this.fish.push({
            id: this.nextId++,
            species,
            tiny: false,
            x: cx + (Math.random() - 0.5) * 200,
            y: cy + (Math.random() - 0.5) * 200,
            angle: Math.random() * Math.PI * 2,
            speed: 74 + Math.random() * 24,
            turnTimer: 1.5 + Math.random() * 2.0,
            radius: 20,
            value: 34,
            swimPhase: Math.random() * Math.PI * 2,
          });
        }
      }
      for (let g = 0; g < 8; g++) {
        const gx = (Math.random() - 0.5) * 2200;
        const gy = 1400 + Math.random() * 1600;
        if (Math.hypot(gx, gy) < this.arenaRadius - 380) {
          this.goldFish.push({
            id: this.nextId++,
            x: gx,
            y: gy,
            angle: Math.random() * Math.PI * 2,
            speed: 112 + Math.random() * 24,
            turnTimer: 1.4 + Math.random() * 1.8,
            radius: 23,
            value: 115,
            coinValue: 18,
            swimPhase: Math.random() * Math.PI * 2,
            life: 0,
            maxLife: 45 + Math.random() * 15,
          });
        }
      }
    }

    // Seed 6 glowing battlefield power-up orbs across the map (new orb spawns every 15s up to 12)
    for (let i = 0; i < 6; i++) {
      this.spawnPowerUpOrb(i < 2);
    }

    // Seed shiny Gold Fish (abundant golden swarms in Feeding Frenzy!)
    const initialGold = mode === 'frenzy' ? 18 : mode === 'leviathan' ? 8 : 5;
    for (let i = 0; i < initialGold; i++) {
      this.spawnGoldFish(i < (mode === 'frenzy' ? 5 : 2));
    }

    // Seed rare Golden Treasure Chests on the ocean floor (2–4 active per mode)
    for (let i = 0; i < this.targetChestCount; i++) {
      this.spawnTreasureChest(i === 0);
    }

    if (mode !== 'duel') {
      this.spawnWaterStorm(true);
      this.spawnWaterStorm(false);
    }
    this.updateLeader();
  }

  public awardMatchCompletionBonus(): number {
    if (this.matchBonusAwarded) return 0;
    this.matchBonusAwarded = true;
    const bonus = Math.round(MATCH_COIN_REWARD * (1 + this.playerSharkUpgrades.goldGreed * 0.05));
    this.runCoins += bonus;
    this.runGems += MATCH_GEM_REWARD;
    return bonus;
  }

  /**
   * Scans candidate quiet corners & open-water spots and picks the one with the largest possible
   * distance from any medium/large (Tier 2+) sharks and active hazards.
   */
  private findSafeSpawnPosition(preferOuter = true, ignoreId?: string): { x: number; y: number } {
    const safeOuterR = Math.max(
      700,
      (this.stormRingRadius !== null ? Math.min(this.arenaRadius, this.stormRingRadius) : this.arenaRadius) - 750,
    );
    const minR = preferOuter ? safeOuterR * 0.42 : Math.min(350, safeOuterR * 0.25);
    let bestPos = this.randomArenaPos(minR, safeOuterR);
    let bestScore = -1;

    for (let attempt = 0; attempt < 44; attempt++) {
      // Sample quiet outer corners/quadrants on first half of attempts, open water on second half
      const cand =
        attempt < 24
          ? this.randomArenaPos(safeOuterR * 0.55, safeOuterR)
          : this.randomArenaPos(minR, safeOuterR);

      let nearestBig = 1e9;
      let nearestAny = 1e9;
      for (const s of this.sharks) {
        if (!s.alive || s.id === ignoreId || s.isAlly) continue;
        const d = Math.hypot(cand.x - s.x, cand.y - s.y);
        if (d < nearestAny) nearestAny = d;
        if (s.isBoss || s.tier >= 2 || s.mass >= 240) {
          if (d < nearestBig) nearestBig = d;
        }
      }
      for (const st of this.waterStorms) {
        const d = Math.hypot(cand.x - st.x, cand.y - st.y) - st.radius - 180;
        if (d < nearestBig) nearestBig = d;
      }

      // Strongly prioritize wide safe radius from Tier 2+ sharks, then general isolation from any shark
      const score = nearestBig * 2.5 + nearestAny;
      if (score > bestScore) {
        bestScore = score;
        bestPos = cand;
      }
    }
    return bestPos;
  }

  /** Surrounds a safe spawn pocket with small, easy-to-eat starter fish schools. */
  private spawnStarterFishPocket(cx: number, cy: number, count = 8): void {
    for (let i = 0; i < count; i++) {
      if (this.fish.length >= MAX_FISH) break;
      const a = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
      const r = 150 + Math.random() * 260;
      const fx = cx + Math.cos(a) * r;
      const fy = cy + Math.sin(a) * r;
      if (Math.hypot(fx, fy) > this.arenaRadius - 220) continue;
      const species = Math.random() < 0.65 ? 4 + Math.floor(Math.random() * 8) : Math.floor(Math.random() * 4);
      this.fish.push({
        id: this.nextId++,
        species,
        tiny: true,
        x: fx,
        y: fy,
        angle: Math.random() * Math.PI * 2,
        speed: 62 + Math.random() * 22,
        turnTimer: 1.4 + Math.random() * 2.0,
        radius: 15,
        value: 20,
        swimPhase: Math.random() * Math.PI * 2,
      });
    }
  }

  public revivePlayer(): void {
    if (!this.player || this.reviveUsed) return;
    this.reviveUsed = true;
    this.playerWon = false;
    this.screen = 'playing';

    const bestPos = this.findSafeSpawnPosition(this.mode === 'classic', this.player.id);

    this.player.x = bestPos.x;
    this.player.y = bestPos.y;
    this.player.alive = true;
    this.player.stunTimer = 0;
    this.player.jellySlowTimer = 0;
    this.player.jellyImmunityTimer = 4.0;
    this.player.trappedStormId = null;
    this.player.trappedTimer = 0;
    this.player.stormImmunityTimer = 4.0;
    this.player.angularVel = 0;
    this.player.boostEnergy = 100;
    this.player.boostCooldown = 0;
    this.player.ghostTimer = 2.5;
    this.player.spawnShieldTimer = 2.5;
    this.seedWake(this.player);
    if (this.mode === 'classic') {
      this.spawnStarterFishPocket(this.player.x, this.player.y, 9);
    }
    this.events.push({
      type: 'powerup',
      x: this.player.x,
      y: this.player.y,
      text: 'REVIVED! SPAWN SHIELD ACTIVE!',
      color: '#5ef542',
      isPlayerInvolved: true,
    });
  }

  public triggerPlayerEmote(emoteId: EmoteId): boolean {
    if (!this.player || !this.player.alive || this.screen !== 'playing') return false;
    return this.triggerSharkEmote(this.player, emoteId, false);
  }

  public triggerSharkEmote(shark: SharkEntity, emoteId: EmoteId, ignoreCooldown = false): boolean {
    if (!shark.alive) return false;
    if (!ignoreCooldown && shark.emoteCooldown > 0) return false;
    shark.activeEmoteId = emoteId;
    shark.emoteDuration = EMOTE_DURATION;
    shark.emoteTimer = EMOTE_DURATION;
    shark.emoteCooldown = shark.isPlayer ? PLAYER_EMOTE_COOLDOWN : 7.5 + Math.random() * 8.5;
    this.events.push({
      type: 'emote',
      x: shark.x,
      y: shark.y,
      sharkId: shark.id,
      emoteId,
      isPlayerInvolved: shark.isPlayer,
    });
    return true;
  }

  private getSectorIndex(x: number, y: number): number {
    const a = Math.atan2(y, x);
    const norm = (a + Math.PI) / (Math.PI * 2);
    return Math.floor(norm * MAP_SECTOR_COUNT) % MAP_SECTOR_COUNT;
  }

  private pickDistributedBotPosition(
    index: number,
    count: number,
    _nearPlayerSlots = 0,
    minSeparationOverride?: number,
  ): { x: number; y: number } {
    const safeOuterR = Math.max(
      900,
      (this.stormRingRadius !== null ? Math.min(this.arenaRadius, this.stormRingRadius) : this.arenaRadius) - 650,
    );
    const targetSep =
      minSeparationOverride ??
      clamp((safeOuterR * 1.15) / Math.sqrt(Math.max(4, count)), 480, 1280);

    // Count existing alive sharks per angular sector so we bias toward underpopulated sectors
    const sectorCounts = new Array<number>(MAP_SECTOR_COUNT).fill(0);
    for (const s of this.sharks) {
      if (!s.alive) continue;
      sectorCounts[this.getSectorIndex(s.x, s.y)]++;
    }
    const minSectorPop = Math.min(...sectorCounts);

    // Sample candidate positions across underpopulated sectors and pick the best-spaced spot
    let bestCand = this.randomArenaPos(180, safeOuterR);
    let bestScore = -1e9;
    const baseSector = index % MAP_SECTOR_COUNT;

    for (let attempt = 0; attempt < 28; attempt++) {
      let cand: { x: number; y: number };
      if (attempt < 16) {
        // Pick an underpopulated sector (or cycle by index) with uniform area-weighted radius
        const sector = (baseSector + attempt) % MAP_SECTOR_COUNT;
        if (attempt < 8 && sectorCounts[sector] > minSectorPop + 1) continue;
        const sectorSpan = (Math.PI * 2) / MAP_SECTOR_COUNT;
        const a = -Math.PI + (sector + Math.random()) * sectorSpan;
        const r = Math.sqrt(0.06 + Math.random() * 0.94) * safeOuterR;
        cand = { x: Math.cos(a) * r, y: Math.sin(a) * r };
      } else {
        cand = this.randomArenaPos(180, safeOuterR);
      }

      if (this.player && this.player.alive) {
        if (distSq(cand.x, cand.y, this.player.x, this.player.y) < 950 * 950) {
          continue;
        }
      }

      let nearestDist = safeOuterR * 2;
      for (const s of this.sharks) {
        if (!s.alive) continue;
        const d = Math.hypot(cand.x - s.x, cand.y - s.y);
        if (d < nearestDist) nearestDist = d;
      }

      const sec = this.getSectorIndex(cand.x, cand.y);
      const sectorPenalty = (sectorCounts[sec] - minSectorPop) * 260;
      const score = nearestDist - sectorPenalty;
      if (score > bestScore) {
        bestScore = score;
        bestCand = cand;
      }
      if (nearestDist >= targetSep && sectorCounts[sec] <= minSectorPop) {
        return cand;
      }
    }
    return bestCand;
  }

  private spawnInitialBots(count = BOT_COUNT, includeMasters = false): void {
    const archetypes: BotArchetype[] = [];
    for (let i = 0; i < count; i++) {
      const r = i / Math.max(1, count);
      if (r < 0.62) archetypes.push('hunter');
      else if (r < 0.84) archetypes.push('scavenger');
      else archetypes.push('survivor');
    }

    // Freshly randomize BOTH bot names and shark skins every match (distinct from player skin when possible)
    const shuffledNames = shuffleStrings(BOT_NAMES);
    const otherSkins = shuffleStrings(SHARK_SKINS.map((s) => s.id).filter((id) => id !== this.playerSkinId));
    const shuffledSkins = [...otherSkins, this.playerSkinId];
    const safeOuterR = Math.max(
      900,
      (this.stormRingRadius !== null ? Math.min(this.arenaRadius, this.stormRingRadius) : this.arenaRadius) - 700,
    );
    const masterBaseAngle = Math.random() * Math.PI * 2;
    const mediumCount = includeMasters ? Math.max(4, Math.round(count * 0.22)) : 0;

    // Pre-build evenly distributed golden-angle Fibonacci disk slots across the entire ocean
    // so non-master sharks cover inner, mid, and outer rings in every direction without clumping.
    const nonMasterCount = includeMasters ? Math.max(0, count - 3) : count;
    const goldenAngle = 2.399963229728653;
    const diskBaseAngle = masterBaseAngle + Math.PI / 3;
    const stratifiedSlots: Array<{ x: number; y: number }> = [];
    for (let k = 0; k < nonMasterCount; k++) {
      const rNorm = Math.sqrt((k + 0.5) / Math.max(1, nonMasterCount));
      const baseR = clamp(rNorm * safeOuterR * 0.96, 280, safeOuterR);
      const jitterR = (Math.random() - 0.5) * safeOuterR * 0.1;
      const r = clamp(baseR + jitterR, 240, safeOuterR);
      const a = diskBaseAngle + k * goldenAngle + (Math.random() - 0.5) * 0.28;
      stratifiedSlots.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
    }
    // Shuffle stratified slots so medium and small sharks are naturally mixed across all map regions
    for (let i = stratifiedSlots.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = stratifiedSlots[i];
      stratifiedSlots[i] = stratifiedSlots[j];
      stratifiedSlots[j] = tmp;
    }

    const minSep = clamp((safeOuterR * 0.95) / Math.sqrt(Math.max(4, count)), 460, 1180);

    for (let i = 0; i < count; i++) {
      const name = shuffledNames[i % shuffledNames.length];
      const skin = shuffledSkins[i % shuffledSkins.length];

      // Determine starting mass, archetype, position, and kills so Classic Arena & Tidal Royale
      // open as a live ongoing ocean match with established 1st/2nd/3rd Masters, medium sharks, and small Tier 1 sharks.
      const isNightmare = this.mode === 'nightmare';
      let mass = 122 + Math.random() * 44; // Tier 1 small (~256m–349m)
      let startKills = 0;
      let archetype: BotArchetype = archetypes[i];
      let pos: { x: number; y: number };

      if (isNightmare) {
        // Very Hard Mode: EVERY AI shark starts at ~10,000+ points (mass >= 4,780 -> length >= 10,038m)
        if (i === 0) {
          mass = 6200 + Math.random() * 750; // ~13,020m–14,595m
          startKills = 12 + Math.floor(Math.random() * 6);
        } else if (i === 1) {
          mass = 5600 + Math.random() * 500; // ~11,760m–12,810m
          startKills = 9 + Math.floor(Math.random() * 5);
        } else if (i === 2) {
          mass = 5200 + Math.random() * 350; // ~10,920m–11,655m
          startKills = 7 + Math.floor(Math.random() * 4);
        } else {
          mass = 4780 + Math.random() * 480; // ~10,038m–11,046m
          startKills = 4 + Math.floor(Math.random() * 5);
        }
        archetype = 'hunter';
      } else if (includeMasters && i === 0) {
        // #1 Gold Crown Master in Classic / Tidal: ~5,000 points (~4,872m–5,376m)
        mass = 2320 + Math.random() * 240;
        startKills = 8 + Math.floor(Math.random() * 5);
        archetype = 'hunter';
      } else if (includeMasters && i === 1) {
        // #2 Silver Crown Master: ~4,200m–4,662m
        mass = 2000 + Math.random() * 220;
        startKills = 6 + Math.floor(Math.random() * 4);
        archetype = 'hunter';
      } else if (includeMasters && i === 2) {
        // #3 Bronze Crown Master: ~3,612m–4,032m
        mass = 1720 + Math.random() * 200;
        startKills = 4 + Math.floor(Math.random() * 3);
        archetype = 'hunter';
      } else if (includeMasters && i < 3 + mediumCount) {
        // Medium Tier 2/3 sharks: ~672m–1,260m
        mass = 320 + Math.random() * 280;
        startKills = 1 + Math.floor(Math.random() * 3);
      }

      if (includeMasters && i < 3) {
        // Place the 3 Master sharks in well-separated 120° sectors across the ocean so they
        // immediately patrol distinct territories and don't collide with each other at match start.
        const sectorAngle = masterBaseAngle + i * ((Math.PI * 2) / 3) + (Math.random() - 0.5) * 0.36;
        const sectorDist = safeOuterR * (0.34 + Math.random() * 0.42);
        pos = {
          x: Math.cos(sectorAngle) * sectorDist,
          y: Math.sin(sectorAngle) * sectorDist,
        };
      } else {
        const slotIdx = includeMasters ? i - 3 : i;
        const slot = stratifiedSlots[slotIdx];
        const slotClear =
          slot !== undefined &&
          (!this.player || !this.player.alive || distSq(slot.x, slot.y, this.player.x, this.player.y) >= 950 * 950) &&
          this.sharks.every((s) => !s.alive || distSq(slot.x, slot.y, s.x, s.y) >= minSep * minSep);
        pos = slotClear ? slot : this.pickDistributedBotPosition(i, count, 0, minSep);
      }

      const bot = this.createShark({
        id: `bot_${i}`,
        name,
        isPlayer: false,
        skinId: skin,
        archetype,
        x: pos.x,
        y: pos.y,
        mass,
      });
      bot.kills = startKills;
      bot.spawnShieldTimer = 2.5;
      if (isNightmare) {
        bot.aiAggression = 0.94 + Math.random() * 0.06;
        bot.aiBoostHabit = 0.88 + Math.random() * 0.12;
        bot.aiReactionDelay = 0.05 + Math.random() * 0.03;
        bot.botBoostDuration = 7.5;
      }
      this.sharks.push(bot);
      if (this.screen === 'playing' && mass < 240) {
        this.spawnStarterFishPocket(pos.x, pos.y, 5);
      }
    }

    // Assign initial sector-spread patrol waypoints after all bots are placed so sector counts are accurate
    for (const s of this.sharks) {
      if (!s.isPlayer && s.alive) {
        this.pickBotPatrolTarget(s);
      }
    }
  }

  private spawnLateWaveBots(count: number): void {
    if (count <= 0) return;
    const usedNames = new Set(this.sharks.map((s) => s.name));
    const availableNames = shuffleStrings(BOT_NAMES.filter((n) => !usedNames.has(n)));
    const fallbackNames = shuffleStrings(BOT_NAMES);
    const shuffledSkins = shuffleStrings(SHARK_SKINS.map((s) => s.id));
    const nearSlots = Math.min(8, Math.floor(count * 0.38));

    for (let i = 0; i < count; i++) {
      const idx = this.lateWaveNextIndex + i;
      const r = i / Math.max(1, count);
      const archetype: BotArchetype = r < 0.64 ? 'hunter' : r < 0.86 ? 'scavenger' : 'survivor';
      const name = availableNames[i] ?? fallbackNames[idx % fallbackNames.length];
      const skin = shuffledSkins[i % shuffledSkins.length];
      const pos = this.pickDistributedBotPosition(i, count, nearSlots);

      // Include major & giant apex sharks in the reinforcement wave!
      let mass = 185 + Math.random() * 85;
      if (this.mode === 'frenzy') {
        mass = 210 + Math.random() * 240;
      } else if (i < 3) {
        mass = 960 + Math.random() * 360; // Giant Apex predators
      } else if (i < 8) {
        mass = 560 + Math.random() * 300; // Major sharks
      } else if (i < 14) {
        mass = 300 + Math.random() * 220; // Medium hunters
      }

      const bot = this.createShark({
        id: `bot_${idx}`,
        name,
        isPlayer: false,
        skinId: skin,
        archetype,
        x: pos.x,
        y: pos.y,
        mass,
      });
      bot.spawnShieldTimer = 2.5;
      this.pickBotPatrolTarget(bot);
      this.sharks.push(bot);
    }

    if (this.player && this.player.alive) {
      this.events.push({
        type: 'evolution',
        x: this.player.x,
        y: this.player.y,
        text: 'GIANT SHARKS ENTER THE ARENA!',
        color: '#ff9b42',
        isPlayerInvolved: true,
      });
    }
  }

  private createShark(opts: {
    id: string;
    name: string;
    isPlayer: boolean;
    skinId: string;
    archetype: BotArchetype;
    x: number;
    y: number;
    mass: number;
    isAlly?: boolean;
    isBoss?: boolean;
  }): SharkEntity {
    const angle = Math.random() * Math.PI * 2;
    const initRadius = massToRadius(opts.mass, Boolean(opts.isBoss));
    const initGrowthT = clamp((initRadius - 36) / 82, 0, 1);
    const baseSizeSpeed = 112 + Math.pow(initGrowthT, 0.9) * 102;
    const initSpeed = opts.isPlayer
      ? baseSizeSpeed *
        PLAYER_BASE_SPEED_MULT *
        (1 + this.playerSpeedUpgradeLevel * 0.04) *
        (1 + this.playerSharkUpgrades.swimSpeed * 0.03)
      : baseSizeSpeed * (this.mode === 'nightmare' ? 1.28 : 1);
    const shark: SharkEntity = {
      id: opts.id,
      name: opts.name,
      isPlayer: opts.isPlayer,
      skinId: opts.skinId,
      archetype: opts.archetype,
      x: opts.x,
      y: opts.y,
      vx: Math.cos(angle) * initSpeed,
      vy: Math.sin(angle) * initSpeed,
      angle,
      targetAngle: angle,
      angularVel: 0,
      speed: initSpeed,
      boosting: false,
      boostEnergy: 100,
      boostCooldown: 0,
      botBoostDuration: opts.isPlayer ? undefined : BOT_BOOST_INITIAL_DURATION,
      mass: opts.mass,
      lengthMeters: massToLengthMeters(opts.mass),
      radius: initRadius,
      tier: massToTier(opts.mass),
      rank: 99,
      kills: 0,
      alive: true,
      respawnTimer: 0,
      stunTimer: 0,
      jellySlowTimer: 0,
      jellyImmunityTimer: 0,
      biteTimer: 0,
      biteDuration: 0,
      jawOpen: 0,
      swimPhase: Math.random() * Math.PI * 2,
      squash: 0,
      comboCount: 0,
      comboTimer: 0,
      magnetTimer: 0,
      frenzyTimer: 0,
      ghostTimer: 0,
      turboTimer: 0,
      bubbleShieldActive: false,
      goldRushTimer: 0,
      giantTimer: 0,
      spawnShieldTimer: opts.isPlayer ? 2.5 : 1.5,
      isLeader: false,
      wakePoints: [],
      activeEmoteId: null,
      emoteTimer: 0,
      emoteDuration: EMOTE_DURATION,
      emoteCooldown: opts.isPlayer ? 0 : 2.5 + Math.random() * 6.5,
      aiDecisionTimer: Math.random() * 0.12,
      aiReactionDelay: 0.07 + Math.random() * 0.08,
      aiTargetX: opts.x + Math.cos(angle) * 600,
      aiTargetY: opts.y + Math.sin(angle) * 600,
      aiWantBoost: false,
      aiBoostBurstTimer: 0,
      aiChaseTargetId: null,
      aiChaseTimer: 0,
      aiChaseCooldown: 0.35 + Math.random() * 0.65,
      aiPlayerChaseElapsed: 0,
      aiPlayerChaseCooldown: 0,
      aiAggression: 0.68 + Math.random() * 0.32,
      aiBoostHabit: 0.55 + Math.random() * 0.45,
      aiWanderPhase: Math.random() * Math.PI * 2,
      aiPatrolTimer: 2.0 + Math.random() * 4.5,
      aiRoamState: 'patrol',
      trappedStormId: null,
      trappedTimer: 0,
      stormImmunityTimer: 0,
      trapOrbitAngle: 0,
      isAlly: Boolean(opts.isAlly),
      isBoss: Boolean(opts.isBoss),
    };
    this.seedWake(shark);
    return shark;
  }

  private seedWake(shark: SharkEntity): void {
    shark.wakePoints = [];
    for (let i = 0; i < WAKE_COUNT; i++) {
      shark.wakePoints.push({
        x: shark.x - Math.cos(shark.angle) * (shark.radius * 1.15 + i * WAKE_SPACING),
        y: shark.y - Math.sin(shark.angle) * (shark.radius * 1.15 + i * WAKE_SPACING),
        angle: shark.angle,
      });
    }
  }

  private randomArenaPos(minR = 0, maxR = this.arenaRadius - 250): { x: number; y: number } {
    const safeMax = Math.max(120, Math.min(maxR, this.arenaRadius - 180));
    const safeMin = Math.max(0, Math.min(minR, safeMax - 60));
    const a = Math.random() * Math.PI * 2;
    const u = Math.random();
    const r = Math.sqrt(u) * (safeMax - safeMin) + safeMin;
    return { x: Math.cos(a) * r, y: Math.sin(a) * r };
  }

  private spawnPowerUpOrb(nearPlayer = false): void {
    if (this.powerUps.length >= MAX_POWERUP_ORBS) return;
    let pos = this.randomArenaPos(350, this.arenaRadius - 600);
    if (nearPlayer && this.player && this.player.alive) {
      const a = Math.random() * Math.PI * 2;
      const r = 420 + Math.random() * 580;
      const tx = this.player.x + Math.cos(a) * r;
      const ty = this.player.y + Math.sin(a) * r;
      if (Math.hypot(tx, ty) < this.arenaRadius - 450) {
        pos = { x: tx, y: ty };
      }
    }
    // Ultra / Mega Magnet spawns only in ultra-rare 1-in-1,000 matches (max 1 per qualifying match)
    let type: PowerUpType = NON_MAGNET_POWERUP_TYPES[Math.floor(Math.random() * NON_MAGNET_POWERUP_TYPES.length)];
    if (this.screen === 'playing' && this.matchAllowsMegaMagnet && !this.megaMagnetSpawnedThisMatch) {
      type = 'magnet';
      this.megaMagnetSpawnedThisMatch = true;
    }
    this.powerUps.push({
      id: this.nextId++,
      type,
      x: pos.x,
      y: pos.y,
      radius: 30,
      bobPhase: Math.random() * Math.PI * 2,
    });
  }

  private fillEcosystem(): void {
    while (this.fish.length < this.targetFishCount) {
      let schoolCenter = this.randomArenaPos(120, this.arenaRadius - 350);
      if (this.player && this.player.alive && Math.random() < 0.25) {
        const a = Math.random() * Math.PI * 2;
        const r = 520 + Math.random() * 2100;
        const cx = this.player.x + Math.cos(a) * r;
        const cy = this.player.y + Math.sin(a) * r;
        if (Math.hypot(cx, cy) < this.arenaRadius - 350) {
          schoolCenter = { x: cx, y: cy };
        }
      }
      const schoolSize = Math.min(5 + Math.floor(Math.random() * 5), this.targetFishCount - this.fish.length);
      const baseAngle = Math.random() * Math.PI * 2;
      // Pick rich mix of reference small fish (4..11) and classic tropical reef fish (0..3)
      const schoolPrimary = Math.random() < 0.68 ? 4 + Math.floor(Math.random() * 8) : Math.floor(Math.random() * 4);
      for (let i = 0; i < schoolSize; i++) {
        const species = i % 3 === 0 ? schoolPrimary : Math.floor(Math.random() * 12);
        const tiny = TINY_FISH_SPECIES.has(species) || Math.random() < 0.35;
        this.fish.push({
          id: this.nextId++,
          species,
          tiny,
          x: schoolCenter.x + (Math.random() - 0.5) * 240,
          y: schoolCenter.y + (Math.random() - 0.5) * 240,
          angle: baseAngle + (Math.random() - 0.5) * 0.35,
          speed: tiny ? 58 + Math.random() * 24 : 50 + Math.random() * 20,
          turnTimer: 1.2 + Math.random() * 2.4,
          radius: tiny ? 14 : 20,
          value: tiny ? 18 : 26,
          swimPhase: Math.random() * Math.PI * 2,
        });
      }
    }

    // Jellyfish hazards (safely spaced away from center spawn)
    while (this.jellyfish.length < this.targetJellyfishCount) {
      const p = this.randomArenaPos(420, this.arenaRadius - 380);
      const a = Math.random() * Math.PI * 2;
      const spd = 24 + Math.random() * 22;
      this.jellyfish.push({
        id: this.nextId++,
        x: p.x,
        y: p.y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        radius: 30,
        pulsePhase: Math.random() * Math.PI * 2,
        driftTimer: 2.0 + Math.random() * 3.0,
      });
    }

    // Human scuba divers (edible by ALL sharks for extra power & growth!)
    while (this.divers.length < this.targetDiversCount) {
      const p = this.randomArenaPos(320, this.arenaRadius - 420);
      this.divers.push({
        id: this.nextId++,
        x: p.x,
        y: p.y,
        angle: Math.random() * Math.PI * 2,
        speed: 86 + Math.random() * 26,
        turnTimer: 1.8 + Math.random() * 2.5,
        radius: 36,
        swimPhase: Math.random() * Math.PI * 2,
        bubbleTimer: Math.random() * 0.8,
      });
    }
  }

  public setPlayerInput(targetAngle: number | null, boosting: boolean): void {
    if (!this.player || !this.player.alive) return;
    if (this.player.trappedTimer > 0) {
      this.player.boosting = false;
      return;
    }
    if (targetAngle !== null && Number.isFinite(targetAngle)) {
      this.player.targetAngle = targetAngle;
    }
    const infiniteBoost = this.player.turboTimer > 0;
    this.player.boosting =
      boosting && (infiniteBoost || (this.player.boostCooldown <= 0 && this.player.boostEnergy > 0));
  }

  public step(dt: number): void {
    if (this.screen === 'paused' || this.screen === 'revive' || this.screen === 'gameover') return;
    const cdt = Math.min(dt, 0.05);
    this.elapsed += cdt;

    // 0. Mode-Specific Timers, Shrinking Storm Ring & 15s Battlefield Power-Up Orb Spawner
    this.powerUpSpawnTimer -= cdt;
    if (this.powerUpSpawnTimer <= 0) {
      this.powerUpSpawnTimer = POWERUP_SPAWN_INTERVAL;
      if (this.powerUps.length < MAX_POWERUP_ORBS) {
        this.spawnPowerUpOrb(Math.random() < 0.35);
      }
    }

    if (this.screen === 'playing') {
      if (!this.lateWaveSpawned && this.elapsed >= EARLY_WAVE_SECONDS) {
        this.lateWaveSpawned = true;
        this.spawnLateWaveBots(this.lateWaveCount);
      }
      if (this.mode === 'tidal' && this.stormRingRadius !== null) {
        this.stormRingRadius = Math.max(800, this.stormRingRadius - 52 * cdt);
      }
      if (this.mode === 'leviathan' && this.modeTimeLeft !== null) {
        this.modeTimeLeft = Math.max(0, this.modeTimeLeft - cdt);
        if (this.modeTimeLeft <= 0 && this.player) {
          this.reviveUsed = true;
          this.playerWon = false;
          this.deathReason = 'LEVIATHAN WINS — DEFEAT (Time Expired!)';
          this.screen = 'gameover';
          this.events.push({
            type: 'player_death',
            x: this.player.x,
            y: this.player.y,
            isPlayerInvolved: true,
          });
          return;
        }
      }
      if (this.mode === 'frenzy' && this.modeTimeLeft !== null) {
        this.modeTimeLeft = Math.max(0, this.modeTimeLeft - cdt);
        if (this.modeTimeLeft <= 0 && this.player) {
          this.updateLeader();
          const rank = this.player.alive ? this.player.rank : this.sharks.filter((s) => s.alive).length + 1;
          this.reviveUsed = true;
          this.screen = 'gameover';
          if (rank === 1) {
            this.playerWon = true;
            this.deathReason = 'FEEDING FRENZY CHAMPION! #1 Biggest Shark!';
            this.events.push({
              type: 'player_victory',
              x: this.player.x,
              y: this.player.y,
              text: 'FRENZY CHAMPION!',
              color: '#ffe44d',
              isPlayerInvolved: true,
            });
          } else {
            this.playerWon = false;
            this.deathReason = `90s BLITZ COMPLETE! Finished #${rank}!`;
            this.events.push({
              type: 'player_death',
              x: this.player.x,
              y: this.player.y,
              isPlayerInvolved: true,
            });
          }
          return;
        }
      }
    }

    // 1. Special Fish, Random Gold Fish, Jellyfish, Divers & Small Water Storms
    this.updateSpecialFish(cdt);
    this.updateGoldFish(cdt);
    this.updateJellyfish(cdt);
    this.updateDivers(cdt);
    this.updateWaterStorms(cdt);

    // 2. Update AI decisions & Shark movement
    for (const s of this.sharks) {
      if (!s.alive) {
        // Bots respawn in lobby backdrop and Feeding Frenzy blitz only (eliminated allies in Leviathan Hunt stay permanently out!)
        const canRespawn =
          !s.isPlayer &&
          !s.isBoss &&
          (this.screen === 'title' || this.mode === 'frenzy');
        if (canRespawn) {
          s.respawnTimer -= cdt;
          if (s.respawnTimer <= 0) {
            this.respawnBot(s);
          }
        }
        continue;
      }
      if (!s.isPlayer) {
        this.updateBotAI(s, cdt);
      }
      this.updateSharkPhysics(s, cdt);
    }

    // 3. Update Fish Schools, Loot, Power-Ups & Golden Treasure Chests
    this.updateFish(cdt);
    this.updateLoot(cdt);
    this.updatePowerUps(cdt);
    this.updateTreasureChests(cdt);

    // 4. Combat & Eating Collisions
    this.resolveCombatAndEating();

    // 5. Update Leader Crown & Respawn Ecosystem
    this.updateLeader();

    // 5b. Mode-Specific Victory & Defeat Conditions
    if (this.screen === 'playing' && this.player) {
      if (this.mode === 'leviathan') {
        if (this.bossShark && !this.bossShark.alive) {
          this.playerWon = true;
          this.deathReason = 'LEVIATHAN SLAIN — VICTORY! +3,500 Gold Coin Raid Bonus!';
          this.screen = 'gameover';
          this.events.push({
            type: 'player_victory',
            x: this.bossShark.x,
            y: this.bossShark.y,
            text: 'LEVIATHAN SLAIN — VICTORY!',
            color: '#ffe44d',
            isPlayerInvolved: true,
          });
          return;
        }
        const squadAlive = this.sharks.filter((s) => s.alive && (s.isPlayer || s.isAlly)).length;
        if (squadAlive === 0) {
          this.reviveUsed = true;
          this.playerWon = false;
          this.deathReason = 'LEVIATHAN WINS — DEFEAT (All Squad Eliminated!)';
          this.screen = 'gameover';
          this.events.push({
            type: 'player_death',
            x: this.player.x,
            y: this.player.y,
            isPlayerInvolved: true,
          });
          return;
        }
      } else if (this.mode !== 'frenzy' && this.player.alive) {
        let aliveCount = 0;
        for (let i = 0; i < this.sharks.length; i++) {
          if (this.sharks[i].alive) aliveCount++;
        }
        if (aliveCount === 1 && this.lateWaveSpawned) {
          this.playerWon = true;
          this.deathReason =
            this.mode === 'duel'
              ? 'APEX DUEL CHAMPION! Rival Eliminated!'
              : this.mode === 'tidal'
                ? 'TIDAL ROYALE WINNER! Last Shark Standing!'
                : this.mode === 'nightmare'
                  ? 'VERY HARD CHAMPION! Conquered the 10,000+ Apex Sharks!'
                  : 'APEX CHAMPION! Last Shark Standing!';
          this.screen = 'gameover';
          this.events.push({
            type: 'player_victory',
            x: this.player.x,
            y: this.player.y,
            text: this.mode === 'duel' ? 'DUEL VICTORY!' : '#1 APEX VICTORY!',
            color: '#ffe44d',
            isPlayerInvolved: true,
          });
          return;
        }
      }
    }

    if (
      this.fish.length < this.targetFishCount - 16 ||
      this.jellyfish.length < this.targetJellyfishCount ||
      this.divers.length < this.targetDiversCount
    ) {
      this.fillEcosystem();
    }
  }

  private respawnBot(bot: SharkEntity): void {
    const pos = this.findSafeSpawnPosition(this.mode === 'classic', bot.id);
    bot.x = pos.x;
    bot.y = pos.y;
    bot.mass = bot.isAlly ? 190 + Math.random() * 40 : 160 + Math.random() * 25;
    bot.lengthMeters = massToLengthMeters(bot.mass);
    bot.radius = massToRadius(bot.mass, Boolean(bot.isBoss));
    bot.tier = massToTier(bot.mass);
    bot.kills = 0;
    bot.alive = true;
    bot.stunTimer = 0;
    bot.jellySlowTimer = 0;
    bot.jellyImmunityTimer = 0;
    bot.boostEnergy = 100;
    bot.boostCooldown = 0;
    bot.botBoostDuration = BOT_BOOST_INITIAL_DURATION;
    bot.magnetTimer = 0;
    bot.frenzyTimer = 0;
    bot.ghostTimer = 0;
    bot.turboTimer = 0;
    bot.bubbleShieldActive = false;
    bot.goldRushTimer = 0;
    bot.giantTimer = 0;
    bot.spawnShieldTimer = 2.5;
    bot.activeEmoteId = null;
    bot.emoteTimer = 0;
    bot.emoteCooldown = 3.0 + Math.random() * 6.0;
    bot.aiChaseTargetId = null;
    bot.aiChaseTimer = 0;
    bot.aiChaseCooldown = 0.6 + Math.random() * 1.1;
    bot.aiPlayerChaseElapsed = 0;
    bot.aiPlayerChaseCooldown = 0;
    bot.aiBoostBurstTimer = 0;
    bot.aiPatrolTimer = 2.0 + Math.random() * 4.5;
    bot.aiRoamState = 'patrol';
    if (!bot.isAlly) {
      const usedSkins = new Set(this.sharks.filter((s) => s.alive && s !== bot).map((s) => s.skinId));
      const freeSkins = SHARK_SKINS.map((s) => s.id).filter((id) => !usedSkins.has(id));
      const skinPool = freeSkins.length > 0 ? freeSkins : SHARK_SKINS.map((s) => s.id);
      bot.skinId = skinPool[Math.floor(Math.random() * skinPool.length)];

      const usedNames = new Set(this.sharks.filter((s) => s.alive && s !== bot).map((s) => s.name));
      const freeNames = BOT_NAMES.filter((n) => !usedNames.has(n));
      if (freeNames.length > 0) {
        bot.name = freeNames[Math.floor(Math.random() * freeNames.length)];
      }
    }
    bot.trappedStormId = null;
    bot.trappedTimer = 0;
    bot.stormImmunityTimer = 2.5;
    bot.angle = Math.random() * Math.PI * 2;
    bot.targetAngle = bot.angle;
    bot.boosting = false;
    this.clearBotTargets(bot.id);
    this.pickBotPatrolTarget(bot, true);
    this.seedWake(bot);
    if (this.mode === 'classic') {
      this.spawnStarterFishPocket(pos.x, pos.y, 7);
    }
  }

  private updateSharkPhysics(s: SharkEntity, dt: number): void {
    s.stunTimer = Math.max(0, s.stunTimer - dt);
    s.jellySlowTimer = Math.max(0, s.jellySlowTimer - dt);
    s.jellyImmunityTimer = Math.max(0, s.jellyImmunityTimer - dt);
    s.biteTimer = Math.max(0, s.biteTimer - dt);
    s.comboTimer = Math.max(0, s.comboTimer - dt);
    if (s.comboTimer <= 0) s.comboCount = 0;
    s.magnetTimer = Math.max(0, s.magnetTimer - dt);
    s.frenzyTimer = Math.max(0, s.frenzyTimer - dt);
    s.ghostTimer = Math.max(0, s.ghostTimer - dt);
    s.turboTimer = Math.max(0, s.turboTimer - dt);
    s.goldRushTimer = Math.max(0, s.goldRushTimer - dt);
    s.giantTimer = Math.max(0, s.giantTimer - dt);
    s.spawnShieldTimer = Math.max(0, s.spawnShieldTimer - dt);
    s.stormImmunityTimer = Math.max(0, s.stormImmunityTimer - dt);
    if (s.hitCooldown && s.hitCooldown > 0) {
      s.hitCooldown = Math.max(0, s.hitCooldown - dt);
    }
    s.squash = Math.max(0, s.squash - dt * 4.5);
    if (s.emoteTimer > 0) {
      s.emoteTimer = Math.max(0, s.emoteTimer - dt);
      if (s.emoteTimer <= 0) s.activeEmoteId = null;
    }
    if (s.emoteCooldown > 0) {
      s.emoteCooldown = Math.max(0, s.emoteCooldown - dt);
    }

    // Check if trapped inside a Small Water Storm (5-second swirl trap)
    if (s.trappedTimer > 0 && s.trappedStormId !== null) {
      const storm = this.waterStorms.find((st) => st.id === s.trappedStormId);
      s.trappedTimer = Math.max(0, s.trappedTimer - dt);
      s.boosting = false;

      if (!storm || s.trappedTimer <= 0) {
        s.trappedStormId = null;
        s.trappedTimer = 0;
        s.stormImmunityTimer = 4.0;
        const exitAngle = s.angle;
        s.vx = Math.cos(exitAngle) * 260;
        s.vy = Math.sin(exitAngle) * 260;
        if (s.isPlayer) {
          this.events.push({
            type: 'storm_release',
            x: s.x,
            y: s.y,
            text: 'STORM CLEARED!',
            color: '#7ef9ff',
            isPlayerInvolved: true,
          });
        }
      } else {
        s.trapOrbitAngle = wrapAngle(s.trapOrbitAngle + dt * 5.2);
        const orbitR = Math.min(storm.radius * 0.34, 40);
        const tx = storm.x + Math.cos(s.trapOrbitAngle) * orbitR;
        const ty = storm.y + Math.sin(s.trapOrbitAngle) * orbitR;
        const pull = 1 - Math.exp(-12 * dt);
        s.x += (tx - s.x) * pull;
        s.y += (ty - s.y) * pull;
        s.angle = wrapAngle(s.trapOrbitAngle + Math.PI * 0.5);
        s.targetAngle = s.angle;
        s.vx = Math.cos(s.angle) * 180;
        s.vy = Math.sin(s.angle) * 180;
        s.swimPhase += dt * 15;
        this.updateWakePoints(s);
        return;
      }
    }

    // Strictly isolated Player vs AI Bot Boost Duration, Cooldown & Speed Physics:
    // - Player: applies ONLY player upgrades (Swim Speed, Boost Duration, Dash Power, Turbo Fins, Nitro Boost)
    // - AI Bots: always use their own independent speed & boost constants (never scaled by player upgrades)
    const isNightmareBot = !s.isPlayer && this.mode === 'nightmare';
    const isDuelRival = !s.isPlayer && this.mode === 'duel';
    let effectiveBoostDuration: number;
    let effectiveCooldownDuration: number;
    if (s.isPlayer) {
      const shopBoostDurMult = 1 + this.playerBoostUpgradeLevel * 0.08;
      const shopBoostCdMult = Math.max(0.65, 1 - this.playerBoostUpgradeLevel * 0.04);
      effectiveBoostDuration = BOOST_DURATION * (1 + this.playerSharkUpgrades.boostDuration * 0.05) * shopBoostDurMult;
      effectiveCooldownDuration =
        BOOST_REFILL_DURATION * Math.max(0.55, 1 - this.playerSharkUpgrades.dashPower * 0.03) * shopBoostCdMult;
    } else {
      effectiveBoostDuration =
        s.botBoostDuration ?? (isNightmareBot ? 7.5 : isDuelRival ? 7.2 : BOT_BOOST_INITIAL_DURATION);
      effectiveCooldownDuration = isNightmareBot
        ? BOT_BOOST_COOLDOWN * 0.58
        : isDuelRival
          ? BOT_BOOST_COOLDOWN * 0.55
          : BOT_BOOST_COOLDOWN;
    }

    let canBoost = false;
    if (s.turboTimer > 0 && s.stunTimer <= 0) {
      // TURBO JET: infinite boost stamina!
      s.boostCooldown = 0;
      s.boostEnergy = 100;
      canBoost = true;
    } else if (s.boostCooldown > 0) {
      s.boosting = false;
      s.boostCooldown = Math.max(0, s.boostCooldown - dt);
      s.boostEnergy = Math.min(100, ((effectiveCooldownDuration - s.boostCooldown) / effectiveCooldownDuration) * 100);
      if (s.boostCooldown <= 0) {
        s.boostEnergy = 100;
        if (!s.isPlayer) {
          // After cooldown, bot can boost again (longer in Very Hard Mode & 1v1 Apex Duel)
          s.botBoostDuration = isNightmareBot
            ? 7.5 + Math.random() * 1.5
            : isDuelRival
              ? 7.0 + Math.random() * 1.2
              : 6.0 + Math.random() * 1.0;
        }
      }
    } else if (s.boosting && s.stunTimer <= 0 && s.boostEnergy > 0) {
      canBoost = true;
      s.boostEnergy = Math.max(0, s.boostEnergy - (100 / effectiveBoostDuration) * dt);
      if (s.boostEnergy <= 0) {
        s.boostEnergy = 0;
        s.boostCooldown = effectiveCooldownDuration;
        s.boosting = false;
        canBoost = false;
      }
    } else {
      s.boostEnergy = Math.min(100, s.boostEnergy + (100 / effectiveCooldownDuration) * dt);
    }

    // Calm, ultra-controllable starting speed (Tier 1 starts slow and scales up gradually with size)
    const growthT = clamp((s.radius - 36) / 82, 0, 1);
    const sizeSpeedBonus = Math.pow(growthT, 0.9) * 102;
    const turboMult = s.turboTimer > 0 ? 1.28 : 1.0;
    let baseSpeed: number;
    let boostMult: number;
    if (s.isPlayer) {
      const playerSpeedUpgradeMult =
        (1 + this.playerSpeedUpgradeLevel * 0.04) * (1 + this.playerSharkUpgrades.swimSpeed * 0.03);
      baseSpeed = (112 + sizeSpeedBonus) * PLAYER_BASE_SPEED_MULT * playerSpeedUpgradeMult * turboMult;
      boostMult = canBoost ? 1.38 * (1 + this.playerSharkUpgrades.dashPower * 0.03) : 1.0;
    } else {
      // AI bots strictly ignore all player speed/boost upgrades and use independent bot constants
      const botModeSpeedMult = isNightmareBot ? 1.28 : isDuelRival ? 1.18 : 1.0;
      baseSpeed = (112 + sizeSpeedBonus) * botModeSpeedMult * turboMult;
      boostMult = canBoost ? (isNightmareBot ? 1.45 : isDuelRival ? 1.42 : 1.34) : 1.0;
    }
    const jellyMult = s.jellySlowTimer > 0 ? 0.64 : 1.0;
    const targetSpeed = (s.stunTimer > 0 ? baseSpeed * 0.45 : baseSpeed * boostMult) * jellyMult;
    s.speed += (targetSpeed - s.speed) * (1 - Math.exp(-9.5 * dt));

    // Silky-smooth 360-degree steering with natural turn inertia
    const maxTurnRate =
      clamp(6.0 - (s.radius - 24) * 0.032, 3.0, 6.0) *
      (canBoost ? 0.88 : 1.0) *
      (isNightmareBot ? 1.18 : isDuelRival ? 1.16 : 1.0);
    if (s.stunTimer <= 0) {
      const diff = wrapAngle(s.targetAngle - s.angle);
      const desiredAngVel = clamp(diff * 8.5, -maxTurnRate, maxTurnRate);
      const turnBlend = 1 - Math.exp(-16 * dt);
      s.angularVel += (desiredAngVel - s.angularVel) * turnBlend;
      s.angle = wrapAngle(s.angle + s.angularVel * dt);
    } else {
      s.angularVel *= Math.exp(-12 * dt);
    }

    if (s.stunTimer > 0) {
      s.vx *= Math.pow(0.08, dt);
      s.vy *= Math.pow(0.08, dt);
    } else {
      const targetVx = Math.cos(s.angle) * s.speed;
      const targetVy = Math.sin(s.angle) * s.speed;
      const velBlend = 1 - Math.exp(-14 * dt);
      s.vx += (targetVx - s.vx) * velBlend;
      s.vy += (targetVy - s.vy) * velBlend;
    }

    s.x += s.vx * dt;
    s.y += s.vy * dt;

    // Swim phase scales smoothly with speed & turn vigour
    s.swimPhase += dt * (canBoost ? 13.5 : 7.5 + Math.abs(s.angularVel) * 0.8);

    // Recompute size metrics smoothly so physical body visibly expands as you eat
    const prevTier = s.tier;
    s.lengthMeters = massToLengthMeters(s.mass);
    const targetRadius = massToRadius(s.mass, Boolean(s.isBoss));
    s.radius += (targetRadius - s.radius) * (1 - Math.exp(-8 * dt));
    s.tier = massToTier(s.mass);
    if (s.isPlayer && s.lengthMeters > this.maxPlayerLength) {
      this.maxPlayerLength = s.lengthMeters;
    }
    if (s.tier > prevTier && s.isPlayer) {
      const hitReadyToHunt = this.mode === 'leviathan' && prevTier < 3 && s.tier >= 3;
      this.events.push({
        type: 'evolution',
        x: s.x,
        y: s.y,
        text: hitReadyToHunt ? 'READY TO HUNT! TIER 3!' : `TIER ${s.tier} PREDATOR!`,
        subText: hitReadyToHunt ? 'READY TO HUNT! HEAVY CRITICAL BITES UNLOCKED!' : undefined,
        color: hitReadyToHunt ? '#6ef542' : '#ffe44d',
        isPlayerInvolved: true,
      });
    }

    // Tidal Royale Shrinking Electric Storm Ring Drain
    const d = Math.hypot(s.x, s.y);
    if (this.mode === 'tidal' && this.stormRingRadius !== null && d > this.stormRingRadius) {
      if (s.spawnShieldTimer <= 0 && s.ghostTimer <= 0) {
        s.mass -= 105 * dt;
        if (s.mass < 65) {
          this.eliminateShark(s, null, 'storm_ring');
          return;
        }
      }
    }

    // Boundary Wall Collision
    const maxD = this.arenaRadius - s.radius;
    if (d > maxD) {
      const nx = s.x / d;
      const ny = s.y / d;
      // Check if slamming head-first into wall while boosting
      const headingOut = Math.cos(s.angle) * nx + Math.sin(s.angle) * ny;
      if (canBoost && headingOut > 0.72 && s.spawnShieldTimer <= 0 && s.ghostTimer <= 0) {
        this.eliminateShark(s, null, 'boundary');
        return;
      }
      // Bounce inward smoothly
      s.x = nx * maxD;
      s.y = ny * maxD;
      const inwardAngle = Math.atan2(-ny, -nx);
      s.angle = inwardAngle;
      s.targetAngle = inwardAngle;
      s.vx = Math.cos(inwardAngle) * 185;
      s.vy = Math.sin(inwardAngle) * 185;
      s.stunTimer = 0.22;
      if (s.isPlayer) {
        this.events.push({
          type: 'clash',
          x: s.x,
          y: s.y,
          text: 'DANGER WALL!',
          color: '#ff5252',
          isPlayerInvolved: true,
        });
      }
    }

    this.updateWakePoints(s);

    // Snappy Jaw Open -> Snap Shut bite animation cycle for ALL sharks (player + AI bots)
    if (s.biteTimer > 0 && s.biteDuration > 0) {
      const p = clamp(1 - s.biteTimer / s.biteDuration, 0, 1);
      let targetJaw = 0;
      if (p < 0.34) {
        // Fast wide-open chomp peak
        targetJaw = Math.min(1, p / 0.14);
      } else if (p < 0.62) {
        // Snappy clamp shut!
        targetJaw = Math.max(0, 1 - (p - 0.34) / 0.2);
      } else if (s.biteDuration >= 0.32 && p < 0.9) {
        // Big kills (sharks, divers, special fish) get a fierce second snap!
        const p2 = (p - 0.62) / 0.28;
        targetJaw = p2 < 0.45 ? (p2 / 0.45) * 0.85 : Math.max(0, (1 - (p2 - 0.45) / 0.55) * 0.85);
      } else {
        targetJaw = 0;
      }
      s.jawOpen += (targetJaw - s.jawOpen) * Math.min(1, dt * 36);
    } else {
      // Anticipation Jaw-Open proximity check (opens jaws partway as shark lunges toward prey)
      let wantJaw = 0;
      const jawRange = s.radius * 3.8;
      const jawRangeSq = jawRange * jawRange;
      for (const other of this.sharks) {
        if (other === s || !other.alive || other.trappedTimer > 0) continue;
        if (this.canEatShark(s, other) && distSq(s.x, s.y, other.x, other.y) < jawRangeSq) {
          wantJaw = 0.72;
          break;
        }
      }
      if (wantJaw === 0) {
        for (const sf of this.specialFishes) {
          if (distSq(s.x, s.y, sf.x, sf.y) < jawRangeSq * 1.4) {
            wantJaw = 0.7;
            break;
          }
        }
      }
      if (wantJaw === 0) {
        for (const ch of this.treasureChests) {
          if (distSq(s.x, s.y, ch.x, ch.y) < jawRangeSq * 1.35) {
            wantJaw = 0.72;
            break;
          }
        }
      }
      if (wantJaw === 0) {
        for (const dv of this.divers) {
          if (distSq(s.x, s.y, dv.x, dv.y) < jawRangeSq * 1.2) {
            wantJaw = 0.68;
            break;
          }
        }
      }
      if (wantJaw === 0) {
        for (let i = 0; i < this.goldFish.length; i++) {
          const gf = this.goldFish[i];
          if (distSq(s.x, s.y, gf.x, gf.y) < jawRangeSq * 1.1) {
            wantJaw = 0.62;
            break;
          }
        }
      }
      if (wantJaw === 0) {
        for (let i = 0; i < this.fish.length; i++) {
          const f = this.fish[i];
          if (distSq(s.x, s.y, f.x, f.y) < jawRangeSq * 0.65) {
            wantJaw = 0.55;
            break;
          }
        }
      }
      s.jawOpen += (wantJaw - s.jawOpen) * Math.min(1, dt * 16);
    }
  }

  private triggerSharkBite(s: SharkEntity, duration: number): void {
    s.biteDuration = Math.max(duration, s.biteTimer > 0 ? s.biteDuration : duration);
    s.biteTimer = Math.max(s.biteTimer, duration);
    // Immediate wide-jaw pop so even rapid consecutive eats visibly snap open & shut
    s.jawOpen = Math.max(s.jawOpen, 0.82);
  }

  private updateWakePoints(s: SharkEntity): void {
    const spacing = WAKE_SPACING * (0.85 + s.radius * 0.012);
    const anchorX = s.x - Math.cos(s.angle) * (s.radius * 1.45);
    const anchorY = s.y - Math.sin(s.angle) * (s.radius * 1.45);

    if (s.wakePoints.length === 0) {
      this.seedWake(s);
    } else {
      s.wakePoints[0].x = anchorX;
      s.wakePoints[0].y = anchorY;
      s.wakePoints[0].angle = s.angle;
      for (let i = 1; i < s.wakePoints.length; i++) {
        const prev = s.wakePoints[i - 1];
        const cur = s.wakePoints[i];
        const dx = prev.x - cur.x;
        const dy = prev.y - cur.y;
        const segD = Math.hypot(dx, dy);
        if (segD > 0.001) {
          const pull = segD - spacing;
          if (pull > 0) {
            cur.x += (dx / segD) * pull;
            cur.y += (dy / segD) * pull;
          }
          cur.angle = Math.atan2(dy, dx);
        }
      }
    }
  }

  private countBotsChasingShark(targetId: string, excludeBotId: string): number {
    let count = 0;
    for (const s of this.sharks) {
      if (!s.alive || s.isPlayer || s.id === excludeBotId) continue;
      if (s.aiChaseTargetId === targetId) count++;
    }
    return count;
  }

  private countBotsTargetingSpecial(specialId: number, excludeBotId: string): number {
    let count = 0;
    for (const [botId, targetId] of this.botSpecialTargets) {
      if (botId !== excludeBotId && targetId === specialId) count++;
    }
    return count;
  }

  private countBotsTargetingPowerUp(powerUpId: number, excludeBotId: string): number {
    let count = 0;
    for (const [botId, targetId] of this.botPowerUpTargets) {
      if (botId !== excludeBotId && targetId === powerUpId) count++;
    }
    return count;
  }

  private countBotsNearFoodSpot(x: number, y: number, excludeBotId: string): number {
    const rSq = FOOD_CLUSTER_CONTEST_RADIUS * FOOD_CLUSTER_CONTEST_RADIUS;
    let count = 0;
    for (const [botId, spot] of this.botFoodSpots) {
      if (botId === excludeBotId) continue;
      if (distSq(x, y, spot.x, spot.y) < rSq) count++;
    }
    return count;
  }

  private clearBotTargets(botId: string): void {
    this.botSpecialTargets.delete(botId);
    this.botPowerUpTargets.delete(botId);
    this.botFoodSpots.delete(botId);
  }

  private pickBotPatrolTarget(bot: SharkEntity, forceSpreadSector = false): void {
    const canSeekPlayer =
      this.player !== null &&
      this.player.alive &&
      this.player.trappedTimer <= 0 &&
      bot.aiPlayerChaseCooldown <= 0;

    // 1. Moderately hunt nearby edible sharks that aren't already overcrowded by other chasers
    const huntRoll = forceSpreadSector
      ? 0
      : bot.archetype === 'hunter'
        ? 0.36
        : bot.archetype === 'scavenger'
          ? 0.24
          : 0.16;
    if (Math.random() < huntRoll) {
      const maxLocalHuntSq = 2800 * 2800;
      const edibleSharks: SharkEntity[] = [];
      for (const other of this.sharks) {
        if (other === bot || !other.alive || other.trappedTimer > 0) continue;
        if (other.spawnShieldTimer > 0 || other.ghostTimer > 0) continue;
        if (other.isPlayer && !canSeekPlayer) continue;
        if (!this.canEatShark(bot, other)) continue;
        if (distSq(bot.x, bot.y, other.x, other.y) > maxLocalHuntSq) continue;
        if (this.countBotsChasingShark(other.id, bot.id) >= MAX_BOTS_PER_SHARK_TARGET) continue;
        edibleSharks.push(other);
      }
      if (edibleSharks.length > 0) {
        edibleSharks.sort((a, b) => distSq(bot.x, bot.y, a.x, a.y) - distSq(bot.x, bot.y, b.x, b.y));
        const poolCount = Math.min(3, edibleSharks.length);
        const chosen = edibleSharks[Math.floor(Math.random() * poolCount)];
        const jitterAngle = Math.random() * Math.PI * 2;
        const jitterR = 140 + Math.random() * 240;
        const tx = chosen.x + Math.cos(jitterAngle) * jitterR;
        const ty = chosen.y + Math.sin(jitterAngle) * jitterR;
        if (Math.hypot(tx, ty) < this.arenaRadius - 650) {
          bot.aiTargetX = tx;
          bot.aiTargetY = ty;
          return;
        }
      }
    }

    // 2. Only occasionally drift toward the player's wider area if the player's region is quiet (< 3 nearby bots)
    if (!forceSpreadSector && canSeekPlayer && this.player && Math.random() < 0.1) {
      let botsNearPlayer = 0;
      for (const s of this.sharks) {
        if (!s.alive || s.isPlayer || s === bot) continue;
        if (distSq(s.x, s.y, this.player.x, this.player.y) < 1900 * 1900) {
          botsNearPlayer++;
        }
      }
      const dToPlayer = Math.hypot(this.player.x - bot.x, this.player.y - bot.y);
      if (botsNearPlayer < 3 && dToPlayer > 1800) {
        const offsetAngle = Math.random() * Math.PI * 2;
        const offsetDist = 850 + Math.random() * 1050;
        const tx = this.player.x + Math.cos(offsetAngle) * offsetDist;
        const ty = this.player.y + Math.sin(offsetAngle) * offsetDist;
        if (Math.hypot(tx, ty) < this.arenaRadius - 650) {
          bot.aiTargetX = tx;
          bot.aiTargetY = ty;
          return;
        }
      }
    }

    // 3. Pick a roaming waypoint in an underpopulated sector across the full ocean (inner, mid & outer rings)
    const roamR = Math.max(600, (this.stormRingRadius ?? this.arenaRadius) - 540);
    const sectorLoad = new Array<number>(MAP_SECTOR_COUNT).fill(0);
    for (const s of this.sharks) {
      if (!s.alive || s === bot) continue;
      sectorLoad[this.getSectorIndex(s.x, s.y)] += 1;
      if (!s.isPlayer) {
        sectorLoad[this.getSectorIndex(s.aiTargetX, s.aiTargetY)] += 0.65;
      }
    }
    const minLoad = Math.min(...sectorLoad);
    const candidateSectors: number[] = [];
    for (let sec = 0; sec < MAP_SECTOR_COUNT; sec++) {
      if (sectorLoad[sec] <= minLoad + 1.5) candidateSectors.push(sec);
    }
    if (candidateSectors.length === 0) {
      for (let sec = 0; sec < MAP_SECTOR_COUNT; sec++) candidateSectors.push(sec);
    }

    let best = this.randomArenaPos(Math.min(260, roamR * 0.16), roamR);
    let bestScore = -1e9;
    const sectorSpan = (Math.PI * 2) / MAP_SECTOR_COUNT;

    for (let attempt = 0; attempt < 10; attempt++) {
      const sec = candidateSectors[Math.floor(Math.random() * candidateSectors.length)];
      const a = -Math.PI + (sec + Math.random()) * sectorSpan;
      // Uniform area distribution across the disk so bots don't crowd the center
      const r = Math.sqrt(0.08 + Math.random() * 0.92) * roamR;
      const cand = { x: Math.cos(a) * r, y: Math.sin(a) * r };

      let nearestShark = roamR * 2;
      let nearestTarget = roamR * 2;
      for (const s of this.sharks) {
        if (!s.alive || s === bot) continue;
        const ds = Math.hypot(cand.x - s.x, cand.y - s.y);
        if (ds < nearestShark) nearestShark = ds;
        if (!s.isPlayer) {
          const dt = Math.hypot(cand.x - s.aiTargetX, cand.y - s.aiTargetY);
          if (dt < nearestTarget) nearestTarget = dt;
        }
      }

      const travelDist = Math.hypot(cand.x - bot.x, cand.y - bot.y);
      const travelBonus = travelDist > 1200 && travelDist < roamR * 1.45 ? 360 : 0;
      const score = nearestShark + nearestTarget * 0.65 + travelBonus - (sectorLoad[sec] - minLoad) * 280;
      if (score > bestScore) {
        bestScore = score;
        best = cand;
      }
    }
    bot.aiTargetX = best.x;
    bot.aiTargetY = best.y;
  }

  private updateBotAI(bot: SharkEntity, dt: number): void {
    // Always tick chase, player-chase timeout, patrol & boost-feathering timers smoothly
    if (bot.aiChaseTimer > 0) {
      bot.aiChaseTimer = Math.max(0, bot.aiChaseTimer - dt);
    }
    if (bot.aiChaseCooldown > 0) {
      bot.aiChaseCooldown = Math.max(0, bot.aiChaseCooldown - dt);
    }
    if (bot.aiPlayerChaseCooldown > 0) {
      bot.aiPlayerChaseCooldown = Math.max(0, bot.aiPlayerChaseCooldown - dt);
    }
    if (bot.aiBoostBurstTimer > 0) {
      bot.aiBoostBurstTimer = Math.max(0, bot.aiBoostBurstTimer - dt);
    }
    bot.aiPatrolTimer -= dt;
    if (bot.aiPatrolTimer <= 0) {
      if (bot.aiRoamState === 'forage') {
        bot.aiRoamState = 'patrol';
        bot.aiPatrolTimer = 5.0 + Math.random() * 4.0;
        this.pickBotPatrolTarget(bot);
      } else if (Math.random() < 0.34) {
        bot.aiRoamState = 'forage';
        bot.aiPatrolTimer = 2.4 + Math.random() * 1.8;
      } else {
        bot.aiRoamState = 'patrol';
        bot.aiPatrolTimer = 4.5 + Math.random() * 4.0;
        this.pickBotPatrolTarget(bot);
      }
    }

    // Track player chase duration — disengage after 8s if player isn't caught and switch to hunting another bot
    if (bot.aiChaseTargetId === 'player' && !bot.isBoss && this.mode !== 'duel') {
      bot.aiPlayerChaseElapsed += dt;
      if (bot.aiPlayerChaseElapsed >= PLAYER_CHASE_MAX_DURATION) {
        bot.aiChaseTargetId = null;
        bot.aiChaseTimer = 0;
        bot.aiPlayerChaseElapsed = 0;
        bot.aiPlayerChaseCooldown = 4.5 + Math.random() * 2.5;
        bot.aiDecisionTimer = 0;
        // Immediately look for another edible bot to hunt instead
        const aliveNow = this.getAliveSharkCount();
        let altBot: SharkEntity | null = null;
        let altD2 = Infinity;
        for (const other of this.sharks) {
          if (other === bot || !other.alive || other.isPlayer || other.trappedTimer > 0) continue;
          if (other.spawnShieldTimer > 0 || other.ghostTimer > 0) continue;
          if (!this.canEatShark(bot, other, aliveNow)) continue;
          const d2 = distSq(bot.x, bot.y, other.x, other.y);
          if (d2 < altD2) {
            altD2 = d2;
            altBot = other;
          }
        }
        if (altBot && altD2 < 2800 * 2800) {
          bot.aiChaseTargetId = altBot.id;
          bot.aiChaseTimer = BOT_CHASE_MAX_DURATION;
          bot.aiTargetX = altBot.x;
          bot.aiTargetY = altBot.y;
        } else {
          bot.aiRoamState = 'forage';
          bot.aiPatrolTimer = 3.5 + Math.random() * 2.5;
          if (this.player) {
            const awayAngle = Math.atan2(bot.y - this.player.y, bot.x - this.player.x) + (Math.random() - 0.5) * 1.1;
            const dist = 1100 + Math.random() * 900;
            const tx = bot.x + Math.cos(awayAngle) * dist;
            const ty = bot.y + Math.sin(awayAngle) * dist;
            const r = Math.hypot(tx, ty);
            if (r < this.arenaRadius - 550) {
              bot.aiTargetX = tx;
              bot.aiTargetY = ty;
            } else {
              const p = this.randomArenaPos(0, this.arenaRadius - 600);
              bot.aiTargetX = p.x;
              bot.aiTargetY = p.y;
            }
          }
        }
      }
    } else {
      bot.aiPlayerChaseElapsed = 0;
    }

    if (bot.trappedTimer > 0) {
      bot.aiChaseTargetId = null;
      bot.aiPlayerChaseElapsed = 0;
      bot.aiWantBoost = false;
      bot.boosting = false;
      if (bot.emoteCooldown <= 0 && Math.random() < dt * 0.45) {
        this.triggerSharkEmote(bot, Math.random() < 0.6 ? 'oops' : 'run');
      }
      return;
    }

    bot.aiDecisionTimer -= dt;
    if (bot.aiDecisionTimer > 0) {
      const burstActive = bot.aiWantBoost && bot.aiBoostBurstTimer > 0;
      bot.boosting = burstActive && bot.boostCooldown <= 0 && bot.boostEnergy > 8;
      return;
    }
    // Sharp, competitive reaction time (0.06s - 0.17s)
    bot.aiDecisionTimer = bot.aiReactionDelay * (0.85 + Math.random() * 0.3);

    let desiredAngle = bot.angle;
    let wantBoost = false;
    let dangerFound = false;
    let precisionSteer = false;

    // 1. Arena Wall & Tidal Royale Shrinking Storm Ring Avoidance
    const distFromCenter = Math.hypot(bot.x, bot.y);
    const safeLimit =
      this.mode === 'tidal' && this.stormRingRadius !== null
        ? Math.min(this.arenaRadius - 420, this.stormRingRadius - 320)
        : this.arenaRadius - 500;
    if (distFromCenter > safeLimit) {
      desiredAngle = Math.atan2(-bot.y, -bot.x) + (Math.random() - 0.5) * 0.25;
      wantBoost = this.mode === 'tidal' && this.stormRingRadius !== null && distFromCenter > this.stormRingRadius - 80;
      bot.aiChaseTargetId = null;
      bot.aiPlayerChaseElapsed = 0;
      dangerFound = true;
      precisionSteer = true;
    }

    // 1a. Leviathan Hunt Mode: Two-Phase Cooperative Squad & Boss AI
    if (!dangerFound && this.mode === 'leviathan') {
      if (bot.isBoss) {
        let nearestRaid: SharkEntity | null = null;
        let nearestD2 = 1e12;
        for (const other of this.sharks) {
          if (other === bot || !other.alive || other.isBoss) continue;
          // During initial 12s Phase 1 grace window, boss only hunts raiders who venture north out of the shallow reef
          if (this.elapsed < 12 && other.y > 1400) continue;
          const d2 = distSq(bot.x, bot.y, other.x, other.y);
          if (d2 < nearestD2) {
            nearestD2 = d2;
            nearestRaid = other;
          }
        }
        if (nearestRaid) {
          const leadSec = clamp(Math.sqrt(nearestD2) / Math.max(180, bot.speed * 1.4), 0.14, 0.55);
          const leadX = nearestRaid.x + nearestRaid.vx * leadSec;
          const leadY = nearestRaid.y + nearestRaid.vy * leadSec;
          desiredAngle = Math.atan2(leadY - bot.y, leadX - bot.x);
          wantBoost = nearestD2 < 960 * 960 && bot.boostEnergy > 24 && Math.random() < 0.62;
        } else {
          // Patrol northern & central hunting grounds waiting for raiders
          const patrolX = Math.sin(this.elapsed * 0.45) * 1600;
          const patrolY = -1200 + Math.cos(this.elapsed * 0.35) * 900;
          desiredAngle = Math.atan2(patrolY - bot.y, patrolX - bot.x);
          wantBoost = false;
        }
        bot.targetAngle = wrapAngle(desiredAngle);
        bot.aiWantBoost = wantBoost;
        if (wantBoost && bot.aiBoostBurstTimer <= 0) bot.aiBoostBurstTimer = 0.8 + Math.random() * 0.7;
        bot.boosting = wantBoost && bot.aiBoostBurstTimer > 0 && bot.boostCooldown <= 0 && bot.boostEnergy > 10;
        return;
      } else if (bot.isAlly && this.bossShark && this.bossShark.alive) {
        const boss = this.bossShark;
        const dBoss2 = distSq(bot.x, bot.y, boss.x, boss.y);

        if (bot.tier < 3) {
          // PHASE 1: Grow & Power Up! Evade the Leviathan and actively eat fish & golden schools in safe zones
          if (dBoss2 < 1450 * 1450) {
            desiredAngle = Math.atan2(bot.y - boss.y, bot.x - boss.x) + (Math.random() - 0.5) * 0.35;
            wantBoost = dBoss2 < 950 * 950 && bot.boostEnergy > 20;
            bot.targetAngle = wrapAngle(desiredAngle);
            bot.aiWantBoost = wantBoost;
            if (wantBoost && bot.aiBoostBurstTimer <= 0) bot.aiBoostBurstTimer = 0.8;
            bot.boosting = wantBoost && bot.aiBoostBurstTimer > 0 && bot.boostCooldown <= 0 && bot.boostEnergy > 10;
            return;
          }
          // Hunt nearest golden fish, diver, or fish school (preferring safe southern half)
          let bestScore = -1;
          let tx = bot.aiTargetX;
          let ty = Math.max(800, bot.aiTargetY);
          for (const gf of this.goldFish) {
            if (distSq(gf.x, gf.y, boss.x, boss.y) < 1200 * 1200) continue;
            const d2 = distSq(bot.x, bot.y, gf.x, gf.y);
            if (d2 < 1800 * 1800) {
              const sc = 700 / (Math.sqrt(d2) + 50);
              if (sc > bestScore) {
                bestScore = sc;
                tx = gf.x;
                ty = gf.y;
              }
            }
          }
          for (const dv of this.divers) {
            if (distSq(dv.x, dv.y, boss.x, boss.y) < 1200 * 1200) continue;
            const d2 = distSq(bot.x, bot.y, dv.x, dv.y);
            if (d2 < 1400 * 1400) {
              const sc = 560 / (Math.sqrt(d2) + 50);
              if (sc > bestScore) {
                bestScore = sc;
                tx = dv.x;
                ty = dv.y;
              }
            }
          }
          for (let i = 0; i < this.fish.length; i += 2) {
            const f = this.fish[i];
            if (distSq(f.x, f.y, boss.x, boss.y) < 1250 * 1250) continue;
            const d2 = distSq(bot.x, bot.y, f.x, f.y);
            if (d2 < 1100 * 1100) {
              const sc = (f.value * 4) / (Math.sqrt(d2) + 45);
              if (sc > bestScore) {
                bestScore = sc;
                tx = f.x;
                ty = f.y;
              }
            }
          }
          if (bestScore <= 0) {
            if (distSq(bot.x, bot.y, bot.aiTargetX, bot.aiTargetY) < 420 * 420 || bot.aiTargetY < 600) {
              bot.aiTargetX = (Math.random() - 0.5) * 2600;
              bot.aiTargetY = 1100 + Math.random() * 1800;
            }
            tx = bot.aiTargetX;
            ty = bot.aiTargetY;
          }
          desiredAngle = Math.atan2(ty - bot.y, tx - bot.x);
          wantBoost = bestScore > 1.2 && bot.boostEnergy > 45 && Math.random() < 0.32;
          bot.targetAngle = wrapAngle(desiredAngle);
          bot.aiWantBoost = wantBoost;
          if (wantBoost && bot.aiBoostBurstTimer <= 0) bot.aiBoostBurstTimer = 0.65;
          bot.boosting = wantBoost && bot.aiBoostBurstTimer > 0 && bot.boostCooldown <= 0 && bot.boostEnergy > 10;
          return;
        }

        // PHASE 2 (Tier 3+): Regroup near player if player is ready/alive and far, then swarm the Leviathan together!
        const player = this.player;
        const playerAlive = Boolean(player && player.alive);
        const playerDistToBoss = playerAlive && player ? Math.hypot(player.x - boss.x, player.y - boss.y) : 9999;
        const allyDistToPlayer = playerAlive && player ? Math.hypot(bot.x - player.x, bot.y - player.y) : 9999;

        if (playerAlive && player && player.tier < 3 && allyDistToPlayer > 780 && playerDistToBoss > 1600) {
          // Regroup near the player while they finish growing so the squad attacks together
          const formAngle = bot.aiWanderPhase + this.elapsed * 0.4;
          const rx = player.x + Math.cos(formAngle) * 340;
          const ry = player.y + Math.sin(formAngle) * 340;
          desiredAngle = Math.atan2(ry - bot.y, rx - bot.x);
          wantBoost = allyDistToPlayer > 1400 && bot.boostEnergy > 40;
        } else {
          // Coordinated swarm attack on the Leviathan's flanks!
          const flankOffsetAngle = boss.angle + Math.PI + Math.sin(this.elapsed * 1.6 + bot.aiWanderPhase) * 0.95;
          const flankX = boss.x + Math.cos(flankOffsetAngle) * (boss.radius * 1.35);
          const flankY = boss.y + Math.sin(flankOffsetAngle) * (boss.radius * 1.35);
          desiredAngle = Math.atan2(flankY - bot.y, flankX - bot.x);
          wantBoost = dBoss2 < 950 * 950 && bot.boostEnergy > 20 && Math.random() < 0.7;
        }
        bot.targetAngle = wrapAngle(desiredAngle);
        bot.aiWantBoost = wantBoost;
        if (wantBoost && bot.aiBoostBurstTimer <= 0) bot.aiBoostBurstTimer = 0.75 + Math.random() * 0.6;
        bot.boosting = wantBoost && bot.aiBoostBurstTimer > 0 && bot.boostCooldown <= 0 && bot.boostEnergy > 10;
        return;
      }
    }

    // 1b. Proactive Water Storm Avoidance (pro bots weave cleanly around storms)
    if (!dangerFound && bot.stormImmunityTimer <= 0) {
      for (const st of this.waterStorms) {
        const d2 = distSq(bot.x, bot.y, st.x, st.y);
        const avoidR = st.radius + bot.radius + 115;
        if (d2 < avoidR * avoidR && Math.random() < 0.88) {
          desiredAngle = Math.atan2(bot.y - st.y, bot.x - st.x) + (Math.random() - 0.5) * 0.35;
          dangerFound = true;
          precisionSteer = true;
          break;
        }
      }
    }

    // 1c. Proactive Jellyfish Avoidance
    if (!dangerFound && bot.jellyImmunityTimer <= 0) {
      for (const jf of this.jellyfish) {
        const d2 = distSq(bot.x, bot.y, jf.x, jf.y);
        const avoidR = jf.radius + bot.radius + 95;
        if (d2 < avoidR * avoidR && Math.random() < 0.9) {
          desiredAngle = Math.atan2(bot.y - jf.y, bot.x - jf.x) + (Math.random() - 0.5) * 0.3;
          dangerFound = true;
          precisionSteer = true;
          break;
        }
      }
    }

    // 2. Pro Multi-Threat Evasion & Local Prey Detection (with target contention caps so bots don't dogpile)
    const nightmareMult = this.mode === 'nightmare' ? 1.28 : 1.0;
    const detectPreyRadius = (bot.archetype === 'hunter' ? 1680 : 1320) * (0.94 + bot.aiAggression * 0.22) * nightmareMult;
    const leashRadius = (bot.archetype === 'hunter' ? 2150 : 1780) * nightmareMult;
    const baseThreatRange = bot.archetype === 'survivor' ? 760 : 620;
    let nearestThreat: SharkEntity | null = null;
    let nearestThreatD2 = Infinity;
    let evadeVecX = 0;
    let evadeVecY = 0;
    let threatCount = 0;
    let nearestPrey: SharkEntity | null = null;
    let nearestPreyD2 = detectPreyRadius * detectPreyRadius;

    // Anti-clumping separation accumulator from nearby sharks
    let sepVecX = 0;
    let sepVecY = 0;
    let nearbyCrowdCount = 0;

    const aliveCount = this.getAliveSharkCount();
    for (const other of this.sharks) {
      if (other === bot || !other.alive || other.trappedTimer > 0) continue;
      const d2 = distSq(bot.x, bot.y, other.x, other.y);
      const threatRange = baseThreatRange + other.radius;

      // Track nearby crowd density for anti-clumping separation
      const sepRange = Math.max(540, (bot.radius + other.radius) * 4.8);
      if (d2 < sepRange * sepRange) {
        const d = Math.sqrt(d2) || 1;
        const falloff = 1 - d / sepRange;
        const weight = falloff * falloff;
        sepVecX += ((bot.x - other.x) / d) * weight;
        sepVecY += ((bot.y - other.y) / d) * weight;
      }
      if (d2 < 780 * 780) {
        nearbyCrowdCount++;
      }

      if (this.canEatShark(other, bot, aliveCount) && d2 < threatRange * threatRange) {
        const d = Math.sqrt(d2) || 1;
        // Predict slightly where the threat is lunging so bot dodges perpendicular/away cleanly
        const predTx = other.x + other.vx * 0.22;
        const predTy = other.y + other.vy * 0.22;
        const dx = bot.x - predTx;
        const dy = bot.y - predTy;
        const pd = Math.hypot(dx, dy) || 1;
        const weight = 1 / Math.max(80, d - other.radius);
        evadeVecX += (dx / pd) * weight;
        evadeVecY += (dy / pd) * weight;
        threatCount++;
        if (d2 < nearestThreatD2) {
          nearestThreatD2 = d2;
          nearestThreat = other;
        }
      } else if (
        this.canEatShark(bot, other, aliveCount) &&
        other.spawnShieldTimer <= 0 &&
        other.ghostTimer <= 0 &&
        !(other.isPlayer && bot.aiPlayerChaseCooldown > 0) &&
        d2 < nearestPreyD2 &&
        this.countBotsChasingShark(other.id, bot.id) < MAX_BOTS_PER_SHARK_TARGET
      ) {
        nearestPreyD2 = d2;
        nearestPrey = other;
      }
    }

    // Clear per-decision claim maps before deciding this tick's objective
    this.clearBotTargets(bot.id);

    let activeChaseTarget: SharkEntity | null = null;
    let isForagingFood = false;

    if (!dangerFound && nearestThreat && threatCount > 0) {
      // Blend inward wall-safety vector when dodging near the boundary so pro bots curve around threats instead of cornering themselves
      if (distFromCenter > this.arenaRadius * 0.72) {
        const wallPush = ((distFromCenter - this.arenaRadius * 0.72) / (this.arenaRadius * 0.28)) * 0.008;
        evadeVecX += (-bot.x / (distFromCenter || 1)) * wallPush;
        evadeVecY += (-bot.y / (distFromCenter || 1)) * wallPush;
      }
      const away = Math.atan2(evadeVecY, evadeVecX);
      const juke = Math.sin(this.elapsed * 3.8 + bot.aiWanderPhase) * 0.32;
      desiredAngle = away + juke;
      const boostEvadeDist = (bot.archetype === 'survivor' ? 460 : 410) + nearestThreat.radius;
      const facingEscape = Math.abs(wrapAngle(desiredAngle - bot.angle)) < 1.1;
      wantBoost = nearestThreatD2 < boostEvadeDist * boostEvadeDist && facingEscape && bot.boostEnergy > 16;
      bot.aiChaseTargetId = null;
      bot.aiPlayerChaseElapsed = 0;
      dangerFound = true;
      precisionSteer = true;
      // Contextual bot emote when fleeing a giant shark!
      if (
        bot.emoteCooldown <= 0 &&
        nearestThreatD2 < (340 + nearestThreat.radius) ** 2 &&
        Math.random() < 0.24
      ) {
        this.triggerSharkEmote(bot, Math.random() < 0.72 ? 'run' : 'oops');
      }
    }

    if (!dangerFound) {
      // Validate ongoing chase (active pursuit on player up to PLAYER_CHASE_MAX_DURATION and persistent hunts on smaller bots)
      if (bot.aiChaseTargetId) {
        const candidate = this.sharks.find((s) => s.id === bot.aiChaseTargetId) ?? null;
        const overcrowded =
          candidate !== null &&
          this.countBotsChasingShark(candidate.id, bot.id) >= MAX_BOTS_PER_SHARK_TARGET &&
          distSq(bot.x, bot.y, candidate.x, candidate.y) > 420 * 420;
        const stillValid =
          candidate !== null &&
          candidate.alive &&
          candidate.trappedTimer <= 0 &&
          candidate.spawnShieldTimer <= 0 &&
          candidate.ghostTimer <= 0 &&
          !overcrowded &&
          this.canEatShark(bot, candidate, aliveCount) &&
          distSq(bot.x, bot.y, candidate.x, candidate.y) < leashRadius * leashRadius;

        if (candidate?.isPlayer) {
          if (stillValid && bot.aiPlayerChaseElapsed < PLAYER_CHASE_MAX_DURATION && bot.aiPlayerChaseCooldown <= 0) {
            activeChaseTarget = candidate;
          } else {
            // Player escaped leash, gained shield/size, overcrowded, or timed out — disengage & go on brief player cooldown
            bot.aiChaseTargetId = null;
            bot.aiChaseTimer = 0;
            bot.aiPlayerChaseElapsed = 0;
            bot.aiPlayerChaseCooldown = Math.max(bot.aiPlayerChaseCooldown, 2.2 + Math.random() * 1.8);
          }
        } else {
          const loseInterestChance = bot.archetype === 'hunter' ? 0.004 : 0.008;
          if (stillValid && bot.aiChaseTimer > 0 && Math.random() > loseInterestChance) {
            activeChaseTarget = candidate;
          } else {
            bot.aiChaseTargetId = null;
            bot.aiChaseTimer = 0;
            bot.aiChaseCooldown = 0.35 + Math.random() * 0.55;
          }
        }
      }

      // Opportunistically switch onto a much closer unclaimed edible target right in front of the bot
      if (
        activeChaseTarget &&
        nearestPrey &&
        nearestPrey.id !== activeChaseTarget.id &&
        distSq(bot.x, bot.y, nearestPrey.x, nearestPrey.y) <
          distSq(bot.x, bot.y, activeChaseTarget.x, activeChaseTarget.y) * 0.5
      ) {
        bot.aiChaseTargetId = nearestPrey.id;
        bot.aiPlayerChaseElapsed = 0;
        bot.aiChaseTimer = nearestPrey.isPlayer ? PLAYER_CHASE_MAX_DURATION : BOT_CHASE_MAX_DURATION;
        activeChaseTarget = nearestPrey;
      }

      // Start hunting nearby smaller sharks (capped at MAX_BOTS_PER_SHARK_TARGET chasers per target)
      if (!activeChaseTarget && bot.aiChaseCooldown <= 0 && nearestPrey) {
        const isTargetingPlayer = nearestPrey.isPlayer;
        const engageChance = isTargetingPlayer
          ? bot.archetype === 'hunter'
            ? 0.92
            : 0.82
          : bot.archetype === 'hunter'
            ? 0.96
            : 0.88;

        if (Math.random() < engageChance) {
          bot.aiChaseTargetId = nearestPrey.id;
          bot.aiPlayerChaseElapsed = 0;
          bot.aiChaseTimer = isTargetingPlayer ? PLAYER_CHASE_MAX_DURATION : BOT_CHASE_MAX_DURATION;
          activeChaseTarget = nearestPrey;
          // Occasional cheeky emote when starting a lunge on prey
          if (bot.emoteCooldown <= 0 && Math.random() < 0.16) {
            this.triggerSharkEmote(bot, Math.random() < 0.55 ? 'chomp' : 'hehe');
          }
        } else {
          bot.aiChaseCooldown = 0.35 + Math.random() * 0.55;
        }
      }

      // 3. Special Fish, Golden Treasure Chest & Power-Up Orb Contest
      const isDuelRival = this.mode === 'duel' && !bot.isPlayer;
      let nearestSpecial: SpecialFishEntity | null = null;
      const specialRange = isDuelRival ? 2350 : 1650;
      let nearestSpecialD2 = specialRange * specialRange;
      for (const sf of this.specialFishes) {
        const sd2 = distSq(bot.x, bot.y, sf.x, sf.y);
        if (sd2 < nearestSpecialD2 && (isDuelRival || this.countBotsTargetingSpecial(sf.id, bot.id) < MAX_BOTS_PER_SPECIAL_TARGET)) {
          nearestSpecialD2 = sd2;
          nearestSpecial = sf;
        }
      }

      let nearestChest: TreasureChestEntity | null = null;
      const chestRange = isDuelRival ? 2450 : 1150;
      let nearestChestD2 = chestRange * chestRange;
      for (const ch of this.treasureChests) {
        const cd2 = distSq(bot.x, bot.y, ch.x, ch.y);
        if (cd2 < nearestChestD2) {
          nearestChestD2 = cd2;
          nearestChest = ch;
        }
      }

      let nearestPowerUp: PowerUpEntity | null = null;
      const powerUpRange = isDuelRival ? 1450 : 850;
      let nearestPowerUpD2 = powerUpRange * powerUpRange;
      for (const pu of this.powerUps) {
        const pd2 = distSq(bot.x, bot.y, pu.x, pu.y);
        if (pd2 < nearestPowerUpD2 && (isDuelRival || this.countBotsTargetingPowerUp(pu.id, bot.id) < MAX_BOTS_PER_POWERUP_TARGET)) {
          nearestPowerUpD2 = pd2;
          nearestPowerUp = pu;
        }
      }

      if (nearestSpecial) {
        this.botSpecialTargets.set(bot.id, nearestSpecial.id);
        const specDist = Math.sqrt(nearestSpecialD2);
        const leadSec = clamp(specDist / Math.max(180, bot.speed * 1.45), 0.12, 0.65);
        const leadX = nearestSpecial.x + Math.cos(nearestSpecial.angle) * nearestSpecial.speed * leadSec;
        const leadY = nearestSpecial.y + Math.sin(nearestSpecial.angle) * nearestSpecial.speed * leadSec;
        desiredAngle = Math.atan2(leadY - bot.y, leadX - bot.x);
        const aligned = Math.abs(wrapAngle(desiredAngle - bot.angle)) < 0.85;
        wantBoost =
          aligned &&
          bot.boostEnergy > (isDuelRival ? 16 : 18) &&
          (isDuelRival || Math.random() < 0.78 + bot.aiBoostHabit * 0.2);
        precisionSteer = true;
      } else if (
        nearestChest &&
        (!activeChaseTarget ||
          (isDuelRival ? nearestChestD2 < 1100 * 1100 : nearestChestD2 < 520 * 520))
      ) {
        desiredAngle = Math.atan2(nearestChest.y - bot.y, nearestChest.x - bot.x);
        const aligned = Math.abs(wrapAngle(desiredAngle - bot.angle)) < 0.72;
        wantBoost =
          aligned &&
          bot.boostEnergy > (isDuelRival ? 22 : 34) &&
          (isDuelRival ? nearestChestD2 > 140 * 140 : nearestChestD2 < 820 * 820 && Math.random() < 0.65);
        precisionSteer = true;
      } else if (
        nearestPowerUp &&
        (!activeChaseTarget || nearestPowerUpD2 < (isDuelRival ? 780 * 780 : 460 * 460))
      ) {
        this.botPowerUpTargets.set(bot.id, nearestPowerUp.id);
        desiredAngle = Math.atan2(nearestPowerUp.y - bot.y, nearestPowerUp.x - bot.x);
        const aligned = Math.abs(wrapAngle(desiredAngle - bot.angle)) < 0.8;
        wantBoost =
          aligned &&
          nearestPowerUpD2 < (isDuelRival ? 1150 * 1150 : 650 * 650) &&
          bot.boostEnergy > (isDuelRival ? 24 : 30) &&
          (isDuelRival || Math.random() < 0.55);
        precisionSteer = true;
      } else if (activeChaseTarget) {
        // Pro distance-proportional predictive intercept steering (cuts off fleeing prey along the chord!)
        const chaseD2 = distSq(bot.x, bot.y, activeChaseTarget.x, activeChaseTarget.y);
        const chaseDist = Math.sqrt(chaseD2);
        const leadSec = clamp(chaseDist / Math.max(160, bot.speed * 1.45), 0.12, 0.72);
        const predX = activeChaseTarget.x + activeChaseTarget.vx * leadSec;
        const predY = activeChaseTarget.y + activeChaseTarget.vy * leadSec;
        desiredAngle = Math.atan2(predY - bot.y, predX - bot.x);
        const strikeBoostRange = isDuelRival ? 1080 : activeChaseTarget.isPlayer ? 820 : 960;
        const aligned = Math.abs(wrapAngle(desiredAngle - bot.angle)) < 0.75;
        wantBoost =
          aligned &&
          chaseD2 < strikeBoostRange * strikeBoostRange &&
          bot.boostEnergy > (isDuelRival ? 14 : 18) &&
          (isDuelRival || Math.random() < (activeChaseTarget.isPlayer ? 0.58 : 0.68) + bot.aiBoostHabit * 0.22);
        precisionSteer = true;
      } else {
        // If 3+ other sharks are already crowded nearby, peel away to a fresh uncrowded sector!
        if (!isDuelRival && nearbyCrowdCount >= 3) {
          this.pickBotPatrolTarget(bot, true);
          bot.aiRoamState = 'patrol';
          bot.aiPatrolTimer = 4.5 + Math.random() * 3.5;
          desiredAngle = Math.atan2(bot.aiTargetY - bot.y, bot.aiTargetX - bot.x);
          wantBoost = false;
        } else {
          // Fast skilled foraging: prioritize unclaimed fish clusters, gold fish, divers, and dropped loot
          const isPatrolling = !isDuelRival && bot.aiRoamState === 'patrol';
          let bestScore = -1;
          let bx = bot.aiTargetX;
          let by = bot.aiTargetY;
          const diverSearchSq = isDuelRival ? 1850 * 1850 : isPatrolling ? 640 * 640 : 1120 * 1120;
          const goldSearchSq = isDuelRival ? 1900 * 1900 : isPatrolling ? 640 * 640 : 1100 * 1100;
          const lootSearchSq = isDuelRival ? 1350 * 1350 : isPatrolling ? 500 * 500 : 900 * 900;
          const fishSearchSq = isDuelRival ? 1500 * 1500 : isPatrolling ? 600 * 600 : 1020 * 1020;

          for (let i = 0; i < this.divers.length; i++) {
            const dv = this.divers[i];
            const d2 = distSq(bot.x, bot.y, dv.x, dv.y);
            if (d2 < diverSearchSq && (isDuelRival || this.countBotsNearFoodSpot(dv.x, dv.y, bot.id) < MAX_BOTS_PER_FOOD_CLUSTER)) {
              const sc = (130 * (isDuelRival ? 8.6 : 6.5)) / (Math.sqrt(d2) + 45);
              if (sc > bestScore) {
                bestScore = sc;
                bx = dv.x + Math.cos(dv.angle) * dv.speed * 0.2;
                by = dv.y + Math.sin(dv.angle) * dv.speed * 0.2;
              }
            }
          }

          for (let i = 0; i < this.goldFish.length; i++) {
            const gf = this.goldFish[i];
            const d2 = distSq(bot.x, bot.y, gf.x, gf.y);
            if (d2 < goldSearchSq && (isDuelRival || this.countBotsNearFoodSpot(gf.x, gf.y, bot.id) < MAX_BOTS_PER_FOOD_CLUSTER)) {
              const sc = (gf.value * (isDuelRival ? 9.6 : 7.2)) / (Math.sqrt(d2) + 45);
              if (sc > bestScore) {
                bestScore = sc;
                bx = gf.x + Math.cos(gf.angle) * gf.speed * 0.2;
                by = gf.y + Math.sin(gf.angle) * gf.speed * 0.2;
              }
            }
          }

          for (let i = 0; i < this.loot.length; i++) {
            const l = this.loot[i];
            const d2 = distSq(bot.x, bot.y, l.x, l.y);
            if (d2 < lootSearchSq && (isDuelRival || this.countBotsNearFoodSpot(l.x, l.y, bot.id) < MAX_BOTS_PER_FOOD_CLUSTER)) {
              const weight = l.kind === 'sushi' || l.kind === 'coin' || l.kind === 'starfish' ? 8.8 : 1.4;
              const sc = (l.value * weight) / (Math.sqrt(d2) + 40);
              if (sc > bestScore) {
                bestScore = sc;
                bx = l.x;
                by = l.y;
              }
            }
          }

          // Collect nearby fish within search range and score dense unclaimed clusters so bots spread out across schools
          const nearbyFish: FishEntity[] = [];
          for (let i = 0; i < this.fish.length; i++) {
            const f = this.fish[i];
            if (distSq(bot.x, bot.y, f.x, f.y) < fishSearchSq) {
              nearbyFish.push(f);
            }
          }
          for (let i = 0; i < nearbyFish.length; i++) {
            const f = nearbyFish[i];
            let clusterValue = f.value;
            let sumX = f.x;
            let sumY = f.y;
            let neighbors = 1;
            for (let j = 0; j < nearbyFish.length; j++) {
              if (i === j) continue;
              const nf = nearbyFish[j];
              if (distSq(f.x, f.y, nf.x, nf.y) < 190 * 190) {
                clusterValue += nf.value * 0.72;
                sumX += nf.x;
                sumY += nf.y;
                neighbors++;
              }
            }
            const cx = sumX / neighbors;
            const cy = sumY / neighbors;
            if (!isDuelRival && this.countBotsNearFoodSpot(cx, cy, bot.id) >= MAX_BOTS_PER_FOOD_CLUSTER) continue;
            const d = Math.hypot(cx - bot.x, cy - bot.y);
            // Slight forward-heading preference so bots sweep smoothly through schools without jerky U-turns
            const angleDiff = Math.abs(wrapAngle(Math.atan2(cy - bot.y, cx - bot.x) - bot.angle));
            const headingBonus = angleDiff < 0.9 ? 1.25 : 1.0;
            const sc = ((clusterValue * (isDuelRival ? 4.3 : 3.1)) / (d + 38)) * headingBonus;
            if (sc > bestScore) {
              bestScore = sc;
              bx = cx;
              by = cy;
            }
          }

          if (bestScore > 0) {
            isForagingFood = true;
            this.botFoodSpots.set(bot.id, { x: bx, y: by });
            desiredAngle = Math.atan2(by - bot.y, bx - bot.x);
            const aligned = Math.abs(wrapAngle(desiredAngle - bot.angle)) < 0.65;
            if (isDuelRival) {
              // Smart feathered boost bursts when racing to high-value food or dense fish clusters (reserving ~24% stamina)
              const distToFood = Math.hypot(bx - bot.x, by - bot.y);
              wantBoost =
                aligned &&
                bestScore > 0.85 &&
                distToFood > 150 &&
                bot.boostEnergy > 24 &&
                Math.random() < 0.78;
            } else {
              wantBoost =
                aligned &&
                bestScore > 1.25 &&
                bot.boostEnergy > 36 &&
                Math.random() < (bot.archetype === 'scavenger' ? 0.52 : 0.32) * bot.aiBoostHabit;
            }
            precisionSteer = true;
          } else {
            // Actively roam across underpopulated sectors of the entire ocean
            const targetD2 = distSq(bot.x, bot.y, bot.aiTargetX, bot.aiTargetY);
            if (targetD2 < 380 * 380) {
              this.pickBotPatrolTarget(bot);
              bot.aiPatrolTimer = 5.5 + Math.random() * 4.5;
            }
            desiredAngle = Math.atan2(bot.aiTargetY - bot.y, bot.aiTargetX - bot.x);
            // Occasional cruise boost when traversing long distances across the ocean
            wantBoost =
              targetD2 > (isDuelRival ? 900 * 900 : 1300 * 1300) &&
              bot.boostEnergy > (isDuelRival ? 42 : 60) &&
              Math.random() < (isDuelRival ? 0.55 : 0.24) * bot.aiBoostHabit;
          }
        }

        // Subtle social emote when swimming near another shark peacefully
        if (bot.emoteCooldown <= 0 && nearestPrey && nearestPreyD2 < 360 * 360 && Math.random() < 0.04) {
          this.triggerSharkEmote(bot, Math.random() < 0.5 ? 'gg' : 'hehe');
        }
      }

      // Gentle anti-clumping separation steering so roaming/foraging bots naturally peel apart instead of schooling
      const sepMag = Math.hypot(sepVecX, sepVecY);
      if (sepMag > 0.02) {
        const lockedCloseChase =
          activeChaseTarget !== null && distSq(bot.x, bot.y, activeChaseTarget.x, activeChaseTarget.y) < 460 * 460;
        if (!lockedCloseChase) {
          const sepWeight = activeChaseTarget
            ? 0.28
            : isForagingFood
              ? 0.72
              : nearbyCrowdCount >= 2
                ? 1.55
                : 1.05;
          let bx = Math.cos(desiredAngle) + (sepVecX / sepMag) * Math.min(1.6, sepMag * sepWeight);
          let by = Math.sin(desiredAngle) + (sepVecY / sepMag) * Math.min(1.6, sepMag * sepWeight);
          // Prevent separation force from pushing bots into the outer danger wall
          if (distFromCenter > safeLimit - 280) {
            bx += (-bot.x / (distFromCenter || 1)) * 0.75;
            by += (-bot.y / (distFromCenter || 1)) * 0.75;
          }
          if (bx * bx + by * by > 0.001) {
            desiredAngle = Math.atan2(by, bx);
          }
        }
      }
    }

    // Crisp steering during hunts/evasion; subtle organic weave while roaming
    const weaveAmp = precisionSteer ? 0.035 : 0.075;
    const microWeave = Math.sin(this.elapsed * 2.3 + bot.aiWanderPhase) * weaveAmp;
    bot.targetAngle = wrapAngle(desiredAngle + microWeave);
    bot.aiWantBoost = wantBoost;
    if (wantBoost && bot.aiBoostBurstTimer <= 0) {
      // Feather boost in snappy bursts like a skilled player
      bot.aiBoostBurstTimer = this.mode === 'duel' ? 0.55 + Math.random() * 0.65 : 0.65 + Math.random() * 0.9;
    } else if (!wantBoost) {
      bot.aiBoostBurstTimer = 0;
    }
    bot.boosting = wantBoost && bot.aiBoostBurstTimer > 0 && bot.boostCooldown <= 0 && bot.boostEnergy > 8;
  }

  private updateFish(dt: number): void {
    // Prey fish swim in the ocean and flee from sharks; they NEVER eat or harm sharks
    for (const f of this.fish) {
      f.swimPhase += dt * (f.tiny ? 11 : 9);
      f.turnTimer -= dt;
      if (f.turnTimer <= 0) {
        f.turnTimer = 1.2 + Math.random() * 2.4;
        f.angle = wrapAngle(f.angle + (Math.random() - 0.5) * 1.4);
      }

      // Pull fish toward sharks with Mega Magnet, player's Food Magnet, or the competitive 1v1 Duel rival; otherwise scatter gently
      let pulled = false;
      for (let i = 0; i < this.sharks.length; i++) {
        const s = this.sharks[i];
        if (!s.alive) continue;
        const isDuelRival = !s.isPlayer && this.mode === 'duel';
        const foodMagMult = s.isPlayer
          ? (1 + this.playerSharkUpgrades.foodMagnet * 0.08) * (1 + this.playerMagnetUpgradeLevel * 0.1)
          : 1;
        const pullRadius =
          (s.magnetTimer > 0 ? s.radius + 760 : s.isPlayer ? s.radius + 95 : isDuelRival ? s.radius + 90 : 0) *
          foodMagMult;
        const d2 = distSq(f.x, f.y, s.x, s.y);
        if (pullRadius > 0 && d2 < pullRadius * pullRadius) {
          const d = Math.sqrt(d2) || 1;
          const pullSpd = s.magnetTimer > 0 ? 920 : isDuelRival ? 340 : 320 * foodMagMult;
          f.x += ((s.x - f.x) / d) * pullSpd * dt;
          f.y += ((s.y - f.y) / d) * pullSpd * dt;
          pulled = true;
          break;
        }
        if (d2 < 190 * 190) {
          const away = Math.atan2(f.y - s.y, f.x - s.x);
          f.angle = wrapAngle(f.angle + wrapAngle(away - f.angle) * Math.min(1, dt * 6));
          break;
        }
      }

      if (!pulled) {
        f.x += Math.cos(f.angle) * f.speed * dt;
        f.y += Math.sin(f.angle) * f.speed * dt;
      }

      const d = Math.hypot(f.x, f.y);
      if (d > this.arenaRadius - 180) {
        f.angle = Math.atan2(-f.y, -f.x);
      }
    }
  }

  private updateJellyfish(dt: number): void {
    for (const jf of this.jellyfish) {
      jf.pulsePhase += dt * 3.2;
      jf.driftTimer -= dt;
      if (jf.driftTimer <= 0) {
        jf.driftTimer = 2.4 + Math.random() * 3.2;
        const a = Math.random() * Math.PI * 2;
        const spd = 20 + Math.random() * 24;
        jf.vx = Math.cos(a) * spd;
        jf.vy = Math.sin(a) * spd;
      }

      const pulseMult = 0.7 + Math.max(0, Math.sin(jf.pulsePhase)) * 0.7;
      jf.x += jf.vx * pulseMult * dt;
      jf.y += jf.vy * pulseMult * dt;

      const d = Math.hypot(jf.x, jf.y);
      if (d > this.arenaRadius - 320) {
        const inward = Math.atan2(-jf.y, -jf.x);
        const spd = Math.hypot(jf.vx, jf.vy) || 26;
        jf.vx = Math.cos(inward) * spd;
        jf.vy = Math.sin(inward) * spd;
      }
    }
  }

  private updateDivers(dt: number): void {
    for (const dv of this.divers) {
      dv.swimPhase += dt * 5.8;
      dv.bubbleTimer -= dt;
      dv.turnTimer -= dt;
      if (dv.turnTimer <= 0) {
        dv.turnTimer = 1.6 + Math.random() * 2.6;
        dv.angle = wrapAngle(dv.angle + (Math.random() - 0.5) * 1.2);
      }

      // Divers try to swim away slightly when a shark gets close
      for (let i = 0; i < this.sharks.length; i++) {
        const s = this.sharks[i];
        if (!s.alive) continue;
        const d2 = distSq(dv.x, dv.y, s.x, s.y);
        if (d2 < 260 * 260) {
          const away = Math.atan2(dv.y - s.y, dv.x - s.x);
          dv.angle = wrapAngle(dv.angle + wrapAngle(away - dv.angle) * Math.min(1, dt * 4.2));
          break;
        }
      }

      dv.x += Math.cos(dv.angle) * dv.speed * dt;
      dv.y += Math.sin(dv.angle) * dv.speed * dt;

      const d = Math.hypot(dv.x, dv.y);
      if (d > this.arenaRadius - 280) {
        dv.angle = Math.atan2(-dv.y, -dv.x);
      }
    }
  }

  private updateSpecialFish(dt: number): void {
    if (this.specialFishes.length === 0) {
      this.specialSpawnTimer -= dt;
      if (this.specialSpawnTimer <= 0) {
        this.spawnSpecialFishBatch();
      }
      return;
    }

    for (let i = this.specialFishes.length - 1; i >= 0; i--) {
      const sf = this.specialFishes[i];
      sf.timeLeft -= dt;
      sf.swimPhase += dt * 13;
      sf.turnTimer -= dt;
      if (sf.turnTimer <= 0) {
        sf.turnTimer = 1.4 + Math.random() * 1.6;
        sf.angle = wrapAngle(sf.angle + (Math.random() - 0.5) * 1.6);
      }

      // Flee slightly from very close sharks so it's exciting to chase
      for (const s of this.sharks) {
        if (!s.alive) continue;
        const d2 = distSq(sf.x, sf.y, s.x, s.y);
        if (d2 < 320 * 320) {
          const away = Math.atan2(sf.y - s.y, sf.x - s.x);
          sf.angle = wrapAngle(sf.angle + wrapAngle(away - sf.angle) * Math.min(1, dt * 3.8));
          break;
        }
      }

      sf.x += Math.cos(sf.angle) * sf.speed * dt;
      sf.y += Math.sin(sf.angle) * sf.speed * dt;

      const d = Math.hypot(sf.x, sf.y);
      if (d > this.arenaRadius - 420) {
        sf.angle = Math.atan2(-sf.y, -sf.x);
      }

      if (sf.timeLeft <= 0) {
        this.specialFishes.splice(i, 1);
      }
    }

    if (this.specialFishes.length === 0) {
      // Periodically respawn a fresh batch of 3 special fish later (not always active)
      this.specialSpawnTimer = this.mode === 'frenzy' ? 14 + Math.random() * 8 : 34 + Math.random() * 20;
    }
  }

  private spawnSpecialFishBatch(): void {
    const kinds: Array<{ kind: SpecialFishKind; name: string }> = [
      { kind: 'golden_tuna', name: 'GOLDEN SPECIAL FISH' },
      { kind: 'rainbow_swordfish', name: 'RAINBOW SWORDFISH' },
      { kind: 'electric_manta', name: 'ELECTRIC MANTA RAY' },
    ];
    // Spawn 3 special fish in 3 distinct random places across the arena (no warning banner!)
    for (let i = 0; i < 3; i++) {
      const pick = kinds[i % kinds.length];
      let pos = this.randomArenaPos(320, this.arenaRadius - 600);
      // Try to keep the 3 special fish spread out in random places
      for (let attempt = 0; attempt < 6; attempt++) {
        const candidate = this.randomArenaPos(320, this.arenaRadius - 600);
        const farEnough = this.specialFishes.every((other) => distSq(candidate.x, candidate.y, other.x, other.y) > 900 * 900);
        if (farEnough) {
          pos = candidate;
          break;
        }
      }

      this.specialFishes.push({
        id: this.nextId++,
        kind: pick.kind,
        name: pick.name,
        x: pos.x,
        y: pos.y,
        angle: Math.random() * Math.PI * 2,
        speed: 200,
        radius: 38,
        timeLeft: 30,
        maxTime: 30,
        turnTimer: 1.5,
        swimPhase: Math.random() * Math.PI * 2,
      });
    }
  }

  private updateGoldFish(dt: number): void {
    this.goldFishSpawnTimer -= dt;
    if (this.goldFishSpawnTimer <= 0) {
      this.goldFishSpawnTimer = this.mode === 'frenzy' ? 1.1 + Math.random() * 0.7 : 6.5 + Math.random() * 4.5;
      if (this.goldFish.length < this.maxGoldFishCount) {
        this.spawnGoldFish(Math.random() < (this.mode === 'frenzy' ? 0.65 : 0.45));
      }
    }

    for (let i = this.goldFish.length - 1; i >= 0; i--) {
      const gf = this.goldFish[i];
      gf.life += dt;
      if (gf.life >= gf.maxLife) {
        this.goldFish.splice(i, 1);
        continue;
      }

      gf.swimPhase += dt * 11;
      gf.turnTimer -= dt;
      if (gf.turnTimer <= 0) {
        gf.turnTimer = 1.1 + Math.random() * 1.8;
        gf.angle = wrapAngle(gf.angle + (Math.random() - 0.5) * 1.5);
      }

      // Mega Magnet pulls Gold Fish strongly; otherwise they dart away slightly from very close sharks
      let pulled = false;
      for (let j = 0; j < this.sharks.length; j++) {
        const s = this.sharks[j];
        if (!s.alive) continue;
        const d2 = distSq(gf.x, gf.y, s.x, s.y);
        if (s.magnetTimer > 0) {
          const foodMagMult = s.isPlayer
          ? (1 + this.playerSharkUpgrades.foodMagnet * 0.08) * (1 + this.playerMagnetUpgradeLevel * 0.1)
          : 1;
          const pullR = (s.radius + 640) * foodMagMult;
          if (d2 < pullR * pullR) {
            const d = Math.sqrt(d2) || 1;
            gf.x += ((s.x - gf.x) / d) * 760 * dt;
            gf.y += ((s.y - gf.y) / d) * 760 * dt;
            pulled = true;
            break;
          }
        }
        if (d2 < 240 * 240) {
          const away = Math.atan2(gf.y - s.y, gf.x - s.x);
          gf.angle = wrapAngle(gf.angle + wrapAngle(away - gf.angle) * Math.min(1, dt * 4.2));
          break;
        }
      }

      if (!pulled) {
        gf.x += Math.cos(gf.angle) * gf.speed * dt;
        gf.y += Math.sin(gf.angle) * gf.speed * dt;
      }

      const d = Math.hypot(gf.x, gf.y);
      if (d > this.arenaRadius - 260) {
        gf.angle = Math.atan2(-gf.y, -gf.x);
      }
    }
  }

  private spawnGoldFish(nearPlayer: boolean): void {
    let pos = this.randomArenaPos(260, this.arenaRadius - 420);
    if (nearPlayer && this.player && this.player.alive) {
      const a = Math.random() * Math.PI * 2;
      const r = 380 + Math.random() * 520;
      const tx = this.player.x + Math.cos(a) * r;
      const ty = this.player.y + Math.sin(a) * r;
      if (Math.hypot(tx, ty) < this.arenaRadius - 380) {
        pos = { x: tx, y: ty };
      }
    }

    this.goldFish.push({
      id: this.nextId++,
      x: pos.x,
      y: pos.y,
      angle: Math.random() * Math.PI * 2,
      speed: 118 + Math.random() * 28,
      turnTimer: 1.2 + Math.random() * 1.8,
      radius: 23,
      value: 95, // ~5x a regular fish for a big growth surge!
      coinValue: 15,
      swimPhase: Math.random() * Math.PI * 2,
      life: 0,
      maxLife: 38 + Math.random() * 14,
    });
  }

  private updateWaterStorms(dt: number): void {
    this.stormSpawnTimer -= dt;
    if (this.stormSpawnTimer <= 0) {
      this.stormSpawnTimer = 8.5 + Math.random() * 5.0;
      if (this.mode !== 'duel' && this.waterStorms.length < MAX_WATER_STORMS) {
        this.spawnWaterStorm(Math.random() < 0.45);
      }
    }

    for (let i = this.waterStorms.length - 1; i >= 0; i--) {
      const st = this.waterStorms[i];
      st.life += dt;
      st.spinAngle = wrapAngle(st.spinAngle + dt * 3.8);
      st.x += st.vx * dt;
      st.y += st.vy * dt;

      const d = Math.hypot(st.x, st.y);
      if (d > this.arenaRadius - 480) {
        const inward = Math.atan2(-st.y, -st.x);
        const spd = Math.hypot(st.vx, st.vy) || 24;
        st.vx = Math.cos(inward) * spd;
        st.vy = Math.sin(inward) * spd;
      }

      // Keep storm alive while any shark is trapped inside it so the full 5s plays out cleanly
      const hasTrapped = this.sharks.some((s) => s.alive && s.trappedStormId === st.id && s.trappedTimer > 0);
      if (st.life >= st.maxLife && !hasTrapped) {
        this.waterStorms.splice(i, 1);
      }
    }
  }

  private spawnWaterStorm(nearPlayer: boolean): void {
    let pos = this.randomArenaPos(460, this.arenaRadius - 600);
    if (nearPlayer && this.player && this.player.alive) {
      const a = Math.random() * Math.PI * 2;
      const r = 640 + Math.random() * 560;
      const tx = this.player.x + Math.cos(a) * r;
      const ty = this.player.y + Math.sin(a) * r;
      if (Math.hypot(tx, ty) < this.arenaRadius - 500) {
        pos = { x: tx, y: ty };
      }
    }

    // Avoid overlapping an existing storm
    for (const other of this.waterStorms) {
      if (distSq(pos.x, pos.y, other.x, other.y) < 520 * 520) return;
    }

    const driftAngle = Math.random() * Math.PI * 2;
    const driftSpeed = 18 + Math.random() * 16;
    this.waterStorms.push({
      id: this.nextId++,
      x: pos.x,
      y: pos.y,
      vx: Math.cos(driftAngle) * driftSpeed,
      vy: Math.sin(driftAngle) * driftSpeed,
      radius: 120 + Math.random() * 14,
      life: 0,
      maxLife: 24 + Math.random() * 8,
      spinAngle: Math.random() * Math.PI * 2,
    });
  }

  private updateLoot(dt: number): void {
    for (let i = this.loot.length - 1; i >= 0; i--) {
      const l = this.loot[i];
      l.age += dt;
      if (l.age > l.maxAge) {
        this.loot.splice(i, 1);
        continue;
      }
      l.x += l.vx * dt;
      l.y += l.vy * dt;
      l.vx *= Math.pow(0.06, dt);
      l.vy *= Math.pow(0.06, dt);
      l.spin += dt * 3.2;

      for (let j = 0; j < this.sharks.length; j++) {
        const s = this.sharks[j];
        if (!s.alive) continue;
        const foodMagMult = s.isPlayer
          ? (1 + this.playerSharkUpgrades.foodMagnet * 0.08) * (1 + this.playerMagnetUpgradeLevel * 0.1)
          : 1;
        const magRadius = (s.magnetTimer > 0 ? s.radius + 800 : s.radius + 95) * foodMagMult;
        const d2 = distSq(l.x, l.y, s.x, s.y);
        if (d2 < magRadius * magRadius) {
          const d = Math.sqrt(d2) || 1;
          const pull = s.magnetTimer > 0 ? 1050 : 460 * foodMagMult;
          l.x += ((s.x - l.x) / d) * pull * dt;
          l.y += ((s.y - l.y) / d) * pull * dt;
          break;
        }
      }
    }
  }

  private updatePowerUps(dt: number): void {
    for (const pu of this.powerUps) {
      pu.bobPhase += dt * 3.5;
    }
  }

  private spawnTreasureChest(nearPlayer = false): void {
    if (this.treasureChests.length >= this.targetChestCount) return;

    const safeOuterR = Math.max(
      700,
      (this.stormRingRadius !== null ? Math.min(this.arenaRadius, this.stormRingRadius) : this.arenaRadius) - 580,
    );
    const minChestSep = Math.min(950, safeOuterR * 0.42);
    let pos = this.randomArenaPos(280, safeOuterR);

    for (let attempt = 0; attempt < 26; attempt++) {
      let cand: { x: number; y: number };
      if (nearPlayer && attempt < 8 && this.player && this.player.alive) {
        const a = Math.random() * Math.PI * 2;
        const r = 680 + Math.random() * 640;
        const tx = this.player.x + Math.cos(a) * r;
        const ty = this.player.y + Math.sin(a) * r;
        if (Math.hypot(tx, ty) > safeOuterR) continue;
        cand = { x: tx, y: ty };
      } else {
        cand = this.randomArenaPos(260, safeOuterR);
      }

      // Keep chests spaced cleanly apart from each other
      let ok = true;
      for (const other of this.treasureChests) {
        if (distSq(cand.x, cand.y, other.x, other.y) < minChestSep * minChestSep) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;

      // Avoid spawning inside water storms or directly on top of jellyfish or sharks
      for (const st of this.waterStorms) {
        const minR = st.radius + 180;
        if (distSq(cand.x, cand.y, st.x, st.y) < minR * minR) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;

      for (const jf of this.jellyfish) {
        if (distSq(cand.x, cand.y, jf.x, jf.y) < 160 * 160) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;

      for (const s of this.sharks) {
        if (!s.alive) continue;
        const minSharkR = s.radius + 220;
        if (distSq(cand.x, cand.y, s.x, s.y) < minSharkR * minSharkR) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;

      pos = cand;
      break;
    }

    const gemReward = 5 + Math.floor(Math.random() * 6); // +5 to +10 Gems
    const scoreSteps = [250, 300, 350, 400];
    const scoreBonus = scoreSteps[Math.floor(Math.random() * scoreSteps.length)];

    this.treasureChests.push({
      id: this.nextId++,
      x: pos.x,
      y: pos.y,
      radius: 38,
      gemReward,
      scoreBonus,
      bobPhase: Math.random() * Math.PI * 2,
      shimmerPhase: Math.random() * Math.PI * 2,
      bubbleTimer: 0.35 + Math.random() * 0.9,
    });
  }

  private updateTreasureChests(dt: number): void {
    for (const ch of this.treasureChests) {
      ch.bobPhase += dt * 2.7;
      ch.shimmerPhase += dt * 3.8;
      ch.bubbleTimer -= dt;
    }

    if (this.screen === 'playing' && this.treasureChests.length < this.targetChestCount) {
      this.chestRespawnTimer -= dt;
      if (this.chestRespawnTimer <= 0) {
        this.chestRespawnTimer = CHEST_RESPAWN_INTERVAL * (0.85 + Math.random() * 0.3);
        this.spawnTreasureChest(false);
      }
    }
  }

  private resolveCombatAndEating(): void {
    for (const s of this.sharks) {
      if (!s.alive) continue;

      // 0. Check Small Water Storm Trap (traps shark for 5 seconds!)
      if (s.trappedTimer <= 0 && s.stormImmunityTimer <= 0 && s.spawnShieldTimer <= 0 && s.ghostTimer <= 0) {
        for (const st of this.waterStorms) {
          const trapR = st.radius * 0.78;
          if (distSq(s.x, s.y, st.x, st.y) < trapR * trapR) {
            s.trappedStormId = st.id;
            s.trappedTimer = STORM_TRAP_DURATION;
            s.trapOrbitAngle = Math.atan2(s.y - st.y, s.x - st.x);
            s.boosting = false;
            if (s.isPlayer) {
              this.events.push({
                type: 'storm_trap',
                x: st.x,
                y: st.y,
                text: 'TRAPPED IN WATER STORM! (5s)',
                color: '#7ef9ff',
                isPlayerInvolved: true,
              });
            }
            break;
          }
        }
      }

      // 0b. Check Jellyfish Hazard Sting (stuns, slows & knocks back sharks on contact)
      if (s.jellyImmunityTimer <= 0 && s.spawnShieldTimer <= 0 && s.ghostTimer <= 0) {
        for (const jf of this.jellyfish) {
          const stingR = s.radius * 0.85 + jf.radius;
          const d2 = distSq(s.x, s.y, jf.x, jf.y);
          if (d2 < stingR * stingR) {
            const d = Math.sqrt(d2) || 1;
            const nx = (s.x - jf.x) / d;
            const ny = (s.y - jf.y) / d;
            s.x = jf.x + nx * (stingR + 10);
            s.y = jf.y + ny * (stingR + 10);
            s.vx = nx * 360;
            s.vy = ny * 360;
            s.stunTimer = Math.max(s.stunTimer, 0.72);
            s.jellySlowTimer = 2.4;
            s.jellyImmunityTimer = 2.6;
            s.boosting = false;
            s.squash = 0.42;
            this.events.push({
              type: 'jelly_sting',
              x: jf.x,
              y: jf.y,
              text: 'ZAP! JELLYFISH!',
              color: '#f58cff',
              isPlayerInvolved: s.isPlayer,
            });
            break;
          }
        }
      }

      if (s.trappedTimer > 0) continue;

      const mouthX = s.x + Math.cos(s.angle) * (s.radius * 0.45);
      const mouthY = s.y + Math.sin(s.angle) * (s.radius * 0.45);
      const biteMult = (s.isPlayer ? 1 + this.playerSharkUpgrades.biteSize * 0.03 : 1) * (s.giantTimer > 0 ? 1.35 : 1);
      const eatR = (s.radius + 18) * biteMult;
      const frenzyMult = s.frenzyTimer > 0 ? 2 : 1;

      // 1. Eat Loot (pellets, pearls, sushi, starfish, coins)
      for (let i = this.loot.length - 1; i >= 0; i--) {
        const l = this.loot[i];
        const rr = eatR + l.radius;
        if (distSq(mouthX, mouthY, l.x, l.y) < rr * rr) {
          s.mass += l.value * frenzyMult;
          s.squash = Math.max(s.squash, l.kind === 'pellet' ? 0.12 : 0.28);
          let coinGain = 0;
          if (s.isPlayer && l.coinValue > 0) {
            coinGain = this.addPlayerCoins(l.coinValue * frenzyMult);
          }
          const isCrunchLoot = l.kind === 'sushi' || l.kind === 'starfish' || l.kind === 'pearl';
          this.triggerSharkBite(s, isCrunchLoot ? 0.24 : 0.18);
          if (s.isPlayer) {
            this.events.push({
              type: 'eat',
              x: l.x,
              y: l.y,
              coinGain,
              eatKind: isCrunchLoot ? 'crunch_loot' : 'loot',
              isPlayerInvolved: true,
            });
          }
          this.loot.splice(i, 1);
        }
      }

      // 2. Eat Normal & Tiny Prey Fish (prey fish NEVER eat sharks)
      for (let i = this.fish.length - 1; i >= 0; i--) {
        const f = this.fish[i];
        const rr = eatR + f.radius;
        if (distSq(mouthX, mouthY, f.x, f.y) < rr * rr) {
          s.mass += f.value * frenzyMult;
          this.triggerSharkBite(s, 0.25);
          s.squash = 0.34;
          if (s.isPlayer) {
            const coinGain = this.addPlayerCoins(2 * frenzyMult);
            this.events.push({
              type: 'eat',
              x: f.x,
              y: f.y,
              coinGain,
              eatKind: 'fish',
              isPlayerInvolved: true,
            });
          }
          this.fish.splice(i, 1);
        }
      }

      // 2a. Eat Human Scuba Divers (ALL sharks can eat them for extra power & growth!)
      for (let i = this.divers.length - 1; i >= 0; i--) {
        const dv = this.divers[i];
        const rr = eatR + dv.radius;
        if (distSq(mouthX, mouthY, dv.x, dv.y) < rr * rr) {
          const massGain = 120 * frenzyMult;
          let coinGain = 25 * frenzyMult;
          s.mass += massGain;
          s.lengthMeters = massToLengthMeters(s.mass);
          const nextR = massToRadius(s.mass);
          s.radius += (nextR - s.radius) * 0.35;
          s.frenzyTimer = Math.max(s.frenzyTimer, 5.0);
          s.boostEnergy = 100;
          s.boostCooldown = 0;
          this.triggerSharkBite(s, 0.38);
          s.squash = 0.52;
          if (s.isPlayer) {
            coinGain = this.addPlayerCoins(coinGain);
          } else if (s.emoteCooldown <= 0 && Math.random() < 0.5) {
            this.triggerSharkEmote(s, Math.random() < 0.5 ? 'yum' : 'chomp');
          }
          this.events.push({
            type: 'diver_eaten',
            x: dv.x,
            y: dv.y,
            text: `DIVER! +POWER!`,
            color: '#5ef8ff',
            isPlayerInvolved: s.isPlayer,
            coinGain,
          });
          this.divers.splice(i, 1);
        }
      }

      // 2b. Eat Random Shiny Gold Fish (Big Growth Boost!)
      for (let i = this.goldFish.length - 1; i >= 0; i--) {
        const gf = this.goldFish[i];
        const rr = eatR + gf.radius;
        if (distSq(mouthX, mouthY, gf.x, gf.y) < rr * rr) {
          const massGain = gf.value * frenzyMult;
          let coinGain = gf.coinValue * frenzyMult;
          s.mass += massGain;
          this.triggerSharkBite(s, 0.34);
          s.squash = 0.48;
          if (s.isPlayer) {
            coinGain = this.addPlayerCoins(coinGain);
          } else if (s.emoteCooldown <= 0 && Math.random() < 0.45) {
            this.triggerSharkEmote(s, Math.random() < 0.6 ? 'yum' : 'gg');
          }
          this.events.push({
            type: 'gold_fish_eaten',
            x: gf.x,
            y: gf.y,
            text: `GOLD FISH! +${Math.round(massGain * 2.1)}m`,
            color: '#ffe44d',
            isPlayerInvolved: s.isPlayer,
            coinGain,
          });
          this.goldFish.splice(i, 1);
        }
      }

      // 2c. Chomp Open Rare Golden Treasure Chests (Bonus Gems for Player + High Score/Size Boost!)
      for (let i = this.treasureChests.length - 1; i >= 0; i--) {
        const ch = this.treasureChests[i];
        const rr = eatR + ch.radius;
        if (distSq(mouthX, mouthY, ch.x, ch.y) < rr * rr || distSq(s.x, s.y, ch.x, ch.y) < (s.radius + ch.radius) ** 2) {
          const scoreGain = ch.scoreBonus * frenzyMult;
          const massGain = scoreGain / 2.1;
          s.mass += massGain;
          s.lengthMeters = massToLengthMeters(s.mass);
          const nextR = massToRadius(s.mass, Boolean(s.isBoss));
          s.radius += (nextR - s.radius) * 0.42;
          s.tier = massToTier(s.mass);
          if (s.isPlayer && s.lengthMeters > this.maxPlayerLength) {
            this.maxPlayerLength = s.lengthMeters;
          }
          this.triggerSharkBite(s, 0.42);
          s.squash = 0.56;

          const gemGain = s.isPlayer ? ch.gemReward : 0;
          if (s.isPlayer) {
            this.runChestGems += gemGain;
          } else if (s.emoteCooldown <= 0 && Math.random() < 0.6) {
            this.triggerSharkEmote(s, Math.random() < 0.5 ? 'king' : 'yum');
          }

          this.events.push({
            type: 'chest_opened',
            x: ch.x,
            y: ch.y,
            text: s.isPlayer ? `+${gemGain} GEMS! +${scoreGain}!` : undefined,
            color: '#ffe84d',
            isPlayerInvolved: s.isPlayer,
            scoreGain,
            gemGain,
          });
          this.treasureChests.splice(i, 1);
          if (this.chestRespawnTimer <= 0) {
            this.chestRespawnTimer = CHEST_RESPAWN_INTERVAL * (0.85 + Math.random() * 0.3);
          }
        }
      }

      // 3. Eat any of the 3 active 30-Second Special Fish (+8X GROWTH!)
      for (let i = this.specialFishes.length - 1; i >= 0; i--) {
        const sf = this.specialFishes[i];
        const rr = eatR + sf.radius;
        if (distSq(mouthX, mouthY, sf.x, sf.y) < rr * rr) {
          const massGain = 280 * frenzyMult;
          let coinGain = 150 * frenzyMult;
          s.mass += massGain;
          this.triggerSharkBite(s, 0.4);
          s.squash = 0.52;
          if (s.isPlayer) {
            coinGain = this.addPlayerCoins(coinGain);
          } else if (s.emoteCooldown <= 0 && Math.random() < 0.65) {
            this.triggerSharkEmote(s, Math.random() < 0.5 ? 'king' : 'yum');
          }
          this.events.push({
            type: 'special_eaten',
            x: sf.x,
            y: sf.y,
            text: '+8X GROWTH!',
            color: '#ffe84d',
            isPlayerInvolved: s.isPlayer,
            coinGain,
          });
          this.specialFishes.splice(i, 1);
          if (this.specialFishes.length === 0) {
            this.specialSpawnTimer = 34 + Math.random() * 20;
          }
        }
      }

      // 4. Pick Up 5 Collectible Battlefield Power-Up Orbs
      for (let i = this.powerUps.length - 1; i >= 0; i--) {
        const pu = this.powerUps[i];
        const rr = eatR + pu.radius;
        if (distSq(mouthX, mouthY, pu.x, pu.y) < rr * rr) {
          let label = '';
          let color = '#ffffff';
          if (pu.type === 'turbo') {
            s.turboTimer = 8;
            s.boostEnergy = 100;
            s.boostCooldown = 0;
            label = 'TURBO JET!';
            color = '#ffe84d';
          } else if (pu.type === 'magnet') {
            s.magnetTimer = 10;
            label = 'MEGA MAGNET!';
            color = '#66d9ff';
          } else if (pu.type === 'shield') {
            s.bubbleShieldActive = true;
            label = 'BUBBLE SHIELD!';
            color = '#42f5ff';
          } else if (pu.type === 'gold_rush') {
            s.goldRushTimer = 12;
            label = '2X GOLD RUSH!';
            color = '#ffd230';
          } else {
            s.giantTimer = 8;
            label = 'GIANT GROWTH!';
            color = '#ff6b6b';
          }
          if (s.isPlayer) {
            this.events.push({
              type: 'powerup',
              x: pu.x,
              y: pu.y,
              text: label,
              color,
              isPlayerInvolved: true,
            });
          }
          this.powerUps.splice(i, 1);
        }
      }
    }

    // 5. Instant Touch Elimination (Big Eats Small; Bubble Shield Block; Co-op Boss Raid; Equal-Size Clash)
    for (let i = 0; i < this.sharks.length; i++) {
      const a = this.sharks[i];
      if (!a.alive || a.trappedTimer > 0) continue;

      for (let j = i + 1; j < this.sharks.length; j++) {
        const b = this.sharks[j];
        if (!b.alive || b.trappedTimer > 0) continue;

        // In Leviathan Hunt, player and allied sharks never harm each other
        if (this.mode === 'leviathan' && (a.isPlayer || a.isAlly) && (b.isPlayer || b.isAlly)) {
          continue;
        }

        if (!this.sharksTouch(a, b)) continue;

        // Leviathan Boss Raid Combat (Two-Phase Survival Raid)!
        if (this.mode === 'leviathan' && (a.isBoss || b.isBoss)) {
          const boss = a.isBoss ? a : b;
          const raider = a.isBoss ? b : a;
          const d = Math.hypot(raider.x - boss.x, raider.y - boss.y) || 1;
          const nx = (raider.x - boss.x) / d;
          const ny = (raider.y - boss.y) / d;
          const dotFront = Math.cos(boss.angle) * nx + Math.sin(boss.angle) * ny;
          const isTier3Plus = raider.tier >= 3;
          const isFlankOrBoost = dotFront < 0.42 || (isTier3Plus && (raider.boosting || raider.frenzyTimer > 0));

          // Compute live Squad Power multiplier (permanently reduced when allies are eaten!)
          const aliveSquad = this.sharks.filter((s) => s.alive && (s.isPlayer || s.isAlly));
          const squadPowerMult = Math.max(0.35, aliveSquad.length / 8);

          if (isFlankOrBoost && (boss.hitCooldown ?? 0) <= 0) {
            // Phase 1 (< Tier 3): minimal scratch damage; Phase 2 (Tier 3+): heavy critical bite damage!
            let dmg: number;
            let hitLabel: string;
            let hitColor: string;
            if (!isTier3Plus) {
              dmg = Math.round((raider.isPlayer ? 12 : 8) * (raider.boosting ? 1.2 : 1.0));
              hitLabel = raider.isPlayer ? `SCRATCH! -${dmg} (GROW TO TIER 3!)` : `SCRATCH -${dmg}`;
              hitColor = '#a8d8ff';
            } else {
              const baseCrit = raider.isPlayer ? 135 : 85;
              dmg = Math.round(
                baseCrit *
                  squadPowerMult *
                  (raider.boosting ? 1.3 : 1.0) *
                  (raider.frenzyTimer > 0 ? 1.45 : 1.0),
              );
              hitLabel = raider.isPlayer ? `CRIT BITE! -${dmg}` : `SQUAD CRIT! -${dmg}`;
              hitColor = raider.isPlayer ? '#ffe44d' : '#5ec8ff';
            }
            boss.hp = Math.max(0, (boss.hp ?? 2400) - dmg);
            boss.hitCooldown = 0.38;
            boss.squash = isTier3Plus ? 0.55 : 0.25;
            this.triggerSharkBite(raider, 0.36);
            raider.mass += isTier3Plus ? 34 : 14;
            let hitCoin = 0;
            if (raider.isPlayer) {
              hitCoin = this.addPlayerCoins(isTier3Plus ? 25 : 6);
            }
            raider.x = boss.x + nx * (boss.radius + raider.radius + 42);
            raider.y = boss.y + ny * (boss.radius + raider.radius + 42);
            raider.vx = nx * 430;
            raider.vy = ny * 430;
            raider.stunTimer = 0.16;

            this.events.push({
              type: 'chomp',
              x: (boss.x + raider.x) * 0.5,
              y: (boss.y + raider.y) * 0.5,
              text: hitLabel,
              color: hitColor,
              isPlayerInvolved: raider.isPlayer,
              coinGain: hitCoin,
            });

            if (boss.hp <= 0) {
              raider.kills += 1;
              // +3,500 Gold Coin Leviathan Raid Victory Bonus!
              const bossBonus = this.player ? this.addPlayerCoins(3500) : 3500;
              this.events.push({
                type: 'busted',
                x: boss.x,
                y: boss.y,
                text: `LEVIATHAN SLAIN! +${bossBonus.toLocaleString()} COINS!`,
                color: '#ffe44d',
                isPlayerInvolved: true,
                killerName: raider.name,
                victimName: boss.name,
                coinGain: bossBonus,
              });
              this.eliminateShark(boss, raider, 'chomp');
              break;
            }
            continue;
          } else if (raider.spawnShieldTimer <= 0 && raider.ghostTimer <= 0) {
            // Bubble Shield blocks a lethal boss chomp!
            if (raider.bubbleShieldActive) {
              raider.bubbleShieldActive = false;
              raider.spawnShieldTimer = 1.5;
              raider.x = boss.x + nx * (boss.radius + raider.radius + 75);
              raider.y = boss.y + ny * (boss.radius + raider.radius + 75);
              boss.vx = -nx * 320;
              boss.vy = -ny * 320;
              boss.stunTimer = 0.35;
              if (raider.isPlayer) {
                this.events.push({
                  type: 'clash',
                  x: raider.x,
                  y: raider.y,
                  text: 'BUBBLE SHIELD BLOCKED!',
                  color: '#42f5ff',
                  isPlayerInvolved: true,
                });
              }
              continue;
            }
            // If the Leviathan catches any lone/underpowered shark or hits head-on, it instantly chomps & eliminates it!
            const nearbyAllies = aliveSquad.filter(
              (s) => s !== raider && distSq(s.x, s.y, raider.x, raider.y) < 550 * 550,
            ).length;
            const instantChomp = !isTier3Plus || nearbyAllies === 0 || dotFront >= 0.42;
            this.triggerSharkBite(boss, 0.48);
            if (instantChomp) {
              const wasAlly = Boolean(raider.isAlly);
              this.performJawChomp(boss, raider);
              if (wasAlly) {
                this.events.push({
                  type: 'ally_eaten',
                  x: raider.x,
                  y: raider.y,
                  text: 'ALLY EATEN! SQUAD WEAKENED!',
                  color: '#ff5252',
                  isPlayerInvolved: true,
                });
              }
              if (a === raider) break;
              continue;
            } else {
              raider.mass -= 140;
              raider.x = boss.x + nx * (boss.radius + raider.radius + 58);
              raider.y = boss.y + ny * (boss.radius + raider.radius + 58);
              raider.vx = nx * 480;
              raider.vy = ny * 480;
              raider.stunTimer = 0.4;
              raider.spawnShieldTimer = 1.1;
              if (raider.isPlayer) {
                this.events.push({
                  type: 'clash',
                  x: raider.x,
                  y: raider.y,
                  text: 'LEVIATHAN CHOMP!',
                  color: '#ff5252',
                  isPlayerInvolved: true,
                });
              }
              continue;
            }
          }
          continue;
        }

        const aliveCount = this.getAliveSharkCount();
        const aCanEatB = this.canEatShark(a, b, aliveCount);
        const bCanEatA = !aCanEatB && this.canEatShark(b, a, aliveCount);
        if (aCanEatB) {
          if (b.bubbleShieldActive && b.spawnShieldTimer <= 0 && b.ghostTimer <= 0) {
            // Bubble Shield pops on impact and knocks attacker back!
            b.bubbleShieldActive = false;
            b.spawnShieldTimer = 1.4;
            const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
            const nx = (a.x - b.x) / d;
            const ny = (a.y - b.y) / d;
            a.vx = nx * 520;
            a.vy = ny * 520;
            a.stunTimer = 0.45;
            b.vx = -nx * 300;
            b.vy = -ny * 300;
            if (a.isPlayer || b.isPlayer) {
              this.events.push({
                type: 'clash',
                x: b.x,
                y: b.y,
                text: 'BUBBLE SHIELD POPPED!',
                color: '#42f5ff',
                isPlayerInvolved: true,
              });
            }
            continue;
          }
          if (b.spawnShieldTimer <= 0 && b.ghostTimer <= 0) {
            this.performJawChomp(a, b);
            continue;
          }
        } else if (bCanEatA) {
          if (a.bubbleShieldActive && a.spawnShieldTimer <= 0 && a.ghostTimer <= 0) {
            a.bubbleShieldActive = false;
            a.spawnShieldTimer = 1.4;
            const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
            const nx = (b.x - a.x) / d;
            const ny = (b.y - a.y) / d;
            b.vx = nx * 520;
            b.vy = ny * 520;
            b.stunTimer = 0.45;
            a.vx = -nx * 300;
            a.vy = -ny * 300;
            if (a.isPlayer || b.isPlayer) {
              this.events.push({
                type: 'clash',
                x: a.x,
                y: a.y,
                text: 'BUBBLE SHIELD POPPED!',
                color: '#42f5ff',
                isPlayerInvolved: true,
              });
            }
            continue;
          }
          if (a.spawnShieldTimer <= 0 && a.ghostTimer <= 0) {
            this.performJawChomp(b, a);
            break;
          }
        }

        // Equal-Size Clash (or shielded bump): Bounce apart cleanly when torsos overlap
        const d2 = distSq(a.x, a.y, b.x, b.y);
        const clashR = (a.radius + b.radius) * 1.25;
        if (d2 < clashR * clashR) {
          const d = Math.sqrt(d2) || 1;
          const nx = (a.x - b.x) / d;
          const ny = (a.y - b.y) / d;
          const push = (clashR - d) * 0.45 + 14;
          a.x += nx * push;
          a.y += ny * push;
          b.x -= nx * push;
          b.y -= ny * push;
          a.vx = nx * 360;
          a.vy = ny * 360;
          b.vx = -nx * 360;
          b.vy = -ny * 360;
          a.stunTimer = 0.24;
          b.stunTimer = 0.24;
          a.squash = 0.35;
          b.squash = 0.35;
          if (!a.isPlayer && a.emoteCooldown <= 0 && Math.random() < 0.32) {
            this.triggerSharkEmote(a, Math.random() < 0.55 ? 'oops' : 'gg');
          }
          if (!b.isPlayer && b.emoteCooldown <= 0 && Math.random() < 0.32) {
            this.triggerSharkEmote(b, Math.random() < 0.55 ? 'oops' : 'gg');
          }
          if ((a.isPlayer || b.isPlayer) && !aCanEatB && !bCanEatA) {
            this.events.push({
              type: 'clash',
              x: (a.x + b.x) * 0.5,
              y: (a.y + b.y) * 0.5,
              text: 'CLASH!',
              color: '#7be8ff',
              isPlayerInvolved: true,
            });
          }
        }
      }
    }
  }

  private getAliveSharkCount(): number {
    let aliveCount = 0;
    for (let i = 0; i < this.sharks.length; i++) {
      if (this.sharks[i].alive) aliveCount++;
    }
    return aliveCount;
  }

  /**
   * Determines whether `attacker` has enough size/mass lead to chomp and eliminate `victim`.
   * - In last-shark-standing modes (Classic Arena, Tidal Royale, 1v1 Duel), when the Top 2 sharks
   *   (#1 Gold Crown vs #2 Silver Crown) or Final 2 survivors collide, ANY strict mass lead lets the
   *   larger shark cleanly eliminate the rival so matches always finish decisively.
   * - Otherwise requires a 3% mass lead for small sharks, capped at +35 mass (~74m) for giant sharks.
   */
  private canEatShark(attacker: SharkEntity, victim: SharkEntity, aliveCount?: number): boolean {
    if (attacker.mass <= victim.mass) return false;
    const isLastStandingMode =
      this.mode === 'classic' || this.mode === 'tidal' || this.mode === 'duel' || this.mode === 'nightmare';
    if (isLastStandingMode) {
      const isTopTwoShowdown = attacker.rank <= 2 && victim.rank <= 2;
      const isFinalTwo = (aliveCount ?? this.getAliveSharkCount()) <= 2;
      if (isTopTwoShowdown || isFinalTwo) {
        return attacker.mass > victim.mass;
      }
    }
    const requiredLead = Math.min(victim.mass * (SIZE_EAT_RATIO - 1), 35);
    return attacker.mass >= victim.mass + requiredLead;
  }

  /**
   * Multi-circle spine hitbox matching the elongated 2.5D shark sprite (snout, front torso, rear torso, tail).
   * Ensures ANY visible touch between a larger shark and a smaller shark triggers instant elimination.
   */
  private sharksTouch(a: SharkEntity, b: SharkEntity): boolean {
    const maxReach = (a.radius + b.radius) * 3.1;
    if (distSq(a.x, a.y, b.x, b.y) > maxReach * maxReach) return false;

    const aCos = Math.cos(a.angle);
    const aSin = Math.sin(a.angle);
    const bCos = Math.cos(b.angle);
    const bSin = Math.sin(b.angle);
    const ra = a.radius;
    const rb = b.radius;

    // 4 spine circles per shark: [forwardOffsetMult, circleRadiusMult]
    const offsets = [1.75, 0.6, -0.65, -1.75];
    const radii = [0.95, 1.12, 0.95, 0.72];

    for (let i = 0; i < 4; i++) {
      const ax = a.x + aCos * (ra * offsets[i]);
      const ay = a.y + aSin * (ra * offsets[i]);
      const crA = ra * radii[i];
      for (let j = 0; j < 4; j++) {
        const bx = b.x + bCos * (rb * offsets[j]);
        const by = b.y + bSin * (rb * offsets[j]);
        const sumR = crA + rb * radii[j];
        if (distSq(ax, ay, bx, by) < sumR * sumR) {
          return true;
        }
      }
    }
    return false;
  }

  private performJawChomp(attacker: SharkEntity, victim: SharkEntity): void {
    this.triggerSharkBite(attacker, 0.42);
    attacker.squash = 0.58;
    attacker.kills += 1;
    attacker.comboCount += 1;
    attacker.comboTimer = 4.5;
    if (!attacker.isPlayer && attacker.aiChaseTargetId === victim.id) {
      attacker.aiChaseTargetId = null;
      attacker.aiChaseTimer = 0;
      attacker.aiPlayerChaseElapsed = 0;
      attacker.aiDecisionTimer = 0;
    }

    const frenzyMult = attacker.frenzyTimer > 0 ? 2 : 1;
    // Eating another shark visibly grows the eating shark!
    const directMass = Math.min(360, Math.max(70, victim.mass * 0.38)) * frenzyMult;
    attacker.mass += directMass;
    attacker.lengthMeters = massToLengthMeters(attacker.mass);
    const nextR = massToRadius(attacker.mass);
    attacker.radius += (nextR - attacker.radius) * 0.48;
    attacker.tier = massToTier(attacker.mass);
    if (attacker.isPlayer && attacker.lengthMeters > this.maxPlayerLength) {
      this.maxPlayerLength = attacker.lengthMeters;
    }

    const baseCoinReward = Math.round((25 + victim.tier * 12) * frenzyMult);
    let coinReward = baseCoinReward;
    if (attacker.isPlayer) {
      coinReward = this.addPlayerCoins(baseCoinReward);
    } else if (attacker.emoteCooldown <= 0 && Math.random() < 0.48) {
      const pool: EmoteId[] = ['yum', 'chomp', 'hehe'];
      this.triggerSharkEmote(attacker, pool[Math.floor(Math.random() * pool.length)]);
    }

    let label = `+${Math.round(directMass * 2.1)}m CHOMPED!`;
    if (attacker.comboCount === 2) label = 'DOUBLE CHOMP!';
    else if (attacker.comboCount >= 3) label = 'MEGA FRENZY!';

    this.events.push({
      type: 'chomp',
      x: victim.x,
      y: victim.y,
      text: label,
      color: '#ffdd33',
      isPlayerInvolved: attacker.isPlayer || victim.isPlayer,
      killerName: attacker.name,
      victimName: victim.name,
      coinGain: coinReward,
    });

    this.eliminateShark(victim, attacker, 'chomp');
  }

  private eliminateShark(
    victim: SharkEntity,
    killer: SharkEntity | null,
    cause: 'chomp' | 'boundary' | 'storm_ring',
  ): void {
    if (!victim.alive) return;
    victim.alive = false;
    victim.isLeader = false;
    victim.aiChaseTargetId = null;
    this.clearBotTargets(victim.id);
    victim.trappedStormId = null;
    victim.trappedTimer = 0;
    victim.respawnTimer = victim.isAlly ? 5.5 : 2.6 + Math.random() * 2.0;

    // 1. Burst into multiple collectible ocean prey fish swimming outward from the spot
    const fishCount = clamp(Math.floor(3 + victim.mass * 0.01), 3, 7);
    for (let i = 0; i < fishCount; i++) {
      if (this.fish.length >= MAX_FISH) break;
      const a = (i / fishCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      const dist = 20 + Math.random() * (victim.radius + 45);
      const fx = victim.x + Math.cos(a) * dist;
      const fy = victim.y + Math.sin(a) * dist;
      if (Math.hypot(fx, fy) > this.arenaRadius - 140) continue;
      const species = Math.floor(Math.random() * 12);
      const tiny = TINY_FISH_SPECIES.has(species) || Math.random() < 0.35;
      this.fish.push({
        id: this.nextId++,
        species,
        tiny,
        x: fx,
        y: fy,
        angle: a,
        speed: tiny ? 92 + Math.random() * 40 : 84 + Math.random() * 38,
        turnTimer: 0.9 + Math.random() * 1.6,
        radius: tiny ? 14 : 20,
        value: tiny ? 18 : 26,
        swimPhase: Math.random() * Math.PI * 2,
      });
    }

    // 2. Burst into scattered sushi, starfish, pearls & gold coins for sharks to eat (no generic round pellets)
    const dropCount = clamp(Math.floor(6 + victim.mass * 0.018), 6, 14);
    const kinds: LootKind[] = ['sushi', 'coin', 'sushi', 'starfish', 'pearl', 'coin'];
    for (let i = 0; i < dropCount; i++) {
      const a = (i / dropCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
      const spd = 110 + Math.random() * 240;
      const kind = kinds[i % kinds.length];
      this.loot.push({
        id: this.nextId++,
        kind,
        x: victim.x + Math.cos(a) * (10 + Math.random() * 22),
        y: victim.y + Math.sin(a) * (10 + Math.random() * 22),
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        value: kind === 'sushi' ? 32 : kind === 'starfish' ? 24 : kind === 'pearl' ? 22 : 16,
        coinValue: kind === 'coin' ? 8 : kind === 'sushi' ? 3 : 2,
        radius: kind === 'sushi' || kind === 'starfish' ? 18 : 15,
        color: '#ffdd44',
        spin: Math.random() * Math.PI * 2,
        age: 0,
        maxAge: 28,
        magnetById: null,
      });
    }

    if (victim.isPlayer) {
      if (cause === 'boundary') {
        this.deathReason = 'Slammed into the Danger Wall!';
      } else if (cause === 'storm_ring') {
        this.deathReason = 'Eliminated by the Tidal Storm!';
      } else if (killer) {
        this.deathReason = `Eaten by ${killer.name}!`;
      } else {
        this.deathReason = 'Eliminated!';
      }

      this.events.push({
        type: 'player_death',
        x: victim.x,
        y: victim.y,
        isPlayerInvolved: true,
      });

      this.screen = !this.reviveUsed ? 'revive' : 'gameover';
    }
  }

  private sortAliveBySize(): SharkEntity[] {
    const alive = this.sharks.filter((s) => s.alive);
    alive.sort((a, b) => b.mass - a.mass || a.id.localeCompare(b.id));
    return alive;
  }

  private updateLeader(): void {
    // Clear crown flag and rank on all sharks first so eliminated sharks never hold a Top 3 crown
    for (const s of this.sharks) {
      s.isLeader = false;
      s.rank = 99;
    }

    const alive = this.sortAliveBySize();
    for (let i = 0; i < alive.length; i++) {
      alive[i].rank = i + 1;
      alive[i].isLeader = i === 0;
    }

    const best = alive[0] ?? null;
    const nextLeaderId = best ? best.id : null;
    const prevLeaderId = this.leaderId;
    if (prevLeaderId !== nextLeaderId) {
      this.leaderId = nextLeaderId;

      if (this.elapsed > 1.0) {
        if (best && !best.isPlayer && best.emoteCooldown <= 0 && Math.random() < 0.65) {
          this.triggerSharkEmote(best, 'king');
        }
        if (prevLeaderId === 'player' && this.player && this.player.alive) {
          this.events.push({
            type: 'crown_change',
            x: this.player.x,
            y: this.player.y,
            text: 'GOLD CROWN LOST!',
            color: '#ff9666',
            isPlayerInvolved: true,
          });
        }
      }
    }

    // Notify player when climbing into Gold (#1), Silver (#2), or Bronze (#3) crown
    const curPlayerRank = this.player && this.player.alive ? this.player.rank : 99;
    if (this.elapsed > 1.0 && this.player && this.player.alive && curPlayerRank !== this.prevPlayerRank) {
      if (curPlayerRank === 1) {
        this.events.push({
          type: 'crown_change',
          x: this.player.x,
          y: this.player.y,
          text: '#1 GOLD CROWN!',
          color: '#ffe44d',
          isPlayerInvolved: true,
        });
      } else if (curPlayerRank === 2 && this.prevPlayerRank > 2) {
        this.events.push({
          type: 'crown_change',
          x: this.player.x,
          y: this.player.y,
          text: '#2 SILVER CROWN!',
          color: '#dce9f5',
          isPlayerInvolved: true,
        });
      } else if (curPlayerRank === 3 && this.prevPlayerRank > 3) {
        this.events.push({
          type: 'crown_change',
          x: this.player.x,
          y: this.player.y,
          text: '#3 BRONZE CROWN!',
          color: '#e89b5a',
          isPlayerInvolved: true,
        });
      }
    }
    this.prevPlayerRank = curPlayerRank;
  }

  public getLeaderboard(): LeaderboardEntry[] {
    const alive = this.sortAliveBySize();
    return alive.map((s, idx) => ({
      id: s.id,
      name: s.name,
      score: s.lengthMeters,
      kills: s.kills,
      isPlayer: s.isPlayer,
      rank: idx + 1,
    }));
  }

  /** Captures full match standings (including the player's peak length & kills) for the Last Match Leaderboard */
  public getMatchStandings(): LastMatchEntry[] {
    const entries: LastMatchEntry[] = this.sharks
      .filter((s) => !s.isPlayer)
      .map((s) => ({
        name: s.name,
        length: s.lengthMeters,
        kills: s.kills,
        isPlayer: false,
      }));
    if (this.player) {
      entries.push({
        name: 'YOU',
        length: Math.max(this.player.lengthMeters, this.maxPlayerLength),
        kills: this.player.kills,
        isPlayer: true,
      });
    }
    entries.sort((a, b) => b.length - a.length || b.kills - a.kills);
    const top = entries.slice(0, 10);
    if (this.player && !top.some((e) => e.isPlayer)) {
      const playerEntry = entries.find((e) => e.isPlayer);
      if (playerEntry) top.push(playerEntry);
    }
    return top;
  }

  public getHudSnapshot(totalCoins: number): HudSnapshot {
    const aliveSorted = this.sortAliveBySize();
    const lb: LeaderboardEntry[] = aliveSorted.map((s, idx) => ({
      id: s.id,
      name: s.name,
      score: s.lengthMeters,
      kills: s.kills,
      isPlayer: s.isPlayer,
      rank: idx + 1,
    }));
    const top5 = lb.slice(0, 5);
    const playerEntry = lb.find((e) => e.isPlayer);
    const leader = aliveSorted[0] ?? null;
    const topThree = aliveSorted.slice(0, 3).map((s, idx) => ({
      rank: (idx + 1) as 1 | 2 | 3,
      x: s.x,
      y: s.y,
      isPlayer: s.isPlayer,
    }));
    const topThreeIds = new Set(aliveSorted.slice(0, 3).map((s) => s.id));
    const firstSpecial = this.specialFishes[0] ?? null;
    const boss =
      this.bossShark && this.bossShark.alive
        ? {
            name: this.bossShark.name,
            hp: Math.round(this.bossShark.hp ?? 0),
            maxHp: Math.round(this.bossShark.maxHp ?? 2400),
            x: this.bossShark.x,
            y: this.bossShark.y,
          }
        : null;

    let squadAlive: number | undefined;
    let squadTotal: number | undefined;
    let squadPower: number | undefined;
    let playerReadyToHunt: boolean | undefined;
    if (this.mode === 'leviathan') {
      const squadMembers = this.sharks.filter((s) => s.isPlayer || s.isAlly);
      const aliveSquad = squadMembers.filter((s) => s.alive);
      squadTotal = Math.max(8, squadMembers.length);
      squadAlive = aliveSquad.length;
      // Squad power scales with surviving members (permanently drops when allies die!) and their growth tier
      const tierWeight = aliveSquad.reduce((acc, s) => acc + Math.min(1, s.tier / 3), 0);
      squadPower = Math.max(0, Math.min(100, Math.round((tierWeight / squadTotal) * 100)));
      playerReadyToHunt = Boolean(this.player && this.player.alive && this.player.tier >= 3);
    }

    return {
      screen: this.screen,
      mode: this.mode,
      modeTitle: getModeById(this.mode).title,
      timeLeft: this.modeTimeLeft,
      stormRingRadius: this.stormRingRadius,
      boss,
      squadAlive,
      squadTotal,
      squadPower,
      playerReadyToHunt,
      leaderboard: top5,
      playerLength: this.player ? this.player.lengthMeters : 0,
      playerKills: this.player ? this.player.kills : 0,
      playerRank: playerEntry ? playerEntry.rank : lb.length + 1,
      totalSharks: lb.length,
      maxSharks: this.maxSharks,
      runCoins: this.runCoins,
      totalCoins: totalCoins + this.runCoins,
      magnetTimer: this.player ? this.player.magnetTimer : 0,
      frenzyTimer: this.player ? this.player.frenzyTimer : 0,
      ghostTimer: this.player ? this.player.ghostTimer : 0,
      turboTimer: this.player ? this.player.turboTimer : 0,
      bubbleShieldActive: Boolean(this.player && this.player.bubbleShieldActive),
      goldRushTimer: this.player ? this.player.goldRushTimer : 0,
      giantTimer: this.player ? this.player.giantTimer : 0,
      trappedTimer: this.player ? this.player.trappedTimer : 0,
      jellySlowTimer: this.player ? this.player.jellySlowTimer : 0,
      specialFish: firstSpecial
        ? {
            name: firstSpecial.name,
            timeLeft: firstSpecial.timeLeft,
            x: firstSpecial.x,
            y: firstSpecial.y,
          }
        : null,
      specialFishes: this.specialFishes.map((sf) => ({
        name: sf.name,
        timeLeft: sf.timeLeft,
        x: sf.x,
        y: sf.y,
      })),
      minimap: {
        arenaRadius: this.arenaRadius,
        stormRingRadius: this.stormRingRadius,
        player: this.player
          ? { x: this.player.x, y: this.player.y, angle: this.player.angle, alive: this.player.alive }
          : { x: 0, y: 0, angle: 0, alive: false },
        leader: leader ? { x: leader.x, y: leader.y, isPlayer: leader.isPlayer } : null,
        boss: boss ? { x: boss.x, y: boss.y } : null,
        topThree,
        powerUps: this.powerUps.map((pu) => ({ x: pu.x, y: pu.y, type: pu.type })),
        special: firstSpecial ? { x: firstSpecial.x, y: firstSpecial.y } : null,
        specials: this.specialFishes.map((sf) => ({ x: sf.x, y: sf.y })),
        treasureChests: this.treasureChests.map((c) => ({ x: c.x, y: c.y })),
        goldFish: this.goldFish.map((gf) => ({ x: gf.x, y: gf.y })),
        divers: this.divers.map((dv) => ({ x: dv.x, y: dv.y })),
        jellyfish: this.jellyfish.map((jf) => ({ x: jf.x, y: jf.y })),
        storms: this.waterStorms.map((st) => ({ x: st.x, y: st.y })),
        bots: this.sharks
          .filter((s) => s.alive && !s.isPlayer && !s.isBoss && !topThreeIds.has(s.id))
          .map((s) => ({
            x: s.x,
            y: s.y,
            big: this.player ? this.canEatShark(s, this.player, aliveSorted.length) : false,
            ally: Boolean(s.isAlly),
          })),
      },
      reviveAvailable: !this.reviveUsed,
      deathReason: this.deathReason,
      boostReady: Boolean(
        this.player && this.player.trappedTimer <= 0 && this.player.boostCooldown <= 0 && this.player.boostEnergy > 0,
      ),
      boostEnergy: this.player ? this.player.boostEnergy / 100 : 1,
      boostCooldown: this.player ? this.player.boostCooldown : 0,
      boostActive: Boolean(this.player && this.player.boosting && this.player.boostCooldown <= 0),
      playerEmoteCooldown: this.player ? this.player.emoteCooldown : 0,
    };
  }

  public drainEvents(): SimEvent[] {
    if (this.events.length === 0) return [];
    const copy = this.events;
    this.events = [];
    return copy;
  }
}

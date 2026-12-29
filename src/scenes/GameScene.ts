import Phaser from 'phaser';
import { getSkinById, SHARK_EMOTES, SHARK_SKINS } from '../data/catalog';
import { ARENA_RADIUS, ArenaSim } from '../game/ArenaSim';
import { buildFlippedFishTextures, buildRankCrownTextures, ensureSharkTexture, preloadCharacterSprites } from '../render/sharkTextures';
import { buildWorldTextures } from '../render/worldTextures';
import type { SoundSystem } from '../systems/sound';
import type { SaveManager } from '../systems/storage';
import type { EmoteId, GameModeId, HudSnapshot, SimEvent } from '../types';

interface SharkVisual {
  shadow: Phaser.GameObjects.Image;
  wakeV: Phaser.GameObjects.Image;
  body: Phaser.GameObjects.Image;
  aura: Phaser.GameObjects.Image;
  crown: Phaser.GameObjects.Image;
  emoteBubble: Phaser.GameObjects.Image;
  nameText: Phaser.GameObjects.Text;
  subText: Phaser.GameObjects.Text;
  facingLeft: boolean;
  rippleAccum: number;
}

interface WaterRippleFx {
  sprite: Phaser.GameObjects.Image;
  life: number;
  maxLife: number;
  startScaleX: number;
  startScaleY: number;
  endScaleX: number;
  endScaleY: number;
  maxAlpha: number;
}

interface BurstFx {
  sprite: Phaser.GameObjects.Image;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  vx: number;
  vy: number;
}

interface FloatTextFx {
  text: Phaser.GameObjects.Text;
  life: number;
  maxLife: number;
  vy: number;
}

function hexToInt(hex: string): number {
  return parseInt(hex.replace('#', ''), 16);
}

interface SpecialFishVisual {
  shadow: Phaser.GameObjects.Image;
  aura: Phaser.GameObjects.Image;
  sprite: Phaser.GameObjects.Image;
  stopwatch: Phaser.GameObjects.Image;
  timerText: Phaser.GameObjects.Text;
  bonusText: Phaser.GameObjects.Text;
  sparkles: Phaser.GameObjects.Image[];
}

interface AmbientBubbleFx {
  sprite: Phaser.GameObjects.Image;
  baseX: number;
  phase: number;
  vy: number;
  swayAmp: number;
  life: number;
  maxLife: number;
  scale: number;
}

export class GameScene extends Phaser.Scene {
  public sim: ArenaSim;
  public saveManager!: SaveManager;
  public soundSystem!: SoundSystem;
  public onHudUpdate?: (snap: HudSnapshot) => void;
  public onBanner?: (message: string) => void;
  public onRunEnded?: (summary: {
    rank: number;
    length: number;
    kills: number;
    coins: number;
    reason: string;
    canRevive: boolean;
    isVictory?: boolean;
  }) => void;

  private oceanTile!: Phaser.GameObjects.TileSprite;
  private causticTile!: Phaser.GameObjects.TileSprite;
  private causticTile2!: Phaser.GameObjects.TileSprite;
  private waveTile1!: Phaser.GameObjects.TileSprite;
  private waveTile2!: Phaser.GameObjects.TileSprite;
  private boundaryGfx!: Phaser.GameObjects.Graphics;
  private stormRingGfx!: Phaser.GameObjects.Graphics;
  private dangerHexGfx!: Phaser.GameObjects.Graphics;
  private warningArrows: Phaser.GameObjects.Image[] = [];

  private specialVisuals: SpecialFishVisual[] = [];

  private sharkVisuals = new Map<string, SharkVisual>();
  private wakePool: Phaser.GameObjects.Image[] = [];
  private waterRipples: WaterRippleFx[] = [];
  private lootPool: Phaser.GameObjects.Image[] = [];
  private fishPool: Phaser.GameObjects.Image[] = [];
  private jellyfishPool: Phaser.GameObjects.Image[] = [];
  private jellyfishGlowPool: Phaser.GameObjects.Image[] = [];
  private diverPool: Phaser.GameObjects.Image[] = [];
  private goldFishPool: Phaser.GameObjects.Image[] = [];
  private goldFishAuraPool: Phaser.GameObjects.Image[] = [];
  private stormOuterPool: Phaser.GameObjects.Image[] = [];
  private stormCorePool: Phaser.GameObjects.Image[] = [];
  private powerUpPool: Phaser.GameObjects.Image[] = [];
  private chestShadowPool: Phaser.GameObjects.Image[] = [];
  private chestAuraPool: Phaser.GameObjects.Image[] = [];
  private chestPool: Phaser.GameObjects.Image[] = [];
  private chestSparklePool: Phaser.GameObjects.Image[] = [];
  private reefSwayProps: Array<{ img: Phaser.GameObjects.Image; baseRot: number; phase: number }> = [];
  private trapTimerText!: Phaser.GameObjects.Text;
  private burstFx: BurstFx[] = [];
  private ambientBubbles: AmbientBubbleFx[] = [];
  private floatTexts: FloatTextFx[] = [];

  // Input state
  private joyAngle: number | null = null;
  private joyActive = false;
  private boostBtnHeld = false;
  private mouseSteerActive = false;
  private mouseWorldAngle: number | null = null;
  private mouseDownBoost = false;
  private cursors?: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd?: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
    SPACE: Phaser.Input.Keyboard.Key;
    SHIFT: Phaser.Input.Keyboard.Key;
  };

  private camX = 0;
  private camY = 0;
  private camZoom = 1;
  private userZoomOffset = 0;
  private hudEmitAccum = 0;
  private bubbleAccum = 0;
  private ambientBubbleAccum = 0;
  private boostSfxAccum = 0;
  private turnSplashAccum = 0;
  private wasBoosting = false;
  private resizeHandler?: (gameSize: Phaser.Structs.Size) => void;

  constructor() {
    super({ key: 'GameScene' });
    this.sim = new ArenaSim();
  }

  public initServices(saveManager: SaveManager, soundSystem: SoundSystem): void {
    this.saveManager = saveManager;
    this.soundSystem = soundSystem;
    this.saveManager.setActiveMatchProvider(() => this.sim.exportActiveMatch());
  }

  public setJoystickInput(angle: number | null, active: boolean): void {
    this.joyAngle = angle;
    this.joyActive = active;
  }

  public setBoostButton(held: boolean): void {
    this.boostBtnHeld = held;
  }

  public triggerPlayerEmote(emoteId: EmoteId): boolean {
    const ok = this.sim.triggerPlayerEmote(emoteId);
    if (ok) {
      this.soundSystem?.play('click', { volume: 0.48, rate: 1.25 });
      this.emitHud();
    }
    return ok;
  }

  public startRun(mode?: GameModeId): void {
    this.soundSystem?.unlockAndStartBgm();
    this.soundSystem?.play('click');
    this.soundSystem?.playWaterSplash(0.55);
    this.saveManager?.clearActiveMatch();
    const unlockedModes = this.saveManager?.data.unlockedModes ?? ['classic', 'duel', 'frenzy', 'leviathan', 'nightmare'];
    const requestedMode: GameModeId = mode ?? this.saveManager?.data.selectedMode ?? 'classic';
    const chosenMode: GameModeId = unlockedModes.includes(requestedMode) ? requestedMode : 'classic';
    if (this.saveManager) {
      this.saveManager.data.selectedMode = chosenMode;
    }
    let skinId = this.saveManager?.data.equippedSkin ?? 'crimson_apex';
    if (this.saveManager) {
      const unlocked = this.saveManager.data.unlockedSkins.includes(skinId);
      if (!unlocked) {
        const trials = this.saveManager.data.trialSkins ?? {};
        const remaining = trials[skinId] ?? 0;
        if (remaining > 0) {
          trials[skinId] = remaining - 1;
          if (trials[skinId] <= 0) {
            delete trials[skinId];
          }
          this.saveManager.data.trialSkins = trials;
        } else {
          skinId = 'crimson_apex';
          this.saveManager.data.equippedSkin = skinId;
        }
      }
    }
    const shopUpgrades = this.saveManager?.data.upgrades ?? { speed: 0, boost: 0, magnet: 0, coinBonus: 0 };
    const speedUpgradeLevel = shopUpgrades.speed ?? 0;
    const sharkUpgrades = this.saveManager?.data.sharkUpgrades ?? {
      swimSpeed: 1,
      boostDuration: 1,
      biteSize: 1,
      foodMagnet: 1,
      goldGreed: 1,
      dashPower: 1,
    };
    this.sim.startNewRun(skinId, speedUpgradeLevel, chosenMode, sharkUpgrades, shopUpgrades);
    if (this.boundaryGfx) {
      this.drawStaticArenaBoundary();
    }
    if (this.saveManager) {
      this.saveManager.data.gamesPlayed += 1;
      const daily = this.saveManager.getDailyProgress();
      daily.gamesPlayed += 1;
      if ((this.saveManager.data.bonusBoostCharges ?? 0) > 0 && this.sim.player) {
        this.saveManager.data.bonusBoostCharges = (this.saveManager.data.bonusBoostCharges ?? 1) - 1;
        this.sim.player.frenzyTimer = Math.max(this.sim.player.frenzyTimer, 15);
      }
      if ((this.saveManager.data.bonusShieldCharges ?? 0) > 0 && this.sim.player) {
        this.saveManager.data.bonusShieldCharges = (this.saveManager.data.bonusShieldCharges ?? 1) - 1;
        this.sim.player.ghostTimer = Math.max(this.sim.player.ghostTimer, 15);
        this.sim.player.spawnShieldTimer = Math.max(this.sim.player.spawnShieldTimer, 15);
      }
      this.saveManager.save();
      this.saveManager.saveActiveMatch(this.sim.exportActiveMatch());
    }
    this.camX = this.sim.player?.x ?? 0;
    this.camY = this.sim.player?.y ?? 0;
    this.userZoomOffset = 0;
    this.wasBoosting = false;
    this.emitHud();
  }

  public resumeSavedMatch(enterPaused = true): boolean {
    const snap = this.saveManager?.getActiveMatch();
    if (!snap) return false;
    const skinId = this.saveManager?.data.equippedSkin ?? snap.playerSkinId ?? 'crimson_apex';
    const shopUpgrades = this.saveManager?.data.upgrades ?? { speed: 0, boost: 0, magnet: 0, coinBonus: 0 };
    const sharkUpgrades = this.saveManager?.data.sharkUpgrades ?? {
      swimSpeed: 1,
      boostDuration: 1,
      biteSize: 1,
      foodMagnet: 1,
      goldGreed: 1,
      dashPower: 1,
    };
    const ok = this.sim.restoreActiveMatch(snap, skinId, shopUpgrades, sharkUpgrades);
    if (!ok) {
      this.saveManager?.clearActiveMatch();
      return false;
    }
    if (this.boundaryGfx) {
      this.drawStaticArenaBoundary();
    }
    if (this.textures) {
      this.refreshPlayerCosmetics();
    }
    this.camX = this.sim.player?.x ?? 0;
    this.camY = this.sim.player?.y ?? 0;
    this.userZoomOffset = 0;
    this.wasBoosting = false;
    this.sim.screen = enterPaused ? 'paused' : 'playing';
    this.emitHud();
    return true;
  }

  public reviveRun(): void {
    this.soundSystem?.play('powerup');
    this.soundSystem?.playWaterSplash(0.75);
    this.sim.revivePlayer();
    if (this.sim.player) {
      this.camX = this.sim.player.x;
      this.camY = this.sim.player.y;
    }
    this.saveManager?.saveActiveMatch(this.sim.exportActiveMatch());
    this.emitHud();
  }

  /** Pauses and returns to lobby while preserving the active match snapshot so the player can resume later. */
  public pauseAndReturnToLobby(): void {
    this.soundSystem?.play('click');
    const snap = this.sim.exportActiveMatch();
    if (snap && this.saveManager) {
      if (this.sim.maxPlayerLength > this.saveManager.data.bestLength) {
        this.saveManager.data.bestLength = this.sim.maxPlayerLength;
      }
      const daily = this.saveManager.getDailyProgress();
      if (this.sim.maxPlayerLength > daily.bestLength) {
        daily.bestLength = this.sim.maxPlayerLength;
      }
      this.saveManager.save();
      this.saveManager.saveActiveMatch(snap);
    }
    this.sim.initLobbyWorld();
    this.emitHud();
  }

  public returnToLobby(): void {
    this.soundSystem?.play('click');
    this.saveManager?.clearActiveMatch();
    this.commitRunStats();
    this.sim.initLobbyWorld();
    this.emitHud();
  }

  public pauseGame(): void {
    if (this.sim.screen === 'playing') {
      this.sim.screen = 'paused';
      this.saveManager?.saveActiveMatch(this.sim.exportActiveMatch());
      this.emitHud();
    }
  }

  public resumeGame(): void {
    if (this.sim.screen === 'paused') {
      if (this.saveManager) {
        this.sim.syncPlayerUpgrades(this.saveManager.data.upgrades, this.saveManager.data.sharkUpgrades);
        this.refreshPlayerCosmetics();
      }
      this.sim.screen = 'playing';
      this.saveManager?.saveActiveMatch(this.sim.exportActiveMatch());
      this.emitHud();
    }
  }

  /** Previews total match coins (current runCoins + match completion bonus) without committing yet. */
  public previewMatchTotalCoins(): number {
    const greedMult = 1 + this.sim.playerSharkUpgrades.goldGreed * 0.05;
    const shopCoinMult = 1 + this.sim.playerCoinBonusUpgradeLevel * 0.1;
    const bonus = Math.round(300 * greedMult * shopCoinMult);
    return this.sim.runCoins + bonus;
  }

  /** Awards the 300 Gold Coin & 15 Gem match completion reward (once per match) and commits earned currencies to save. */
  public finalizeMatchAndCommit(): number {
    this.saveManager?.clearActiveMatch();
    this.sim.awardMatchCompletionBonus();
    return this.commitRunStats(false);
  }

  public grantExtraCoins(amount: number): void {
    if (!this.saveManager || amount <= 0) return;
    this.saveManager.data.coins += amount;
    this.saveManager.save();
  }

  public commitRunStats(doubleCoins = false): number {
    if (!this.saveManager) return 0;
    if (this.sim.player) {
      this.saveManager.recordLastMatchLeaderboard(this.sim.getMatchStandings());
    }
    const earned = this.sim.runCoins * (doubleCoins ? 2 : 1);
    if (earned > 0) {
      this.saveManager.data.coins += earned;
      this.saveManager.data.xp += Math.round(earned * 0.5 + (this.sim.player?.kills ?? 0) * 35);
      this.sim.runCoins = 0;
    }
    if (this.sim.runGems > 0) {
      this.saveManager.data.gems = (this.saveManager.data.gems ?? 0) + this.sim.runGems;
      this.sim.runGems = 0;
    }
    if (this.sim.maxPlayerLength > this.saveManager.data.bestLength) {
      this.saveManager.data.bestLength = this.sim.maxPlayerLength;
    }
    const daily = this.saveManager.getDailyProgress();
    if (this.sim.maxPlayerLength > daily.bestLength) {
      daily.bestLength = this.sim.maxPlayerLength;
    }
    this.saveManager.save();
    return earned;
  }

  public refreshPlayerCosmetics(): void {
    if (!this.saveManager) return;
    const skin = getSkinById(this.saveManager.data.equippedSkin);
    ensureSharkTexture(this, skin);
    this.sim.setPlayerCosmetics(skin.id);
  }

  preload(): void {
    preloadCharacterSprites(this);
  }

  create(): void {
    // Reset all scene display-object pools cleanly for singleton scene.restart() safety
    this.sharkVisuals.clear();
    this.wakePool = [];
    this.waterRipples = [];
    this.lootPool = [];
    this.fishPool = [];
    this.jellyfishPool = [];
    this.jellyfishGlowPool = [];
    this.diverPool = [];
    this.goldFishPool = [];
    this.goldFishAuraPool = [];
    this.stormOuterPool = [];
    this.stormCorePool = [];
    this.powerUpPool = [];
    this.chestShadowPool = [];
    this.chestAuraPool = [];
    this.chestPool = [];
    this.chestSparklePool = [];
    this.reefSwayProps = [];
    this.burstFx = [];
    this.ambientBubbles = [];
    this.floatTexts = [];
    this.warningArrows = [];
    this.specialVisuals = [];

    // Build metallic Silver & Bronze crowns from crown_gold.png before fallback world textures
    buildRankCrownTextures(this);
    // Build procedural ocean, caustics, foam wakes, loot, storms, and glow textures (preserving preloaded raster characters)
    buildWorldTextures(this);
    buildFlippedFishTextures(this);
    for (let i = 0; i < Math.min(7, SHARK_SKINS.length); i++) {
      ensureSharkTexture(this, SHARK_SKINS[i]);
    }
    if (this.saveManager) {
      ensureSharkTexture(this, getSkinById(this.saveManager.data.equippedSkin));
    }

    // 1. Ocean Grid Background & Dual-Layered Sunlit Water Caustics
    this.oceanTile = this.add
      .tileSprite(this.scale.width * 0.5, this.scale.height * 0.5, this.scale.width, this.scale.height, 'ocean_tile')
      .setOrigin(0.5, 0.5)
      .setScrollFactor(0)
      .setDepth(0);

    this.causticTile = this.add
      .tileSprite(this.scale.width * 0.5, this.scale.height * 0.5, this.scale.width, this.scale.height, 'caustic_tile')
      .setOrigin(0.5, 0.5)
      .setScrollFactor(0)
      .setAlpha(0.4)
      .setTileScale(1.3, 1.3)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(1);

    this.causticTile2 = this.add
      .tileSprite(this.scale.width * 0.5, this.scale.height * 0.5, this.scale.width, this.scale.height, 'caustic_tile')
      .setOrigin(0.5, 0.5)
      .setScrollFactor(0)
      .setAlpha(0.24)
      .setTileScale(1.9, 1.9)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(1.5);

    // Big dynamic ocean surface wave swell layers rolling across the arena
    this.waveTile1 = this.add
      .tileSprite(this.scale.width * 0.5, this.scale.height * 0.5, this.scale.width, this.scale.height, 'ocean_waves_tile')
      .setOrigin(0.5, 0.5)
      .setScrollFactor(0)
      .setAlpha(0.42)
      .setTileScale(1.75, 1.75)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(3.2);

    this.waveTile2 = this.add
      .tileSprite(this.scale.width * 0.5, this.scale.height * 0.5, this.scale.width, this.scale.height, 'ocean_waves_tile')
      .setOrigin(0.5, 0.5)
      .setScrollFactor(0)
      .setAlpha(0.26)
      .setTileScale(2.55, 2.35)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(3.5);

    // 2. Lush Deep Coral Silhouettes + Rich Stylized 2.5D Coral Reefs, Seaweed Leaves & Underwater Flowers
    const coralCount = 120;
    for (let i = 0; i < coralCount; i++) {
      const a = (i / coralCount) * Math.PI * 2 + (i % 7) * 0.13;
      const r = 340 + ((i * 1973) % (ARENA_RADIUS - 650));
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      this.add
        .image(x, y, `coral_${i % 3}`)
        .setScale(1.0 + (i % 4) * 0.35)
        .setRotation((i * 1.1) % (Math.PI * 2))
        .setAlpha(0.54)
        .setDepth(2);
    }

    // Scatter lush ocean-floor coral reef clusters, swaying coral leaves/seaweed, and vibrant underwater flowers
    const reefKeys = ['reef_coral_cluster', 'reef_seaweed_leaves', 'reef_underwater_flowers'] as const;
    const flowerTints = [0xffffff, 0xffd4f5, 0xd4fff2, 0xffe8b8, 0xd6e8ff];
    const totalReefProps = 260;
    for (let i = 0; i < totalReefProps; i++) {
      const goldenAngle = i * 2.3999632297; // Fibonacci spiral for natural even spread across the ocean floor
      const normR = Math.sqrt((i + 0.5) / totalReefProps);
      const r = 150 + normR * (ARENA_RADIUS - 420);
      const x = Math.cos(goldenAngle) * r;
      const y = Math.sin(goldenAngle) * r;
      const kindIdx = i % 3;
      const texKey = reefKeys[kindIdx];
      if (!this.textures.exists(texKey)) continue;

      const scale = kindIdx === 0 ? 0.58 + (i % 4) * 0.14 : kindIdx === 1 ? 0.5 + (i % 3) * 0.12 : 0.48 + (i % 4) * 0.1;
      const baseRot = kindIdx === 1 ? ((i % 5) - 2) * 0.15 : ((i * 0.73) % (Math.PI * 2));
      const img = this.add
        .image(x, y, texKey)
        .setScale(scale)
        .setRotation(baseRot)
        .setAlpha(kindIdx === 0 ? 0.8 : 0.76)
        .setDepth(2.2 + kindIdx * 0.15);

      if (kindIdx === 2) {
        img.setTint(flowerTints[i % flowerTints.length]);
      }

      if (kindIdx === 1 || kindIdx === 2) {
        this.reefSwayProps.push({ img, baseRot, phase: i * 0.9 });
      }
    }

    // 3. Glowing Red/Coral Arena Boundary Wall + Dynamic Hex-Grid Danger Zone + Tidal Royale Electric Storm Ring
    this.dangerHexGfx = this.add.graphics().setDepth(4.5);
    this.boundaryGfx = this.add.graphics().setDepth(5);
    this.stormRingGfx = this.add.graphics().setDepth(5.5);
    this.drawStaticArenaBoundary();

    for (let i = 0; i < 3; i++) {
      const arr = this.add.image(0, 0, 'warning_arrow').setDepth(6).setVisible(false);
      this.warningArrows.push(arr);
    }

    // Floating Water Storm trap countdown text (shown above player shark when trapped for 5s)
    this.trapTimerText = this.add
      .text(0, 0, '🌀 5.0s', {
        fontFamily: '"Lilita One", sans-serif',
        fontSize: '26px',
        color: '#8cf9ff',
        stroke: '#042645',
        strokeThickness: 6,
      })
      .setOrigin(0.5)
      .setDepth(33)
      .setVisible(false);

    // 4. Pool of 3 simultaneous 30-Second Special Fish visuals (no arrival warning banner!)
    for (let sIdx = 0; sIdx < 3; sIdx++) {
      const shadow = this.add
        .image(0, 0, 'special_golden_tuna')
        .setDepth(26)
        .setTint(0x031829)
        .setAlpha(0.24)
        .setVisible(false);
      const aura = this.add
        .image(0, 0, 'special_golden_aura')
        .setDepth(27)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setVisible(false);
      const sprite = this.add.image(0, 0, 'special_golden_tuna').setDepth(28).setVisible(false);
      const sparkles: Phaser.GameObjects.Image[] = [];
      for (let i = 0; i < 4; i++) {
        const sp = this.add.image(0, 0, 'sparkle_star').setDepth(29).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
        sparkles.push(sp);
      }
      const stopwatch = this.add.image(0, 0, 'stopwatch_badge').setDepth(30).setScale(0.64).setVisible(false);
      const timerText = this.add
        .text(0, 0, '30s', {
          fontFamily: '"Lilita One", sans-serif',
          fontSize: '22px',
          color: '#ffffff',
          stroke: '#5c2a00',
          strokeThickness: 5,
        })
        .setOrigin(0.5)
        .setDepth(31)
        .setVisible(false);
      const bonusText = this.add
        .text(0, 0, '+8X GROWTH!', {
          fontFamily: '"Lilita One", sans-serif',
          fontSize: '20px',
          color: '#ffe866',
          stroke: '#3a1b00',
          strokeThickness: 6,
        })
        .setOrigin(0.5)
        .setDepth(31)
        .setVisible(false);

      this.specialVisuals.push({ shadow, aura, sprite, stopwatch, timerText, bonusText, sparkles });
    }

    // 5. Desktop Keyboard, Mouse Steering & Scroll-Wheel Camera Zoom-Out
    if (this.input.keyboard) {
      this.cursors = this.input.keyboard.createCursorKeys();
      this.wasd = {
        W: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.W),
        A: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.A),
        S: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.S),
        D: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.D),
        SPACE: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE),
        SHIFT: this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SHIFT),
      };
      this.input.keyboard.on('keydown-ESC', () => {
        if (this.sim.screen === 'playing') this.pauseGame();
        else if (this.sim.screen === 'paused') this.resumeGame();
      });
      const digitKeys = ['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN'] as const;
      digitKeys.forEach((dk, idx) => {
        this.input.keyboard?.on(`keydown-${dk}`, () => {
          if (this.sim.screen === 'playing' && SHARK_EMOTES[idx]) {
            this.triggerPlayerEmote(SHARK_EMOTES[idx].id);
          }
        });
      });
    }

    this.input.on('wheel', (_pointer: Phaser.Input.Pointer, _gos: unknown, _dx: number, dy: number) => {
      if (this.sim.screen !== 'playing') return;
      // Scroll down to zoom out wider, scroll up to zoom back in
      this.userZoomOffset = Phaser.Math.Clamp(this.userZoomOffset - Math.sign(dy) * 0.055, -0.26, 0.15);
    });

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (this.sim.screen !== 'playing' || this.joyActive) return;
      if (!pointer.wasTouch) {
        this.mouseSteerActive = true;
        const dx = pointer.x - this.scale.width * 0.5;
        const dy = pointer.y - this.scale.height * 0.5;
        if (dx * dx + dy * dy > 100) {
          this.mouseWorldAngle = Math.atan2(dy, dx);
        }
      }
    });
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      this.soundSystem?.unlockAndStartBgm();
      if (this.sim.screen === 'playing' && !pointer.wasTouch) {
        this.mouseDownBoost = true;
      }
    });
    this.input.on('pointerup', () => {
      this.mouseDownBoost = false;
    });

    // Responsive Layout Handler
    this.applyResize(this.scale.width, this.scale.height);
    this.resizeHandler = (gameSize: Phaser.Structs.Size) => {
      this.applyResize(gameSize.width, gameSize.height);
    };
    this.scale.on('resize', this.resizeHandler);
    this.events.once('shutdown', () => {
      if (this.resizeHandler) this.scale.off('resize', this.resizeHandler);
    });

    // If the player stopped/reloaded mid-match, restore their exact match in paused state so nothing resets to 0
    if (this.saveManager?.hasActiveMatch()) {
      this.resumeSavedMatch(true);
    }
  }

  private applyResize(w: number, h: number): void {
    if (!this.oceanTile) return;
    this.oceanTile.setPosition(w * 0.5, h * 0.5);
    this.causticTile.setPosition(w * 0.5, h * 0.5);
    this.causticTile2.setPosition(w * 0.5, h * 0.5);
    this.waveTile1?.setPosition(w * 0.5, h * 0.5);
    this.waveTile2?.setPosition(w * 0.5, h * 0.5);
  }

  private drawStaticArenaBoundary(): void {
    const r = this.sim.arenaRadius;
    this.boundaryGfx.clear();
    // Outer deep coral-red danger zone backdrop
    this.boundaryGfx.lineStyle(320, 0x7d1c36, 0.42);
    this.boundaryGfx.strokeCircle(0, 0, r + 160);
    // Wide outer red glow
    this.boundaryGfx.lineStyle(46, 0xff3b4e, 0.28);
    this.boundaryGfx.strokeCircle(0, 0, r + 8);
    // Vibrant red laser wall
    this.boundaryGfx.lineStyle(16, 0xff4d5a, 0.92);
    this.boundaryGfx.strokeCircle(0, 0, r);
    // Hot white-pink inner laser core
    this.boundaryGfx.lineStyle(5, 0xffe6e9, 0.98);
    this.boundaryGfx.strokeCircle(0, 0, r);
  }

  private drawTidalStormRing(): void {
    this.stormRingGfx.clear();
    const r = this.sim.stormRingRadius;
    if (this.sim.screen === 'title' || r === null) return;

    const pulse = 0.72 + Math.sin(this.sim.elapsed * 6.5) * 0.22;
    // Outer electric violet storm haze
    this.stormRingGfx.lineStyle(68, 0x6f42ff, 0.24 * pulse);
    this.stormRingGfx.strokeCircle(0, 0, r + 32);
    // Electric cyan glow ring
    this.stormRingGfx.lineStyle(22, 0x36e6ff, 0.72 * pulse);
    this.stormRingGfx.strokeCircle(0, 0, r);
    // Crackling white-cyan core
    this.stormRingGfx.lineStyle(6, 0xe8fdff, 0.96);
    this.stormRingGfx.strokeCircle(0, 0, r);
  }

  private updateDangerBoundaryExtras(minX: number, maxX: number, minY: number, maxY: number): void {
    this.dangerHexGfx.clear();
    this.drawTidalStormRing();
    const arenaR = this.sim.arenaRadius;
    const camDist = Math.hypot(this.camX, this.camY);
    const nearEdge = camDist > arenaR - 1550;

    if (!nearEdge) {
      for (const arr of this.warningArrows) arr.setVisible(false);
      return;
    }

    // Draw crisp coral-red hexagonal danger grid ONLY outside arenaR inside camera bounds
    const hexR = 46;
    const dxStep = hexR * 1.5;
    const dyStep = hexR * Math.sqrt(3);
    const startCol = Math.floor((minX - hexR) / dxStep);
    const endCol = Math.ceil((maxX + hexR) / dxStep);
    const startRow = Math.floor((minY - hexR) / dyStep);
    const endRow = Math.ceil((maxY + hexR) / dyStep);

    this.dangerHexGfx.lineStyle(2.5, 0xff7a88, 0.48);
    const minOuterSq = (arenaR + 12) * (arenaR + 12);
    const maxOuterSq = (arenaR + 460) * (arenaR + 460);

    for (let col = startCol; col <= endCol; col++) {
      const cx = col * dxStep;
      const yOffset = (col & 1) !== 0 ? dyStep * 0.5 : 0;
      for (let row = startRow; row <= endRow; row++) {
        const cy = row * dyStep + yOffset;
        const dSq = cx * cx + cy * cy;
        if (dSq < minOuterSq || dSq > maxOuterSq) continue;

        this.dangerHexGfx.beginPath();
        for (let s = 0; s < 6; s++) {
          const a = (s * Math.PI) / 3;
          const vx = cx + Math.cos(a) * (hexR - 2);
          const vy = cy + Math.sin(a) * (hexR - 2);
          if (s === 0) this.dangerHexGfx.moveTo(vx, vy);
          else this.dangerHexGfx.lineTo(vx, vy);
        }
        this.dangerHexGfx.closePath();
        this.dangerHexGfx.strokePath();
      }
    }

    // Position 3 pulsing inward-pointing red warning arrows along the wall nearest the camera
    const baseAngle = Math.atan2(this.camY, this.camX);
    const pulse = 0.58 + Math.sin(this.sim.elapsed * 7.5) * 0.35;
    const bobOffset = Math.sin(this.sim.elapsed * 7.5) * 14;
    const arrowR = arenaR + 95 + bobOffset;

    for (let i = 0; i < this.warningArrows.length; i++) {
      const offsetAngle = (i - 1) * 0.045;
      const a = baseAngle + offsetAngle;
      const ax = Math.cos(a) * arrowR;
      const ay = Math.sin(a) * arrowR;
      const inView = ax >= minX - 80 && ax <= maxX + 80 && ay >= minY - 80 && ay <= maxY + 80;
      this.warningArrows[i]
        .setVisible(inView)
        .setPosition(ax, ay)
        .setRotation(a + Math.PI) // Point inward toward arena center
        .setAlpha(pulse)
        .setScale(0.75);
    }
  }

  private pollInputs(): void {
    if (this.sim.screen !== 'playing' || !this.sim.player || !this.sim.player.alive) return;

    let targetAngle: number | null = null;
    let boosting = this.boostBtnHeld || this.mouseDownBoost;

    if (this.joyActive && this.joyAngle !== null) {
      targetAngle = this.joyAngle;
      this.mouseSteerActive = false;
    } else {
      let kx = 0;
      let ky = 0;
      if (this.cursors?.left.isDown || this.wasd?.A.isDown) kx -= 1;
      if (this.cursors?.right.isDown || this.wasd?.D.isDown) kx += 1;
      if (this.cursors?.up.isDown || this.wasd?.W.isDown) ky -= 1;
      if (this.cursors?.down.isDown || this.wasd?.S.isDown) ky += 1;
      if (kx !== 0 || ky !== 0) {
        targetAngle = Math.atan2(ky, kx);
        this.mouseSteerActive = false;
      } else if (this.mouseSteerActive && this.mouseWorldAngle !== null) {
        targetAngle = this.mouseWorldAngle;
      }

      if (this.wasd?.SPACE.isDown || this.wasd?.SHIFT.isDown) {
        boosting = true;
      }

      const pads = navigator.getGamepads?.();
      if (pads) {
        for (const pad of pads) {
          if (!pad) continue;
          const ax = pad.axes[0] ?? 0;
          const ay = pad.axes[1] ?? 0;
          if (ax * ax + ay * ay > 0.06) {
            targetAngle = Math.atan2(ay, ax);
          }
          if (pad.buttons[0]?.pressed || pad.buttons[7]?.pressed) {
            boosting = true;
          }
          break;
        }
      }
    }

    this.sim.setPlayerInput(targetAngle, boosting);
  }

  public stepSimulation(seconds: number): void {
    const fixedDt = 1 / 60;
    let rem = seconds;
    while (rem > 0.0001) {
      const dt = Math.min(rem, fixedDt);
      this.sim.step(dt);
      this.handleSimEvents(this.sim.drainEvents());
      rem -= dt;
    }
    this.syncVisuals(0.016);
    this.emitHud();
  }

  update(_time: number, deltaMs: number): void {
    const dt = Math.min(deltaMs / 1000, 0.05);

    this.pollInputs();
    this.sim.step(dt);
    this.handleSimEvents(this.sim.drainEvents());
    this.syncVisuals(dt);

    // Emit HUD snapshot at ~15 Hz to keep DOM lightweight
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.065) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private emitHud(): void {
    if (!this.onHudUpdate) return;
    const savedCoins = this.saveManager?.data.coins ?? 0;
    this.onHudUpdate(this.sim.getHudSnapshot(savedCoins));
  }

  private handleSimEvents(events: SimEvent[]): void {
    for (const ev of events) {
      if (ev.type === 'eat') {
        if (ev.eatKind === 'fish' || ev.eatKind === 'crunch_loot') {
          this.soundSystem?.playCrunchBite('light');
          if (ev.eatKind === 'fish') {
            this.spawnSplashRing(ev.x, ev.y, 0.72);
          }
          if (ev.coinGain && ev.coinGain > 0) {
            this.soundSystem?.play('coin', { volume: 0.28, jitter: 0.14, minGapMs: 85 });
          }
        } else if (ev.coinGain && ev.coinGain > 0) {
          this.soundSystem?.play('coin', { volume: 0.42, jitter: 0.12 });
          this.soundSystem?.playWaterSplash(0.28);
        } else {
          this.soundSystem?.play('eat', { volume: 0.34, jitter: 0.15 });
        }
      } else if (ev.type === 'chomp') {
        this.spawnSplashRing(ev.x, ev.y, 1.95);
        this.spawnBurstStar(ev.x, ev.y, 1.45);
        if (ev.isPlayerInvolved) {
          this.soundSystem?.playChompSplash();
          this.cameras.main.shake(175, 0.0085);
          navigator.vibrate?.(22);
          if (this.saveManager && ev.killerName === 'YOU') {
            this.saveManager.data.totalKills += 1;
            const daily = this.saveManager.getDailyProgress();
            daily.kills += 1;
            this.saveManager.save();
          }
          if (ev.text) this.spawnFloatText(ev.x, ev.y - 38, ev.text, ev.color ?? '#ffdd33', 30);
        }
      } else if (ev.type === 'busted') {
        this.spawnBurstStar(ev.x, ev.y, 1.75);
        this.spawnSplashRing(ev.x, ev.y, 2.1);
        if (ev.isPlayerInvolved) {
          this.soundSystem?.play('busted', { volume: 0.75 });
          this.soundSystem?.playCelebrationChime(false);
          this.cameras.main.shake(220, 0.011);
          navigator.vibrate?.(30);
          if (this.saveManager && ev.killerName === 'YOU') {
            this.saveManager.data.totalKills += 1;
            const daily = this.saveManager.getDailyProgress();
            daily.kills += 1;
            this.saveManager.save();
          }
          if (ev.text) this.spawnFloatText(ev.x, ev.y - 42, ev.text, ev.color ?? '#ffcf2b', 34);
        }
      } else if (ev.type === 'jelly_sting') {
        this.spawnSplashRing(ev.x, ev.y, 1.65);
        this.spawnBurstStar(ev.x, ev.y, 1.25);
        if (ev.isPlayerInvolved) {
          this.soundSystem?.playJellyZap();
          this.cameras.main.shake(200, 0.01);
          navigator.vibrate?.(28);
          if (ev.text) this.spawnFloatText(ev.x, ev.y - 40, ev.text, ev.color ?? '#f58cff', 28);
        }
      } else if (ev.type === 'diver_eaten') {
        this.spawnBurstStar(ev.x, ev.y, 1.65);
        this.spawnSplashRing(ev.x, ev.y, 1.95);
        if (ev.isPlayerInvolved) {
          this.soundSystem?.playChompSplash();
          this.soundSystem?.playCelebrationChime(false);
          this.cameras.main.shake(170, 0.0085);
          navigator.vibrate?.(24);
          if (ev.text) this.spawnFloatText(ev.x, ev.y - 44, ev.text, ev.color ?? '#5ef8ff', 31);
        }
      } else if (ev.type === 'clash') {
        this.spawnSplashRing(ev.x, ev.y, 1.5);
        if (ev.isPlayerInvolved) {
          this.soundSystem?.play('clash', { volume: 0.6 });
          this.soundSystem?.playWaterSplash(0.65);
          this.cameras.main.shake(110, 0.005);
          if (ev.text) this.spawnFloatText(ev.x, ev.y - 30, ev.text, ev.color ?? '#7be8ff', 24);
        }
      } else if (ev.type === 'powerup') {
        this.spawnSplashRing(ev.x, ev.y, 1.55);
        if (ev.isPlayerInvolved) {
          this.soundSystem?.play('powerup', { volume: 0.78 });
          this.soundSystem?.playWaterSplash(0.5);
          if (ev.text) this.spawnFloatText(ev.x, ev.y - 40, ev.text, ev.color ?? '#ffffff', 28);
        }
      } else if (ev.type === 'special_eaten') {
        this.spawnBurstStar(ev.x, ev.y, 2.0);
        this.spawnSplashRing(ev.x, ev.y, 2.45);
        if (ev.isPlayerInvolved) {
          this.soundSystem?.playCrunchBite('heavy');
          this.soundSystem?.playCelebrationChime(true);
          this.cameras.main.shake(240, 0.012);
          if (this.saveManager) {
            this.saveManager.data.specialFishEaten += 1;
            const daily = this.saveManager.getDailyProgress();
            daily.specialFishEaten += 1;
            this.saveManager.save();
          }
          if (ev.text) this.spawnFloatText(ev.x, ev.y - 48, ev.text, '#ffe84d', 36);
        }
      } else if (ev.type === 'gold_fish_eaten') {
        this.spawnBurstStar(ev.x, ev.y, 1.55);
        this.spawnSplashRing(ev.x, ev.y, 1.85);
        if (ev.isPlayerInvolved) {
          this.soundSystem?.playCrunchBite('medium');
          this.soundSystem?.playCelebrationChime(false);
          this.soundSystem?.play('coin', { volume: 0.55, jitter: 0.08 });
          this.cameras.main.shake(150, 0.0075);
          navigator.vibrate?.(20);
          if (ev.text) this.spawnFloatText(ev.x, ev.y - 44, ev.text, '#ffe44d', 31);
        }
      } else if (ev.type === 'chest_opened') {
        this.spawnBurstStar(ev.x, ev.y, 1.95);
        this.spawnSplashRing(ev.x, ev.y, 2.25);
        this.spawnTreasureBurst(ev.x, ev.y);
        if (ev.isPlayerInvolved) {
          this.soundSystem?.playTreasureChestOpen();
          this.cameras.main.shake(210, 0.011);
          navigator.vibrate?.(28);
          if (this.saveManager && ev.gemGain && ev.gemGain > 0) {
            this.saveManager.data.gems = (this.saveManager.data.gems ?? 0) + ev.gemGain;
            this.saveManager.save();
          }
          if (ev.text) this.spawnFloatText(ev.x, ev.y - 48, ev.text, ev.color ?? '#ffe44d', 34);
        }
      } else if (ev.type === 'storm_trap') {
        this.spawnSplashRing(ev.x, ev.y, 1.9);
        if (ev.isPlayerInvolved) {
          this.soundSystem?.playWaterSplash(0.95);
          this.soundSystem?.play('alert', { volume: 0.65 });
          this.cameras.main.shake(220, 0.011);
          navigator.vibrate?.(35);
          if (ev.text) this.spawnFloatText(ev.x, ev.y - 54, ev.text, '#7ef9ff', 28);
        }
      } else if (ev.type === 'storm_release') {
        this.spawnSplashRing(ev.x, ev.y, 1.55);
        if (ev.isPlayerInvolved) {
          this.soundSystem?.playBoostSwoosh();
          if (ev.text) this.spawnFloatText(ev.x, ev.y - 44, ev.text, '#7ef9ff', 26);
        }
      } else if (ev.type === 'ally_eaten') {
        this.soundSystem?.play('alert', { volume: 0.65 });
        this.cameras.main.shake(180, 0.008);
        this.spawnBurstStar(ev.x, ev.y, 1.4);
        this.spawnSplashRing(ev.x, ev.y, 1.5);
        this.onBanner?.(ev.text ?? 'ALLY EATEN! SQUAD WEAKENED!');
      } else if (ev.type === 'crown_change' || ev.type === 'evolution') {
        if (ev.isPlayerInvolved && ev.text) {
          if (ev.text.includes('LOST')) {
            this.soundSystem?.play('alert', { volume: 0.55 });
          } else {
            this.soundSystem?.playCelebrationChime(false);
          }
          this.spawnFloatText(ev.x, ev.y - 52, ev.text, ev.color ?? '#ffe44d', 30);
          if (ev.subText) {
            this.onBanner?.(ev.subText);
          }
        }
      } else if (ev.type === 'player_death') {
        this.soundSystem?.play('gameover', { volume: 0.85 });
        this.soundSystem?.playWaterSplash(0.95);
        this.cameras.main.shake(300, 0.016);
        this.saveManager?.clearActiveMatch();
        if (this.saveManager) {
          this.saveManager.recordLastMatchLeaderboard(this.sim.getMatchStandings());
        }
        const lb = this.sim.getLeaderboard();
        const rank = lb.length + 1;
        this.onRunEnded?.({
          rank,
          length: this.sim.maxPlayerLength,
          kills: this.sim.player?.kills ?? 0,
          coins: this.sim.runCoins,
          reason: this.sim.deathReason,
          canRevive: !this.sim.reviveUsed,
          isVictory: false,
        });
      } else if (ev.type === 'player_victory') {
        this.soundSystem?.playCelebrationChime(true);
        this.saveManager?.clearActiveMatch();
        if (this.sim.mode === 'leviathan') {
          // Dramatic boss explosion!
          this.cameras.main.shake(420, 0.02);
          for (let k = 0; k < 5; k++) {
            const a = (k / 5) * Math.PI * 2;
            const bx = ev.x + Math.cos(a) * (k === 0 ? 0 : 95);
            const by = ev.y + Math.sin(a) * (k === 0 ? 0 : 95);
            this.spawnBurstStar(bx, by, k === 0 ? 2.8 : 1.7);
            this.spawnSplashRing(bx, by, k === 0 ? 3.0 : 1.8);
          }
          this.onBanner?.('LEVIATHAN SLAIN — VICTORY! +3,500 COINS!');
        } else {
          this.spawnBurstStar(ev.x, ev.y, 2.2);
          this.spawnSplashRing(ev.x, ev.y, 2.6);
        }
        if (ev.text) this.spawnFloatText(ev.x, ev.y - 54, ev.text, '#ffe44d', 36);
        if (this.saveManager) {
          this.saveManager.recordLastMatchLeaderboard(this.sim.getMatchStandings());
        }
        this.onRunEnded?.({
          rank: 1,
          length: this.sim.maxPlayerLength,
          kills: this.sim.player?.kills ?? 0,
          coins: this.sim.runCoins,
          reason: this.sim.deathReason,
          canRevive: false,
          isVictory: true,
        });
      }
    }
  }

  private spawnSplashRing(x: number, y: number, scale: number): void {
    if (this.burstFx.length > 72) return;
    const sp = this.add.image(x, y, 'splash_ring').setDepth(35).setAlpha(0.96);
    // splash_ring is 256x256 POT (2x resolution), so 0.78x here yields ~1.56x bigger crisp foamy waves
    this.burstFx.push({
      sprite: sp,
      life: 0,
      maxLife: 0.48,
      startScale: 0.24 * scale,
      endScale: 1.24 * scale,
      vx: 0,
      vy: 0,
    });
  }

  private spawnBurstStar(x: number, y: number, scale: number): void {
    if (this.burstFx.length > 72) return;
    const sp = this.add.image(x, y, 'burst_star').setDepth(34).setAlpha(1);
    this.burstFx.push({
      sprite: sp,
      life: 0,
      maxLife: 0.42,
      startScale: 0.3 * scale,
      endScale: 1.6 * scale,
      vx: 0,
      vy: 0,
    });
  }

  private spawnTreasureBurst(x: number, y: number): void {
    const count = 14;
    for (let i = 0; i < count; i++) {
      if (this.burstFx.length > 104) break;
      const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.28;
      const speed = 135 + Math.random() * 195;
      const tex = i % 3 === 0 ? 'loot_gem' : i % 3 === 1 ? 'loot_coin' : 'sparkle_star';
      const sp = this.add
        .image(x, y, tex)
        .setDepth(36)
        .setRotation(Math.random() * Math.PI * 2)
        .setAlpha(1);
      if (tex === 'loot_gem' && i % 2 === 0) {
        sp.setTint(0xff66e0); // Magenta & cyan jewel mix matching the chest!
      }
      this.burstFx.push({
        sprite: sp,
        life: 0,
        maxLife: 0.62 + Math.random() * 0.24,
        startScale: tex === 'sparkle_star' ? 0.55 : 0.72,
        endScale: 0.16,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
      });
    }
  }

  private spawnBubble(x: number, y: number, vx: number, vy: number): void {
    if (this.burstFx.length > 92) return;
    const sp = this.add.image(x, y, 'bubble').setDepth(18).setAlpha(0.85);
    this.burstFx.push({
      sprite: sp,
      life: 0,
      maxLife: 0.58,
      startScale: 0.38 + Math.random() * 0.48,
      endScale: 0.14,
      vx,
      vy,
    });
  }

  private spawnAmbientBubble(x: number, y: number): void {
    if (this.ambientBubbles.length >= 44) return;
    const scale = 0.28 + Math.random() * 0.52;
    const sp = this.add.image(x, y, 'bubble').setDepth(13.2).setAlpha(0.01).setScale(scale);
    this.ambientBubbles.push({
      sprite: sp,
      baseX: x,
      phase: Math.random() * Math.PI * 2,
      vy: -(28 + Math.random() * 44),
      swayAmp: 8 + Math.random() * 14,
      life: 0,
      maxLife: 2.6 + Math.random() * 2.4,
      scale,
    });
  }

  private spawnWaterRipple(x: number, y: number, angle: number, radius: number, boosting: boolean): void {
    if (this.waterRipples.length > 68) return;
    const sp = this.add
      .image(x, y, 'water_ripple')
      .setDepth(14.0)
      .setRotation(angle)
      .setAlpha(0);
    // water_ripple is 256x256 POT — bold expanding ocean wave rings behind swimming & boosting sharks
    const sizeUnit = Math.max(0.58, radius / 30);
    const boostMult = boosting ? 1.48 : 1.08;
    this.waterRipples.push({
      sprite: sp,
      life: 0,
      maxLife: boosting ? 0.86 : 1.08,
      startScaleX: 0.28 * sizeUnit * boostMult,
      startScaleY: 0.22 * sizeUnit * boostMult,
      endScaleX: 1.38 * sizeUnit * boostMult,
      endScaleY: 1.06 * sizeUnit * boostMult,
      maxAlpha: boosting ? 0.72 : 0.5,
    });
  }

  private spawnFloatText(x: number, y: number, label: string, color: string, size: number): void {
    if (this.floatTexts.length > 14) return;
    const t = this.add
      .text(x, y, label, {
        fontFamily: '"Lilita One", sans-serif',
        fontSize: `${size}px`,
        color,
        stroke: '#0a233d',
        strokeThickness: 6,
      })
      .setOrigin(0.5)
      .setDepth(38);
    this.floatTexts.push({ text: t, life: 0, maxLife: 1.2, vy: -74 });
  }

  private syncVisuals(dt: number): void {
    if (!this.oceanTile) return;
    const cam = this.cameras.main;
    const w = this.scale.width;
    const h = this.scale.height;

    // 1. Silky-Smooth Camera Follow, Subtle Look-Ahead & Wider Dynamic Zoom-Out as Shark Grows
    const baseScale = Math.min(w / 1280, h / 720);
    const minViewportZoom = Math.max(0.58, baseScale * 0.96);

    if (this.sim.screen === 'title') {
      this.camX = 0;
      this.camY = 0;
      this.camZoom = minViewportZoom * 0.96;
    } else if (this.sim.player) {
      const p = this.sim.player;
      const lookAhead = p.alive ? (p.boosting ? 84 : 44) : 0;
      const targetCamX = p.x + Math.cos(p.angle) * lookAhead;
      const targetCamY = p.y + Math.sin(p.angle) * lookAhead;
      const camLerp = 1 - Math.exp(-8.2 * dt);
      this.camX += (targetCamX - this.camX) * camLerp;
      this.camY += (targetCamY - this.camY) * camLerp;

      // Wider camera zoom-out range as player grows (plus optional mouse-wheel zoom)
      const sizeFactor = Math.max(0, (p.radius - 22) / 96);
      const boostZoomDrop = p.boosting ? 0.055 : 0;
      const rawZoomFactor = 0.96 - Math.min(0.56, sizeFactor * 0.58) - boostZoomDrop + this.userZoomOffset;
      const targetZoom = Math.max(0.32, minViewportZoom * Phaser.Math.Clamp(rawZoomFactor, 0.36, 1.08));
      this.camZoom += (targetZoom - this.camZoom) * (1 - Math.exp(-3.0 * dt));

      // Realistic boost & turn water splash audio
      if (p.alive && p.boosting) {
        if (!this.wasBoosting) {
          this.soundSystem?.playBoostSwoosh();
          this.spawnSplashRing(p.x - Math.cos(p.angle) * p.radius * 0.7, p.y - Math.sin(p.angle) * p.radius * 0.7, 0.9);
        }
        this.boostSfxAccum += dt;
        if (this.boostSfxAccum >= 0.34) {
          this.boostSfxAccum = 0;
          this.soundSystem?.playBoostSwoosh();
          this.soundSystem?.play('boost', { volume: 0.24, jitter: 0.12 });
        }
      }
      this.wasBoosting = Boolean(p.alive && p.boosting);

      // Subtle splash when carving a sharp turn
      this.turnSplashAccum += dt;
      if (p.alive && Math.abs(p.angularVel) > 3.6 && this.turnSplashAccum >= 0.48) {
        this.turnSplashAccum = 0;
        this.soundSystem?.playWaterSplash(0.24);
      }
    }

    cam.setZoom(this.camZoom);
    cam.centerOn(this.camX, this.camY);

    // Resize ocean grid, dual sunlit caustics & big rolling ocean wave layers to cover 100% of screen at any zoom
    const tileW = Math.ceil(w / this.camZoom) + 128;
    const tileH = Math.ceil(h / this.camZoom) + 128;
    this.oceanTile.setPosition(w * 0.5, h * 0.5).setSize(tileW, tileH);
    this.causticTile.setPosition(w * 0.5, h * 0.5).setSize(tileW, tileH);
    this.causticTile2.setPosition(w * 0.5, h * 0.5).setSize(tileW, tileH);
    this.waveTile1.setPosition(w * 0.5, h * 0.5).setSize(tileW, tileH);
    this.waveTile2.setPosition(w * 0.5, h * 0.5).setSize(tileW, tileH);

    const t = this.sim.elapsed;
    const driftX = this.sim.screen === 'title' ? t * 18 : this.camX;
    const driftY = this.sim.screen === 'title' ? Math.sin(t * 0.45) * 16 : this.camY;
    this.oceanTile.tilePositionX = driftX;
    this.oceanTile.tilePositionY = driftY;
    this.causticTile.tilePositionX = driftX * 0.88 + t * 34 + Math.sin(t * 0.9) * 14;
    this.causticTile.tilePositionY = driftY * 0.88 + Math.sin(t * 0.85) * 28;
    this.causticTile2.tilePositionX = driftX * 0.78 - t * 24;
    this.causticTile2.tilePositionY = driftY * 0.78 + t * 20 + Math.cos(t * 0.7) * 18;

    // Big dynamic ocean surface wave swells surging across the water
    const waveSurge1 = Math.sin(t * 1.15) * 32;
    const waveSurge2 = Math.cos(t * 0.85) * 28;
    this.waveTile1.tilePositionX = driftX * 0.94 + t * 52 + waveSurge1;
    this.waveTile1.tilePositionY = driftY * 0.94 + t * 26 + Math.cos(t * 0.9) * 24;
    this.waveTile1.setAlpha(0.32 + Math.sin(t * 1.3) * 0.06);

    this.waveTile2.tilePositionX = driftX * 0.84 - t * 34 + waveSurge2;
    this.waveTile2.tilePositionY = driftY * 0.84 + t * 38 + Math.sin(t * 0.7) * 26;
    this.waveTile2.setAlpha(0.2 + Math.cos(t * 1.05) * 0.05);

    if (this.sim.screen === 'title') {
      // Keep the Home Screen ocean grid clean & uncluttered behind the choreographed hero scene
      this.dangerHexGfx.clear();
      this.stormRingGfx?.clear();
      for (const arr of this.warningArrows) arr.setVisible(false);
      for (const sp of this.lootPool) sp.setVisible(false);
      for (const sp of this.fishPool) sp.setVisible(false);
      for (const sp of this.jellyfishPool) sp.setVisible(false);
      for (const sp of this.jellyfishGlowPool) sp.setVisible(false);
      for (const sp of this.diverPool) sp.setVisible(false);
      for (const sp of this.goldFishPool) sp.setVisible(false);
      for (const sp of this.goldFishAuraPool) sp.setVisible(false);
      for (const sp of this.stormOuterPool) sp.setVisible(false);
      for (const sp of this.stormCorePool) sp.setVisible(false);
      for (const sp of this.powerUpPool) sp.setVisible(false);
      for (const sp of this.chestShadowPool) sp.setVisible(false);
      for (const sp of this.chestAuraPool) sp.setVisible(false);
      for (const sp of this.chestPool) sp.setVisible(false);
      for (const sp of this.chestSparklePool) sp.setVisible(false);
      for (const sp of this.wakePool) sp.setVisible(false);
      for (const ab of this.ambientBubbles) ab.sprite.setVisible(false);
      for (const sv of this.specialVisuals) {
        sv.sprite.setVisible(false);
        sv.aura.setVisible(false);
        sv.shadow.setVisible(false);
        sv.stopwatch.setVisible(false);
        sv.timerText.setVisible(false);
        sv.bonusText.setVisible(false);
        for (const sp of sv.sparkles) sp.setVisible(false);
      }
      this.trapTimerText.setVisible(false);
      for (const wp of this.waterRipples) wp.sprite.setVisible(false);
      for (const vis of this.sharkVisuals.values()) {
        vis.shadow.setVisible(false);
        vis.wakeV.setVisible(false);
        vis.body.setVisible(false);
        vis.aura.setVisible(false);
        vis.crown.setVisible(false);
        vis.emoteBubble.setVisible(false);
        vis.nameText.setVisible(false);
        vis.subText.setVisible(false);
      }
      return;
    }

    // Visible world bounds for strict viewport culling (60 FPS mobile performance)
    const halfW = (w * 0.5) / this.camZoom + 260;
    const halfH = (h * 0.5) / this.camZoom + 260;
    const minX = this.camX - halfW;
    const maxX = this.camX + halfW;
    const minY = this.camY - halfH;
    const maxY = this.camY + halfH;

    // 1b. Continuous Rising Underwater Ambient Bubbles throughout the ocean
    this.ambientBubbleAccum += dt;
    if (this.ambientBubbleAccum >= 0.14) {
      this.ambientBubbleAccum = 0;
      const bx = minX + Math.random() * (maxX - minX);
      const by = minY + Math.random() * (maxY - minY);
      this.spawnAmbientBubble(bx, by);
    }
    for (let i = this.ambientBubbles.length - 1; i >= 0; i--) {
      const ab = this.ambientBubbles[i];
      ab.life += dt;
      if (ab.life >= ab.maxLife) {
        ab.sprite.destroy();
        this.ambientBubbles.splice(i, 1);
        continue;
      }
      const t = ab.life / ab.maxLife;
      ab.sprite.y += ab.vy * dt;
      ab.sprite.x = ab.baseX + Math.sin(this.sim.elapsed * 2.4 + ab.phase) * ab.swayAmp;
      const fade = t < 0.2 ? t / 0.2 : t > 0.72 ? (1 - t) / 0.28 : 1;
      ab.sprite.setVisible(true).setAlpha(0.56 * Math.max(0, fade)).setScale(ab.scale * (0.85 + t * 0.3));
    }

    // 2. Dynamic Hex-Grid Danger Zone & Pulsing Red Warning Arrows near boundary
    this.updateDangerBoundaryExtras(minX, maxX, minY, maxY);

    // 3. Sync Loot Sprites (pearls, starfish, pellets, sushi, coins)
    let lootIdx = 0;
    for (let i = 0; i < this.sim.loot.length; i++) {
      const l = this.sim.loot[i];
      if (l.x < minX || l.x > maxX || l.y < minY || l.y > maxY) continue;
      let sp = this.lootPool[lootIdx];
      if (!sp) {
        sp = this.add.image(0, 0, 'loot_pellet').setDepth(12);
        this.lootPool.push(sp);
      }
      lootIdx++;
      sp.setVisible(true).setPosition(l.x, l.y);
      if (l.kind === 'pellet') {
        sp.setTexture('loot_pellet')
          .setTint(hexToInt(l.color))
          .setScale(0.72 + Math.sin(this.sim.elapsed * 5 + l.id) * 0.12)
          .setRotation(0);
      } else {
        sp.clearTint()
          .setTexture(`loot_${l.kind}`)
          .setRotation(l.kind === 'sushi' || l.kind === 'starfish' ? l.spin * 0.35 : Math.sin(l.spin) * 0.2);
        sp.setScale(l.kind === 'pearl' ? 0.68 : 0.76);
      }
    }
    for (let i = lootIdx; i < this.lootPool.length; i++) {
      this.lootPool[i].setVisible(false);
    }

    // 4. Sync Ocean Prey Fish Schools (12 species including tiny fish from Reference Image 1)
    let fishIdx = 0;
    for (let i = 0; i < this.sim.fish.length; i++) {
      const f = this.sim.fish[i];
      if (f.x < minX || f.x > maxX || f.y < minY || f.y > maxY) continue;
      let sp = this.fishPool[fishIdx];
      if (!sp) {
        sp = this.add.image(0, 0, 'fish_0').setDepth(14);
        this.fishPool.push(sp);
      }
      fishIdx++;
      const wobble = Math.sin(f.swimPhase) * 0.11;
      const baseKey = `fish_${f.species}`;
      const flippedKey = `${baseKey}_L`;
      const fishTex = Math.cos(f.angle) < 0 && this.textures.exists(flippedKey) ? flippedKey : baseKey;
      // Classic fish (0..3) are 128px; new detailed fish (4..11) are 224px
      const baseScale = f.species <= 3 ? (f.tiny ? 0.35 : 0.49) : f.tiny ? 0.235 : 0.33;
      sp.setVisible(true)
        .setTexture(fishTex)
        .setPosition(f.x, f.y)
        .setRotation(f.angle + wobble)
        .setScale(baseScale);
    }
    for (let i = fishIdx; i < this.fishPool.length; i++) {
      this.fishPool[i].setVisible(false);
    }

    // 4a. Subtle underwater current sway for visible coral leaves, seaweed, and underwater flowers
    for (let i = 0; i < this.reefSwayProps.length; i++) {
      const rp = this.reefSwayProps[i];
      if (rp.img.x < minX || rp.img.x > maxX || rp.img.y < minY || rp.img.y > maxY) continue;
      rp.img.setRotation(rp.baseRot + Math.sin(this.sim.elapsed * 1.45 + rp.phase) * 0.055);
    }

    // 4a2. Sync Jellyfish Hazards (pulsing glowing pink-violet bells)
    let jfIdx = 0;
    for (let i = 0; i < this.sim.jellyfish.length; i++) {
      const jf = this.sim.jellyfish[i];
      if (jf.x < minX - 100 || jf.x > maxX + 100 || jf.y < minY - 100 || jf.y > maxY + 100) continue;
      let sp = this.jellyfishPool[jfIdx];
      let glow = this.jellyfishGlowPool[jfIdx];
      if (!sp) {
        sp = this.add.image(0, 0, 'jellyfish_hazard').setDepth(16.4);
        this.jellyfishPool.push(sp);
      }
      if (!glow) {
        glow = this.add
          .image(0, 0, 'powerup_glow')
          .setBlendMode(Phaser.BlendModes.ADD)
          .setTint(0xe866ff)
          .setDepth(15.8);
        this.jellyfishGlowPool.push(glow);
      }
      jfIdx++;
      const pulse = Math.sin(jf.pulsePhase);
      const sx = 0.275 * (1 + pulse * 0.08);
      const sy = 0.275 * (1 - pulse * 0.06);
      sp.setVisible(true)
        .setPosition(jf.x, jf.y)
        .setRotation(Math.sin(jf.pulsePhase * 0.6) * 0.14)
        .setScale(sx, sy);
      glow
        .setVisible(true)
        .setPosition(jf.x, jf.y)
        .setScale(1.75 + pulse * 0.22)
        .setAlpha(0.38 + pulse * 0.14);
    }
    for (let i = jfIdx; i < this.jellyfishPool.length; i++) {
      this.jellyfishPool[i].setVisible(false);
    }
    for (let i = jfIdx; i < this.jellyfishGlowPool.length; i++) {
      this.jellyfishGlowPool[i].setVisible(false);
    }

    // 4a3. Sync Human Scuba Divers (with swimming mask, wetsuit, tank & scuba bubbles)
    let dvIdx = 0;
    for (let i = 0; i < this.sim.divers.length; i++) {
      const dv = this.sim.divers[i];
      if (dv.x < minX - 100 || dv.x > maxX + 100 || dv.y < minY - 100 || dv.y > maxY + 100) continue;
      let sp = this.diverPool[dvIdx];
      if (!sp) {
        sp = this.add.image(0, 0, 'human_diver').setDepth(16.8);
        this.diverPool.push(sp);
      }
      dvIdx++;
      const wobble = Math.sin(dv.swimPhase) * 0.07;
      const texName = Math.cos(dv.angle) < 0 && this.textures.exists('human_diver_L') ? 'human_diver_L' : 'human_diver';
      sp.setVisible(true)
        .setTexture(texName)
        .setPosition(dv.x, dv.y)
        .setRotation(dv.angle + wobble)
        .setScale(0.42);

      if (dv.bubbleTimer <= 0) {
        dv.bubbleTimer = 0.45 + Math.random() * 0.65;
        this.spawnBubble(
          dv.x + Math.cos(dv.angle) * 14,
          dv.y + Math.sin(dv.angle) * 14 - 8,
          (Math.random() - 0.5) * 16,
          -48 - Math.random() * 24,
        );
      }
    }
    for (let i = dvIdx; i < this.diverPool.length; i++) {
      this.diverPool[i].setVisible(false);
    }

    // 4b. Sync Small Water Storms / Whirlpools (swirling outer vortex + counter-rotating inner funnel)
    let stormIdx = 0;
    for (let i = 0; i < this.sim.waterStorms.length; i++) {
      const st = this.sim.waterStorms[i];
      if (st.x < minX - 180 || st.x > maxX + 180 || st.y < minY - 180 || st.y > maxY + 180) continue;
      let outer = this.stormOuterPool[stormIdx];
      let core = this.stormCorePool[stormIdx];
      if (!outer) {
        outer = this.add.image(0, 0, 'water_storm').setDepth(11);
        this.stormOuterPool.push(outer);
      }
      if (!core) {
        core = this.add.image(0, 0, 'water_storm_core').setDepth(11.4);
        this.stormCorePool.push(core);
      }
      stormIdx++;

      // Smooth fade-in and fade-out at storm lifecycle edges
      const fadeIn = Math.min(1, st.life / 1.0);
      const fadeOut = Math.min(1, Math.max(0.25, (st.maxLife - st.life) / 1.5));
      const alpha = Math.min(fadeIn, fadeOut) * 0.92;
      const pulse = 1 + Math.sin(this.sim.elapsed * 5.2 + st.id) * 0.045;
      const outerScale = (st.radius / 116) * pulse;
      const coreScale = (st.radius / 112) * (0.95 + Math.cos(this.sim.elapsed * 6.4 + st.id) * 0.06);

      outer
        .setVisible(true)
        .setPosition(st.x, st.y)
        .setRotation(st.spinAngle)
        .setScale(outerScale)
        .setAlpha(alpha);
      core
        .setVisible(true)
        .setPosition(st.x, st.y)
        .setRotation(-st.spinAngle * 1.45)
        .setScale(coreScale)
        .setAlpha(alpha);

      if (Math.random() < dt * 8) {
        const ba = Math.random() * Math.PI * 2;
        const br = st.radius * (0.35 + Math.random() * 0.5);
        this.spawnBubble(
          st.x + Math.cos(ba) * br,
          st.y + Math.sin(ba) * br,
          -Math.sin(ba) * 70,
          Math.cos(ba) * 70,
        );
      }
    }
    for (let i = stormIdx; i < this.stormOuterPool.length; i++) {
      this.stormOuterPool[i].setVisible(false);
    }
    for (let i = stormIdx; i < this.stormCorePool.length; i++) {
      this.stormCorePool[i].setVisible(false);
    }

    // 4c. Sync Random Shiny Gold Fish (bright golden aura + glossy goldfish sprite)
    let gfIdx = 0;
    for (let i = 0; i < this.sim.goldFish.length; i++) {
      const gf = this.sim.goldFish[i];
      if (gf.x < minX || gf.x > maxX || gf.y < minY || gf.y > maxY) continue;
      let sp = this.goldFishPool[gfIdx];
      let aura = this.goldFishAuraPool[gfIdx];
      if (!sp) {
        sp = this.add.image(0, 0, 'fish_gold').setDepth(15.2);
        this.goldFishPool.push(sp);
      }
      if (!aura) {
        aura = this.add
          .image(0, 0, 'powerup_glow')
          .setBlendMode(Phaser.BlendModes.ADD)
          .setTint(0xffe04d)
          .setDepth(14.8);
        this.goldFishAuraPool.push(aura);
      }
      gfIdx++;
      const wobble = Math.sin(gf.swimPhase) * 0.12;
      const texName = Math.cos(gf.angle) < 0 ? 'fish_gold_L' : 'fish_gold';
      const pulse = 0.255 + Math.sin(this.sim.elapsed * 6.5 + gf.id) * 0.015;
      sp.setVisible(true)
        .setTexture(texName)
        .setPosition(gf.x, gf.y)
        .setRotation(gf.angle + wobble)
        .setScale(pulse);
      aura
        .setVisible(true)
        .setPosition(gf.x, gf.y)
        .setScale(1.35 + Math.sin(this.sim.elapsed * 5.5 + gf.id) * 0.16)
        .setAlpha(0.58 + Math.sin(this.sim.elapsed * 7 + gf.id) * 0.18);
    }
    for (let i = gfIdx; i < this.goldFishPool.length; i++) {
      this.goldFishPool[i].setVisible(false);
    }
    for (let i = gfIdx; i < this.goldFishAuraPool.length; i++) {
      this.goldFishAuraPool[i].setVisible(false);
    }

    // 4d. Floating Water Storm Trap Countdown above Player Shark
    if (this.sim.player && this.sim.player.alive && this.sim.player.trappedTimer > 0) {
      const p = this.sim.player;
      this.trapTimerText
        .setVisible(true)
        .setPosition(p.x, p.y - p.radius * 1.9 - 22)
        .setText(`🌀 TRAPPED ${p.trappedTimer.toFixed(1)}s`);
    } else {
      this.trapTimerText.setVisible(false);
    }

    // 5. Sync Power-Ups
    let puIdx = 0;
    for (let i = 0; i < this.sim.powerUps.length; i++) {
      const pu = this.sim.powerUps[i];
      if (pu.x < minX || pu.x > maxX || pu.y < minY || pu.y > maxY) continue;
      let sp = this.powerUpPool[puIdx];
      if (!sp) {
        sp = this.add.image(0, 0, 'pu_magnet').setDepth(16);
        this.powerUpPool.push(sp);
      }
      puIdx++;
      const bob = 0.92 + Math.sin(pu.bobPhase) * 0.12;
      sp.setVisible(true).setTexture(`pu_${pu.type}`).setPosition(pu.x, pu.y).setScale(bob);
    }
    for (let i = puIdx; i < this.powerUpPool.length; i++) {
      this.powerUpPool[i].setVisible(false);
    }

    // 5b. Sync Rare Golden Treasure Chests (glossy chest + shadow + golden shimmer aura + sparkles + rising bubbles)
    let chestIdx = 0;
    let sparkleIdx = 0;
    for (let i = 0; i < this.sim.treasureChests.length; i++) {
      const ch = this.sim.treasureChests[i];
      if (ch.x < minX - 120 || ch.x > maxX + 120 || ch.y < minY - 120 || ch.y > maxY + 120) continue;

      let shadow = this.chestShadowPool[chestIdx];
      let aura = this.chestAuraPool[chestIdx];
      let sp = this.chestPool[chestIdx];
      if (!shadow) {
        shadow = this.add
          .image(0, 0, 'treasure_chest_gold')
          .setDepth(14.4)
          .setTint(0x031829)
          .setAlpha(0.28);
        this.chestShadowPool.push(shadow);
      }
      if (!aura) {
        aura = this.add
          .image(0, 0, 'special_golden_aura')
          .setBlendMode(Phaser.BlendModes.ADD)
          .setTint(0xffe04d)
          .setDepth(14.7);
        this.chestAuraPool.push(aura);
      }
      if (!sp) {
        sp = this.add.image(0, 0, 'treasure_chest_gold').setDepth(15.5);
        this.chestPool.push(sp);
      }
      chestIdx++;

      const bobY = Math.sin(ch.bobPhase) * 5.5;
      const scalePulse = 0.36 + Math.sin(ch.bobPhase * 1.15) * 0.018;
      const rockRot = Math.sin(ch.bobPhase * 0.7) * 0.055;

      shadow
        .setVisible(true)
        .setPosition(ch.x - 4, ch.y + 16)
        .setRotation(rockRot * 0.5)
        .setScale(scalePulse * 1.02, scalePulse * 0.86);

      aura
        .setVisible(true)
        .setPosition(ch.x, ch.y + bobY)
        .setScale(0.68 + Math.sin(ch.shimmerPhase) * 0.09)
        .setAlpha(0.62 + Math.sin(ch.shimmerPhase * 1.4) * 0.2);

      sp.setVisible(true)
        .setPosition(ch.x, ch.y + bobY)
        .setRotation(rockRot)
        .setScale(scalePulse);

      // 2 orbiting/twinkling shimmer sparkles glinting off the golden trim & gems
      for (let k = 0; k < 2; k++) {
        let sk = this.chestSparklePool[sparkleIdx];
        if (!sk) {
          sk = this.add
            .image(0, 0, 'sparkle_star')
            .setDepth(16.1)
            .setBlendMode(Phaser.BlendModes.ADD);
          this.chestSparklePool.push(sk);
        }
        sparkleIdx++;
        const a = ch.shimmerPhase * 0.9 + k * Math.PI + ch.id;
        const r = 34 + Math.sin(ch.shimmerPhase * 1.8 + k * 2.3) * 8;
        const tw = 0.32 + Math.max(0, Math.sin(ch.shimmerPhase * 2.6 + k * 2.1)) * 0.52;
        sk.setVisible(true)
          .setPosition(ch.x + Math.cos(a) * r, ch.y + bobY + Math.sin(a) * r * 0.78)
          .setScale(tw)
          .setAlpha(0.55 + tw * 0.45);
      }

      // Subtle rising underwater bubble particles from the sunken chest
      if (ch.bubbleTimer <= 0) {
        ch.bubbleTimer = 0.65 + Math.random() * 0.9;
        this.spawnBubble(
          ch.x + (Math.random() - 0.5) * 34,
          ch.y + bobY - 12,
          (Math.random() - 0.5) * 14,
          -42 - Math.random() * 22,
        );
      }
    }
    for (let i = chestIdx; i < this.chestShadowPool.length; i++) {
      this.chestShadowPool[i].setVisible(false);
    }
    for (let i = chestIdx; i < this.chestAuraPool.length; i++) {
      this.chestAuraPool[i].setVisible(false);
    }
    for (let i = chestIdx; i < this.chestPool.length; i++) {
      this.chestPool[i].setVisible(false);
    }
    for (let i = sparkleIdx; i < this.chestSparklePool.length; i++) {
      this.chestSparklePool[i].setVisible(false);
    }

    // 6. Sync up to 3 simultaneous 30-Second Special Fish
    for (let sIdx = 0; sIdx < this.specialVisuals.length; sIdx++) {
      const sv = this.specialVisuals[sIdx];
      const sf = this.sim.specialFishes[sIdx];
      if (!sf) {
        sv.sprite.setVisible(false);
        sv.aura.setVisible(false);
        sv.shadow.setVisible(false);
        sv.stopwatch.setVisible(false);
        sv.timerText.setVisible(false);
        sv.bonusText.setVisible(false);
        for (const sp of sv.sparkles) sp.setVisible(false);
        continue;
      }

      const inView = sf.x >= minX && sf.x <= maxX && sf.y >= minY && sf.y <= maxY;
      sv.sprite.setVisible(inView);
      sv.aura.setVisible(inView);
      sv.shadow.setVisible(inView);
      sv.stopwatch.setVisible(inView);
      sv.timerText.setVisible(inView);
      sv.bonusText.setVisible(inView);

      if (inView) {
        const pulse = 0.4 + Math.sin(this.sim.elapsed * 5.5 + sf.id) * 0.022;
        const rot = sf.angle + Math.sin(sf.swimPhase) * 0.07;
        const texName = Math.cos(sf.angle) < 0 ? `special_${sf.kind}_L` : `special_${sf.kind}`;

        sv.sprite.setTexture(texName).setPosition(sf.x, sf.y).setRotation(rot).setScale(pulse);

        sv.shadow
          .setTexture(texName)
          .setPosition(sf.x - 6, sf.y + 18)
          .setRotation(rot)
          .setScale(pulse * 1.02)
          .setTint(0x031829)
          .setAlpha(0.24);

        const auraTint =
          sf.kind === 'golden_tuna' ? 0xffe466 : sf.kind === 'rainbow_swordfish' ? 0xff99f0 : 0x66f4ff;
        sv.aura
          .setPosition(sf.x, sf.y)
          .setTint(auraTint)
          .setScale(0.98 + Math.sin(this.sim.elapsed * 4.5 + sf.id) * 0.07)
          .setAlpha(0.86 + Math.sin(this.sim.elapsed * 6 + sf.id) * 0.12);

        for (let i = 0; i < sv.sparkles.length; i++) {
          const sp = sv.sparkles[i];
          const a = this.sim.elapsed * 1.35 + (i / sv.sparkles.length) * Math.PI * 2 + sf.id;
          const sr = 74 + Math.sin(this.sim.elapsed * 3.5 + i * 1.7) * 14;
          const tw = 0.36 + Math.max(0, Math.sin(this.sim.elapsed * 6 + i * 2.1)) * 0.48;
          sp.setVisible(true)
            .setPosition(sf.x + Math.cos(a) * sr, sf.y + Math.sin(a) * sr)
            .setScale(tw)
            .setAlpha(0.55 + tw * 0.48);
        }

        const bobY = Math.sin(this.sim.elapsed * 4.5 + sf.id) * 4;
        const swY = sf.y - 122 + bobY;
        const secs = Math.max(1, Math.ceil(sf.timeLeft));
        sv.stopwatch.setPosition(sf.x, swY);
        sv.timerText
          .setPosition(sf.x, swY + 4)
          .setText(`${secs}s`)
          .setColor(secs <= 6 ? '#ff7a7a' : '#ffffff');
        sv.bonusText.setPosition(sf.x, sf.y - 76 + bobY * 0.6);
      } else {
        for (const sp of sv.sparkles) sp.setVisible(false);
      }
    }

    // 7. Sync Sharks, Soft Drop Shadows, Crisp White Foamy Water-Wake Trails & Boost Bubbles
    let wakeIdx = 0;
    const activeIds = new Set<string>();
    this.bubbleAccum += dt;
    const emitBubblesNow = this.bubbleAccum >= 0.055;
    if (emitBubblesNow) this.bubbleAccum = 0;

    for (const s of this.sim.sharks) {
      activeIds.add(s.id);
      let vis = this.sharkVisuals.get(s.id);
      const skin = getSkinById(s.skinId);
      const texKey = ensureSharkTexture(this, skin);

      if (!vis) {
        const shadow = this.add
          .image(0, 0, texKey, 'f0')
          .setDepth(14.5)
          .setTint(0x031829)
          .setAlpha(0.27);
        const wakeV = this.add
          .image(0, 0, 'wake_v_trail')
          .setOrigin(0.92, 0.5)
          .setDepth(15.2)
          .setVisible(false);
        const aura = this.add.image(0, 0, 'powerup_glow').setBlendMode(Phaser.BlendModes.ADD).setDepth(19).setVisible(false);
        const body = this.add.image(0, 0, texKey, 'f0').setDepth(22);
        const crown = this.add.image(0, 0, 'crown').setDepth(25).setVisible(false);
        const emoteBubble = this.add
          .image(0, 0, 'emote_chomp')
          .setOrigin(0.5, 1)
          .setDepth(32)
          .setVisible(false);
        const nameText = this.add
          .text(0, 0, s.name, {
            fontFamily: '"Lilita One", sans-serif',
            fontSize: s.isPlayer ? '22px' : '18px',
            color: s.isPlayer ? '#ff595e' : '#ffffff',
            stroke: '#0a233d',
            strokeThickness: 5,
          })
          .setOrigin(0.5)
          .setDepth(26);
        const subText = this.add
          .text(0, 0, '', {
            fontFamily: '"Lilita One", sans-serif',
            fontSize: '17px',
            color: '#ffffff',
            stroke: '#0a233d',
            strokeThickness: 5,
          })
          .setOrigin(0.5)
          .setDepth(26)
          .setVisible(s.isPlayer);
        vis = {
          shadow,
          wakeV,
          body,
          aura,
          crown,
          emoteBubble,
          nameText,
          subText,
          facingLeft: Math.cos(s.angle) < 0,
          rippleAccum: Math.random() * 0.2,
        };
        this.sharkVisuals.set(s.id, vis);
      }

      if (!s.alive) {
        vis.shadow.setVisible(false);
        vis.wakeV.setVisible(false);
        vis.body.setVisible(false);
        vis.aura.setVisible(false);
        vis.crown.setVisible(false);
        vis.emoteBubble.setVisible(false);
        vis.nameText.setVisible(false);
        vis.subText.setVisible(false);
        continue;
      }

      // 7a. Big, Bold White Foamy Water-Wake Ribbons streaming behind the shark's caudal tail fin
      for (let wIdx = 0; wIdx < s.wakePoints.length; wIdx++) {
        const wp = s.wakePoints[wIdx];
        if (wp.x < minX || wp.x > maxX || wp.y < minY || wp.y > maxY) continue;
        let wk = this.wakePool[wakeIdx];
        if (!wk) {
          wk = this.add.image(0, 0, 'wake_foam').setOrigin(0.82, 0.5).setDepth(15.6);
          this.wakePool.push(wk);
        }
        wakeIdx++;
        const wf = wIdx / Math.max(1, s.wakePoints.length);
        const boostLen = s.boosting ? 1.78 : 1.24;
        const wScale = (s.radius / 32) * (0.64 - wf * 0.2) * (s.boosting ? 1.36 : 1.08);
        wk.setVisible(true)
          .setPosition(wp.x, wp.y)
          .setRotation(wp.angle)
          .setScale(wScale * boostLen, wScale * (0.98 + Math.sin(s.swimPhase - wIdx * 0.9) * 0.18))
          .setAlpha(Math.min(0.96, (0.86 - wf * 0.56) * (s.boosting ? 1.3 : 0.95)));
      }

      const cullPad = s.radius * 2.4;
      const bodyInView =
        s.x >= minX - cullPad && s.x <= maxX + cullPad && s.y >= minY - cullPad && s.y <= maxY + cullPad;
      const hasRankCrown = s.rank >= 1 && s.rank <= 3;
      vis.shadow.setVisible(bodyInView);
      vis.wakeV.setVisible(bodyInView && s.speed > 45);
      vis.body.setVisible(bodyInView);
      vis.nameText.setVisible(bodyInView);
      vis.subText.setVisible(bodyInView && s.isPlayer);
      vis.crown.setVisible(bodyInView && hasRankCrown);

      if (!bodyInView) {
        vis.aura.setVisible(false);
        vis.emoteBubble.setVisible(false);
        continue;
      }

      // 7b. Big, Prominent V-shaped foamy wave wake behind shark flanks/tail (wake_v_trail is 512x256 POT)
      const tailAnchorX = s.x - Math.cos(s.angle) * (s.radius * 0.52);
      const tailAnchorY = s.y - Math.sin(s.angle) * (s.radius * 0.52);
      const vBaseScale = Math.max(0.32, s.radius / 45);
      const vLengthMult = s.boosting ? 2.1 : 1.42;
      const vWidthPulse = 1 + Math.sin(s.swimPhase * 0.85) * 0.1;
      vis.wakeV
        .setPosition(tailAnchorX, tailAnchorY)
        .setRotation(s.angle)
        .setScale(vBaseScale * vLengthMult, vBaseScale * (s.boosting ? 1.65 : 1.25) * vWidthPulse)
        .setAlpha(s.boosting ? 0.94 : 0.68);

      // 7c. Bold expanding procedural water wave ripples behind every moving shark
      const rippleInterval = s.boosting ? 0.11 : Math.abs(s.angularVel) > 2.2 ? 0.18 : 0.27;
      vis.rippleAccum += dt;
      if (vis.rippleAccum >= rippleInterval && s.speed > 55) {
        vis.rippleAccum = 0;
        const ripX = s.x - Math.cos(s.angle) * (s.radius * 0.9);
        const ripY = s.y - Math.sin(s.angle) * (s.radius * 0.9);
        this.spawnWaterRipple(ripX, ripY, s.angle, s.radius, s.boosting);
      }

      // Emit sparkling water bubbles behind the caudal fin when boosting
      if (emitBubblesNow && s.boosting) {
        const tailX = s.x - Math.cos(s.angle) * s.radius * 1.35;
        const tailY = s.y - Math.sin(s.angle) * s.radius * 1.35;
        for (let b = 0; b < 3; b++) {
          const bx = tailX + (Math.random() - 0.5) * (s.radius * 0.8);
          const by = tailY + (Math.random() - 0.5) * (s.radius * 0.8);
          this.spawnBubble(bx, by, -Math.cos(s.angle) * (70 + Math.random() * 50), -Math.sin(s.angle) * (70 + Math.random() * 50));
        }
      }

      // Smooth 2.5D upright orientation via pre-flipped left-facing frames (positive scale only)
      const cosA = Math.cos(s.angle);
      if (cosA < -0.14) vis.facingLeft = true;
      else if (cosA > 0.14) vis.facingLeft = false;

      // Select animation frame: wide-open chomp (f7), half-open anticipation/bite (f6), or closed undulating swim (f0..f5)
      const frameIdx =
        s.jawOpen >= 0.62
          ? 7
          : s.jawOpen >= 0.25
            ? 6
            : Math.floor((((s.swimPhase % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2) * 6) % 6;
      const frameName = vis.facingLeft ? `f${frameIdx}_L` : `f${frameIdx}`;

      // Physical body scale grows visibly as shark eats fish, pellets & rivals
      const bodyScale = (s.radius / 25) * 0.86;
      const stretchX = 1 + s.squash * 0.2;
      const stretchY = 1 - s.squash * 0.12;
      const alpha =
        s.ghostTimer > 0
          ? 0.55
          : s.spawnShieldTimer > 0
            ? 0.78 + Math.sin(this.sim.elapsed * 18) * 0.18
            : 1;

      vis.shadow
        .setTexture(texKey, frameName)
        .setPosition(s.x - 6 * bodyScale, s.y + 18 * bodyScale)
        .setRotation(s.angle)
        .setScale(bodyScale * stretchX * 1.01, bodyScale * stretchY * 0.96)
        .setTint(0x031829)
        .setAlpha(0.26 * alpha);

      vis.body
        .setTexture(texKey, frameName)
        .setPosition(s.x, s.y)
        .setRotation(s.angle)
        .setScale(bodyScale * stretchX, bodyScale * stretchY)
        .setAlpha(alpha);

      // Power-up Aura (or fiery red boss aura on Leviathan!)
      if (s.isBoss) {
        vis.aura
          .setVisible(true)
          .setPosition(s.x, s.y)
          .setTint(0xff2e38)
          .setScale(bodyScale * (2.65 + Math.sin(this.sim.elapsed * 8) * 0.22))
          .setAlpha(0.5);
      } else if (
        s.bubbleShieldActive ||
        s.turboTimer > 0 ||
        s.giantTimer > 0 ||
        s.goldRushTimer > 0 ||
        s.magnetTimer > 0 ||
        s.frenzyTimer > 0 ||
        s.ghostTimer > 0
      ) {
        const auraColor = s.bubbleShieldActive
          ? 0x42f5ff
          : s.giantTimer > 0
            ? 0xff4545
            : s.turboTimer > 0
              ? 0xffe84d
              : s.goldRushTimer > 0
                ? 0xffb81c
                : s.magnetTimer > 0
                  ? 0x4da6ff
                  : s.frenzyTimer > 0
                    ? 0xff7a14
                    : 0x36eeff;
        vis.aura
          .setVisible(true)
          .setPosition(s.x, s.y)
          .setTint(auraColor)
          .setScale(bodyScale * (s.bubbleShieldActive ? 2.75 : 2.5) + Math.sin(this.sim.elapsed * 10) * 0.18)
          .setAlpha(s.bubbleShieldActive ? 0.58 : 0.45);
      } else if (s.spawnShieldTimer > 0) {
        // Translucent 2.5-second spawn-protection bubble!
        vis.aura
          .setVisible(true)
          .setPosition(s.x, s.y)
          .setTint(0x88f4ff)
          .setScale(bodyScale * (2.65 + Math.sin(this.sim.elapsed * 9) * 0.12))
          .setAlpha(0.38 + Math.sin(this.sim.elapsed * 12) * 0.08);
      } else {
        vis.aura.setVisible(false);
      }

      // Top 3 Rank Crowns: #1 Gold Crown, #2 Silver Crown, #3 Bronze Crown
      if (hasRankCrown) {
        const crownTex = s.rank === 1 ? 'crown' : s.rank === 2 ? 'crown_silver' : 'crown_bronze';
        const crownScaleMult = s.rank === 1 ? 0.46 : s.rank === 2 ? 0.41 : 0.37;
        const crownX = s.x + Math.cos(s.angle) * (s.radius * 0.45);
        const crownY = s.y + Math.sin(s.angle) * (s.radius * 0.45) - s.radius * 0.42 + Math.sin(this.sim.elapsed * 5 + s.rank) * 2;
        vis.crown
          .setTexture(crownTex)
          .setPosition(crownX, crownY)
          .setScale(Math.max(0.3, bodyScale * crownScaleMult))
          .setRotation(Math.sin(this.sim.elapsed * 3.5 + s.rank) * 0.08);
      }

      // Name Tags ("YOU" + "2,940m", "THE LEVIATHAN", "ALLY FIN", etc.) with zoom compensation so sharks stay easy to spot
      const labelScale = Phaser.Math.Clamp(0.92 / Math.max(0.36, this.camZoom), 1.0, 1.85);
      vis.nameText.setScale(labelScale);
      vis.subText.setScale(labelScale);
      let nameTopY: number;
      if (s.isPlayer) {
        const baseY = s.y - s.radius * 1.48 - (hasRankCrown ? 18 : 0);
        vis.nameText.setColor('#ff595e').setPosition(s.x, baseY - 12 * labelScale).setText('YOU');
        vis.subText.setPosition(s.x, baseY + 10 * labelScale).setText(`${s.lengthMeters.toLocaleString()}m`);
        nameTopY = baseY - 28 * labelScale;
      } else if (s.isBoss) {
        const ny = s.y - s.radius * 1.38 - (hasRankCrown ? 20 : 0);
        vis.nameText
          .setColor('#ff5252')
          .setFontSize('25px')
          .setPosition(s.x, ny)
          .setText(`☠ ${s.name} (${Math.round(s.hp ?? 0)} HP)`);
        nameTopY = ny - 22 * labelScale;
      } else if (s.isAlly) {
        const ny = s.y - s.radius * 1.42 - (hasRankCrown ? 18 : 0);
        const readyMark = s.tier >= 3 ? '⚡ ' : '';
        vis.nameText.setColor('#5ec8ff').setPosition(s.x, ny).setText(`${readyMark}${s.name}`);
        nameTopY = ny - 16 * labelScale;
      } else {
        const tag = s.rank <= 5 ? `${s.name} [${s.rank}]` : s.name;
        const ny = s.y - s.radius * 1.42 - (hasRankCrown ? 18 : 0);
        vis.nameText.setColor('#ffffff').setPosition(s.x, ny).setText(tag);
        nameTopY = ny - 16 * labelScale;
      }

      // 7d. Expressive Cartoon Shark Emote Bubble floating above the shark's head (~2.5s)
      if (s.activeEmoteId && s.emoteTimer > 0) {
        const elapsedEmote = s.emoteDuration - s.emoteTimer;
        const popT = Math.min(1, elapsedEmote / 0.2);
        // Elastic pop-in overshoot then steady scale
        const popScale = popT < 1 ? 0.35 + Math.sin(popT * Math.PI * 0.65) * 0.78 : 1.0;
        const fadeOut = s.emoteTimer < 0.35 ? s.emoteTimer / 0.35 : 1.0;
        const bobY = Math.sin(this.sim.elapsed * 6.5 + s.swimPhase * 0.2) * 3.5;
        const baseBubbleScale = Math.min(0.86, Math.max(0.58, 0.56 + s.radius * 0.0032));
        const finalScale = baseBubbleScale * popScale * (0.85 + 0.15 * fadeOut);
        vis.emoteBubble
          .setVisible(true)
          .setTexture(`emote_${s.activeEmoteId}`)
          .setPosition(s.x, nameTopY - 4 + bobY)
          .setScale(finalScale)
          .setRotation(Math.sin(elapsedEmote * 5.2) * 0.04)
          .setAlpha(fadeOut);
      } else {
        vis.emoteBubble.setVisible(false);
      }
    }

    for (let i = wakeIdx; i < this.wakePool.length; i++) {
      this.wakePool[i].setVisible(false);
    }

    // Clean up visuals for sharks no longer in sim
    for (const [id, vis] of this.sharkVisuals.entries()) {
      if (!activeIds.has(id)) {
        vis.shadow.destroy();
        vis.wakeV.destroy();
        vis.body.destroy();
        vis.aura.destroy();
        vis.crown.destroy();
        vis.emoteBubble.destroy();
        vis.nameText.destroy();
        vis.subText.destroy();
        this.sharkVisuals.delete(id);
      }
    }

    // 8. Update Expanding Procedural Water Ripples, Burst VFX & Floating Combat Pop-ups
    for (let i = this.waterRipples.length - 1; i >= 0; i--) {
      const rp = this.waterRipples[i];
      rp.life += dt;
      if (rp.life >= rp.maxLife) {
        rp.sprite.destroy();
        this.waterRipples.splice(i, 1);
        continue;
      }
      const t = rp.life / rp.maxLife;
      const easeOut = 1 - (1 - t) * (1 - t);
      const sx = rp.startScaleX + (rp.endScaleX - rp.startScaleX) * easeOut;
      const sy = rp.startScaleY + (rp.endScaleY - rp.startScaleY) * easeOut;
      // Quick smooth fade-in over first 18%, then graceful fade-out
      const alphaCurve = t < 0.18 ? t / 0.18 : 1 - (t - 0.18) / 0.82;
      rp.sprite.setVisible(true).setScale(sx, sy).setAlpha(rp.maxAlpha * Math.max(0, alphaCurve));
    }

    for (let i = this.burstFx.length - 1; i >= 0; i--) {
      const fx = this.burstFx[i];
      fx.life += dt;
      if (fx.life >= fx.maxLife) {
        fx.sprite.destroy();
        this.burstFx.splice(i, 1);
        continue;
      }
      const t = fx.life / fx.maxLife;
      fx.sprite.x += fx.vx * dt;
      fx.sprite.y += fx.vy * dt;
      fx.sprite.setScale(fx.startScale + (fx.endScale - fx.startScale) * t);
      fx.sprite.setAlpha(1 - t);
    }

    for (let i = this.floatTexts.length - 1; i >= 0; i--) {
      const ft = this.floatTexts[i];
      ft.life += dt;
      if (ft.life >= ft.maxLife) {
        ft.text.destroy();
        this.floatTexts.splice(i, 1);
        continue;
      }
      const t = ft.life / ft.maxLife;
      ft.text.y += ft.vy * dt;
      ft.text.setScale(t < 0.15 ? 0.6 + (t / 0.15) * 0.55 : 1.15 - t * 0.2);
      ft.text.setAlpha(t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1);
    }
  }
}

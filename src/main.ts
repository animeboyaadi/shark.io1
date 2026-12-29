import Phaser from 'phaser';
import { GameScene } from './scenes/GameScene';
import { SoundSystem } from './systems/sound';
import { SaveManager } from './systems/storage';
import { OverlayUI } from './ui/OverlayUI';

function enableTileSpriteHardwareRepeat(game: Phaser.Game): void {
  const nodes = (game.renderer as unknown as { renderNodes?: { getNode?: (k: string) => any } })?.renderNodes;
  const submitter = nodes?.getNode?.('SubmitterTileSprite');
  const texturer = nodes?.getNode?.('TexturerTileSprite');
  if (!submitter || !texturer || texturer._hwRepeatPatched) return;
  texturer._hwRepeatPatched = true;
  const origRun = texturer.run;
  texturer.run = function (this: any, ctx: any, go: any, el: any) {
    origRun.call(this, ctx, go, el);
    const f = this.frame;
    const glTex = f?.source?.glTexture;
    const hwRepeat =
      !go.isCropped &&
      glTex?.wrapS === Phaser.Textures.WrapMode.REPEAT &&
      glTex?.wrapT === Phaser.Textures.WrapMode.REPEAT &&
      f.u0 === 0 &&
      f.v0 === 1 &&
      f.u1 === 1 &&
      f.v1 === 0;
    submitter._renderOptions.wrapFrame = !hwRepeat;
    if (hwRepeat) {
      const q = this.uvMatrix.quad;
      q[1] = 1 - q[1];
      q[3] = 1 - q[3];
      q[5] = 1 - q[5];
      q[7] = 1 - q[7];
    }
  };
}

async function boot(): Promise<void> {
  // Wait briefly for offline OFL fonts so Canvas text uses Lilita One crisply
  if (document.fonts?.ready) {
    await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 350))]);
  }

  const saveManager = new SaveManager();
  await saveManager.init();

  const soundSystem = new SoundSystem();
  void soundSystem.preload();

  const gameScene = new GameScene();
  gameScene.initServices(saveManager, soundSystem);

  const uiRoot = document.getElementById('ui-root')!;
  const overlayUI = new OverlayUI(uiRoot, gameScene, saveManager, soundSystem);

  gameScene.onHudUpdate = (snap) => overlayUI.updateHud(snap);
  gameScene.onRunEnded = (summary) => overlayUI.showRunEnded(summary);
  gameScene.onBanner = (msg) => overlayUI.showBanner(msg);

  const config: Phaser.Types.Core.GameConfig = {
    type: Phaser.AUTO,
    parent: 'game-container',
    backgroundColor: '#158ec4',
    scale: {
      mode: Phaser.Scale.RESIZE,
      width: window.innerWidth,
      height: window.innerHeight,
    },
    render: {
      antialias: true,
      mipmapFilter: 'LINEAR_MIPMAP_LINEAR',
      maxTextures: 1,
    },
    scene: [gameScene],
    callbacks: {
      postBoot: enableTileSpriteHardwareRepeat,
    },
  };

  const game = new Phaser.Game(config);

  // Handle WebGL context loss gracefully
  game.canvas?.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
  });

  // Expose typed window.game debug & playtest handle
  window.game = {
    get state() {
      const p = gameScene.sim.player;
      const boss = gameScene.sim.bossShark;
      const aliveBots = gameScene.sim.sharks.filter((s) => !s.isPlayer && s.alive);
      const botAvgSpeed =
        aliveBots.length > 0
          ? Math.round((aliveBots.reduce((acc, b) => acc + b.speed, 0) / aliveBots.length) * 10) / 10
          : 0;
      return {
        screen: gameScene.sim.screen,
        mode: gameScene.sim.mode,
        score: p ? p.lengthMeters : 0,
        lives: p && p.alive ? 1 : 0,
        kills: p ? p.kills : 0,
        coins: saveManager.data.coins + gameScene.sim.runCoins,
        gems: (saveManager.data.gems ?? 0) + gameScene.sim.runGems,
        freeSpinAvailable: saveManager.canSpinToday(),
        adSpinsRemaining: saveManager.getAdSpinsRemaining(),
        hasActiveMatch: saveManager.hasActiveMatch(),
        adsRemoved: Boolean(saveManager.data.adsRemoved),
        adOverlayActive: overlayUI.isAdOverlayActive(),
        completedRounds: saveManager.data.completedRounds ?? 0,
        player: p
          ? { x: Math.round(p.x), y: Math.round(p.y), length: p.lengthMeters, tier: p.tier, alive: p.alive }
          : null,
        botCount: aliveBots.length,
        totalSharks: gameScene.sim.sharks.filter((s) => s.alive).length,
        arenaRadius: gameScene.sim.arenaRadius,
        stormRingRadius: gameScene.sim.stormRingRadius !== null ? Math.round(gameScene.sim.stormRingRadius) : null,
        timeLeft: gameScene.sim.modeTimeLeft !== null ? Math.round(gameScene.sim.modeTimeLeft * 10) / 10 : null,
        bossHp: boss && boss.alive ? Math.round(boss.hp ?? 0) : null,
        reviveAvailable: !gameScene.sim.reviveUsed,
        playerWon: gameScene.sim.playerWon,
        specialFishActive: gameScene.sim.specialFishes.length > 0,
        specialFishCount: gameScene.sim.specialFishes.length,
        treasureChestCount: gameScene.sim.treasureChests.length,
        treasureChests: gameScene.sim.treasureChests.map((c) => ({
          x: Math.round(c.x),
          y: Math.round(c.y),
          gemReward: c.gemReward,
          scoreBonus: c.scoreBonus,
        })),
        goldFishCount: gameScene.sim.goldFish.length,
        jellyfishCount: gameScene.sim.jellyfish.length,
        diverCount: gameScene.sim.divers.length,
        waterStormCount: gameScene.sim.waterStorms.length,
        playerTrappedTimer: p ? Math.round(p.trappedTimer * 100) / 100 : 0,
        boostCooldown: p ? Math.round(p.boostCooldown * 100) / 100 : 0,
        leaderId: gameScene.sim.leaderId,
        playerSpeed: p ? Math.round(p.speed) : 0,
        botAvgSpeed,
        topThree: gameScene.sim.sharks
          .filter((s) => s.alive && s.rank >= 1 && s.rank <= 3)
          .sort((a, b) => a.rank - b.rank)
          .map((s) => ({
            id: s.id,
            rank: s.rank,
            x: Math.round(s.x),
            y: Math.round(s.y),
            length: s.lengthMeters,
            isPlayer: s.isPlayer,
          })),
      };
    },
    sim(seconds: number) {
      gameScene.stepSimulation(seconds);
    },
    pause() {
      gameScene.pauseGame();
    },
    resume() {
      gameScene.resumeGame();
    },
    startGame(mode) {
      overlayUI.closeAllModals();
      gameScene.startRun(mode);
    },
    resumeSavedMatch() {
      overlayUI.closeAllModals();
      return gameScene.resumeSavedMatch(false);
    },
    setMode(mode) {
      overlayUI.selectMode(mode);
    },
    openModes() {
      overlayUI.openModesModal();
    },
    openUpgrades() {
      overlayUI.openUpgradesModal();
    },
    openShop() {
      overlayUI.openShopModal();
    },
    openSpin() {
      overlayUI.openSpinModal();
    },
    openMarketplace() {
      overlayUI.openMarketplaceModal();
    },
    triggerEmote(id) {
      gameScene.triggerPlayerEmote(id);
    },
  };

  // Pause & persist mid-match state cleanly on background tab or stop/unload
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && gameScene.sim.screen === 'playing') {
      gameScene.pauseGame();
    }
  });
  window.addEventListener('pagehide', () => {
    if (gameScene.sim.screen === 'playing') {
      gameScene.pauseGame();
    }
  });
}

void boot();

import Phaser from 'phaser';
import type { SharkSkinDef } from '../types';

const FRAME_W = 256;
const FRAME_H = 256;
const COLS = 4;
const ROWS = 4; // Rows 0-1: facing right (f0..f7); Rows 2-3: vertically pre-flipped for left-facing (f0_L..f7_L)
const SHEET_W = FRAME_W * COLS; // 1024 (POT)
const SHEET_H = FRAME_H * ROWS; // 1024 (POT)

export interface RasterSkinMapping {
  assetKey: string;
  assetPath: string;
  filter?: string;
}

const BASE_SHARK_ASSETS: Record<string, string> = {
  raw_shark_crimson: 'assets/sprites/shark_crimson.png',
  raw_shark_purple_apex: 'assets/sprites/shark_purple_apex.png',
  raw_shark_great_white: 'assets/sprites/shark_great_white.png',
  raw_shark_hammerhead: 'assets/sprites/shark_hammerhead.png',
  raw_shark_mako: 'assets/sprites/shark_mako.png',
  raw_shark_tiger: 'assets/sprites/shark_tiger.png',
  raw_shark_reef_pink: 'assets/sprites/shark_reef_pink.png',
  raw_shark_cyber: 'assets/sprites/shark_cyber.png',
  raw_shark_lava: 'assets/sprites/shark_lava.png',
  raw_shark_orca: 'assets/sprites/shark_orca.png',
  raw_shark_sawshark: 'assets/sprites/shark_sawshark.png',
  raw_shark_goblin: 'assets/sprites/shark_goblin.png',
  raw_shark_whale: 'assets/sprites/shark_whale.png',
  raw_shark_pirate: 'assets/sprites/shark_pirate.png',
  raw_shark_ice: 'assets/sprites/shark_ice.png',
  raw_shark_neon: 'assets/sprites/shark_neon.png',
  raw_shark_venom_viper: 'assets/sprites/shark_venom_viper.png',
  raw_shark_steampunk: 'assets/sprites/shark_steampunk.png',
  raw_shark_sunburst_tiger: 'assets/sprites/shark_sunburst_tiger.png',
  raw_shark_apex_kraken: 'assets/sprites/shark_apex_kraken.png',
};

const SKIN_TO_RASTER: Record<string, RasterSkinMapping> = {
  crimson_apex: { assetKey: 'raw_shark_crimson', assetPath: BASE_SHARK_ASSETS.raw_shark_crimson },
  purple_apex: { assetKey: 'raw_shark_purple_apex', assetPath: BASE_SHARK_ASSETS.raw_shark_purple_apex },
  great_white: { assetKey: 'raw_shark_great_white', assetPath: BASE_SHARK_ASSETS.raw_shark_great_white },
  hammerhead: { assetKey: 'raw_shark_hammerhead', assetPath: BASE_SHARK_ASSETS.raw_shark_hammerhead },
  mako: { assetKey: 'raw_shark_mako', assetPath: BASE_SHARK_ASSETS.raw_shark_mako },
  tiger_shark: { assetKey: 'raw_shark_tiger', assetPath: BASE_SHARK_ASSETS.raw_shark_tiger },
  reef_pink: { assetKey: 'raw_shark_reef_pink', assetPath: BASE_SHARK_ASSETS.raw_shark_reef_pink },
  cyber_shark: { assetKey: 'raw_shark_cyber', assetPath: BASE_SHARK_ASSETS.raw_shark_cyber },
  lava_megalodon: { assetKey: 'raw_shark_lava', assetPath: BASE_SHARK_ASSETS.raw_shark_lava },
  frost_orca: { assetKey: 'raw_shark_orca', assetPath: BASE_SHARK_ASSETS.raw_shark_orca },
  galaxy_sawshark: { assetKey: 'raw_shark_sawshark', assetPath: BASE_SHARK_ASSETS.raw_shark_sawshark },
  goblin_shark: { assetKey: 'raw_shark_goblin', assetPath: BASE_SHARK_ASSETS.raw_shark_goblin },
  whale_shark: { assetKey: 'raw_shark_whale', assetPath: BASE_SHARK_ASSETS.raw_shark_whale },
  pirate_shark: { assetKey: 'raw_shark_pirate', assetPath: BASE_SHARK_ASSETS.raw_shark_pirate },
  ice_shark: { assetKey: 'raw_shark_ice', assetPath: BASE_SHARK_ASSETS.raw_shark_ice },
  neon_shark: { assetKey: 'raw_shark_neon', assetPath: BASE_SHARK_ASSETS.raw_shark_neon },
  venom_viper: { assetKey: 'raw_shark_venom_viper', assetPath: BASE_SHARK_ASSETS.raw_shark_venom_viper },
  steampunk_dreadnought: { assetKey: 'raw_shark_steampunk', assetPath: BASE_SHARK_ASSETS.raw_shark_steampunk },
  sunburst_tiger: { assetKey: 'raw_shark_sunburst_tiger', assetPath: BASE_SHARK_ASSETS.raw_shark_sunburst_tiger },
  apex_kraken: { assetKey: 'raw_shark_apex_kraken', assetPath: BASE_SHARK_ASSETS.raw_shark_apex_kraken },
  // Distinct glossy variants preserving 100% of the 2.5D cartoon illustration style
  reef_shark: {
    assetKey: 'raw_shark_great_white',
    assetPath: BASE_SHARK_ASSETS.raw_shark_great_white,
    filter: 'hue-rotate(-36deg) saturate(1.12) brightness(1.03)',
  },
  golden_sun: {
    assetKey: 'raw_shark_crimson',
    assetPath: BASE_SHARK_ASSETS.raw_shark_crimson,
    filter: 'hue-rotate(42deg) saturate(1.35) brightness(1.18)',
  },
  neon_abyss: {
    assetKey: 'raw_shark_cyber',
    assetPath: BASE_SHARK_ASSETS.raw_shark_cyber,
    filter: 'hue-rotate(92deg) saturate(1.45) brightness(1.08)',
  },
  jade_kraken: {
    assetKey: 'raw_shark_hammerhead',
    assetPath: BASE_SHARK_ASSETS.raw_shark_hammerhead,
    filter: 'hue-rotate(-46deg) saturate(1.18) brightness(1.04)',
  },
  arctic_hammer: {
    assetKey: 'raw_shark_hammerhead',
    assetPath: BASE_SHARK_ASSETS.raw_shark_hammerhead,
    filter: 'hue-rotate(-14deg) saturate(0.72) brightness(1.24)',
  },
  emerald_goblin: {
    assetKey: 'raw_shark_goblin',
    assetPath: BASE_SHARK_ASSETS.raw_shark_goblin,
    filter: 'hue-rotate(155deg) saturate(1.25) brightness(1.02)',
  },
  phantom_pirate: {
    assetKey: 'raw_shark_pirate',
    assetPath: BASE_SHARK_ASSETS.raw_shark_pirate,
    filter: 'hue-rotate(-38deg) saturate(1.42) brightness(1.08)',
  },
  glacier_emperor: {
    assetKey: 'raw_shark_ice',
    assetPath: BASE_SHARK_ASSETS.raw_shark_ice,
    filter: 'hue-rotate(58deg) saturate(1.3) brightness(1.05)',
  },
  plasma_neon: {
    assetKey: 'raw_shark_neon',
    assetPath: BASE_SHARK_ASSETS.raw_shark_neon,
    filter: 'hue-rotate(-95deg) saturate(1.28) brightness(1.08)',
  },
  toxic_bull: {
    assetKey: 'raw_shark_tiger',
    assetPath: BASE_SHARK_ASSETS.raw_shark_tiger,
    filter: 'hue-rotate(52deg) saturate(1.28) brightness(1.04)',
  },
  coral_thresher: {
    assetKey: 'raw_shark_crimson',
    assetPath: BASE_SHARK_ASSETS.raw_shark_crimson,
    filter: 'hue-rotate(20deg) saturate(1.22) brightness(1.08)',
  },
  royal_whale: {
    assetKey: 'raw_shark_whale',
    assetPath: BASE_SHARK_ASSETS.raw_shark_whale,
    filter: 'hue-rotate(28deg) saturate(1.38) brightness(1.08)',
  },
};

export function getSkinRasterMapping(skinId: string): RasterSkinMapping {
  return SKIN_TO_RASTER[skinId] ?? SKIN_TO_RASTER.crimson_apex;
}

export function preloadCharacterSprites(scene: Phaser.Scene): void {
  // Base 2.5D illustrated shark sprites
  for (const [key, path] of Object.entries(BASE_SHARK_ASSETS)) {
    if (!scene.textures.exists(key)) {
      scene.load.image(key, path);
    }
  }
  // Ocean prey fish species (0-3 classic reef + 4-11 reference small fish designs) + shiny Gold Fish
  const fishPaths = [
    ['fish_0', 'assets/sprites/fish_orange.png'],
    ['fish_1', 'assets/sprites/fish_blue.png'],
    ['fish_2', 'assets/sprites/fish_yellow.png'],
    ['fish_3', 'assets/sprites/fish_pink.png'],
    ['fish_4', 'assets/sprites/fish_neon_guppy.png'],
    ['fish_5', 'assets/sprites/fish_cyber_tetra.png'],
    ['fish_6', 'assets/sprites/fish_abyss_angler.png'],
    ['fish_7', 'assets/sprites/fish_starlight_betta.png'],
    ['fish_8', 'assets/sprites/fish_ghost_puffer.png'],
    ['fish_9', 'assets/sprites/fish_magma_lionfish.png'],
    ['fish_10', 'assets/sprites/fish_venom_barb.png'],
    ['fish_11', 'assets/sprites/fish_steampunk_seahorse.png'],
    ['fish_gold', 'assets/sprites/fish_gold.png'],
    ['jellyfish_hazard', 'assets/sprites/jellyfish_hazard.png'],
    ['human_diver', 'assets/sprites/human_diver.png'],
  ];
  for (const [key, path] of fishPaths) {
    if (!scene.textures.exists(key)) {
      scene.load.image(key, path);
    }
  }
  // Ocean floor coral reefs, coral leaves/seaweed, and underwater flowers
  const reefPaths = [
    ['reef_coral_cluster', 'assets/sprites/reef_coral_cluster.png'],
    ['reef_seaweed_leaves', 'assets/sprites/reef_seaweed_leaves.png'],
    ['reef_underwater_flowers', 'assets/sprites/reef_underwater_flowers.png'],
  ];
  for (const [key, path] of reefPaths) {
    if (!scene.textures.exists(key)) {
      scene.load.image(key, path);
    }
  }
  // Special fish
  const specialPaths = [
    ['special_golden_tuna', 'assets/sprites/special_golden_tuna.png'],
    ['special_rainbow_swordfish', 'assets/sprites/special_rainbow_swordfish.png'],
    ['special_electric_manta', 'assets/sprites/special_electric_manta.png'],
  ];
  for (const [key, path] of specialPaths) {
    if (!scene.textures.exists(key)) {
      scene.load.image(key, path);
    }
  }
  // #1 Leader Golden Crown
  if (!scene.textures.exists('crown')) {
    scene.load.image('crown', 'assets/sprites/crown_gold.png');
  }
  // Golden Treasure Chest (rare ocean floor bonus)
  if (!scene.textures.exists('treasure_chest_gold')) {
    scene.load.image('treasure_chest_gold', 'assets/sprites/treasure_chest_gold.png');
  }
}

/**
 * Generates vertically pre-flipped copies (`*_L`) of fish, divers & special fish textures
 * so swimming left keeps dorsal fins and divers upright with positive WebGL scale (no flipY).
 */
export function buildFlippedFishTextures(scene: Phaser.Scene): void {
  const keys = [
    'fish_0',
    'fish_1',
    'fish_2',
    'fish_3',
    'fish_4',
    'fish_5',
    'fish_6',
    'fish_7',
    'fish_8',
    'fish_9',
    'fish_10',
    'fish_11',
    'fish_gold',
    'human_diver',
    'special_golden_tuna',
    'special_rainbow_swordfish',
    'special_electric_manta',
  ];
  for (const key of keys) {
    const flippedKey = `${key}_L`;
    if (scene.textures.exists(flippedKey) || !scene.textures.exists(key)) continue;
    const srcImg = scene.textures.get(key).getSourceImage() as HTMLImageElement | HTMLCanvasElement | undefined;
    if (!srcImg) continue;
    const w = srcImg instanceof HTMLImageElement ? srcImg.naturalWidth || srcImg.width : srcImg.width;
    const h = srcImg instanceof HTMLImageElement ? srcImg.naturalHeight || srcImg.height : srcImg.height;
    if (w <= 0 || h <= 0) continue;

    const ct = scene.textures.createCanvas(flippedKey, w, h);
    if (!ct) continue;
    const ctx = ct.getContext();
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.translate(0, h);
    ctx.scale(1, -1);
    ctx.drawImage(srcImg, 0, 0, w, h);
    ctx.restore();
    ct.refresh();
  }
}

/**
 * Derives crisp metallic Silver (#2) and Bronze (#3) crown textures from the preloaded
 * 2.5D Gold crown (`crown`) so all Top 3 crowns share identical glossy shading and outlines.
 */
export function buildRankCrownTextures(scene: Phaser.Scene): void {
  if (!scene.textures.exists('crown')) return;
  const srcImg = scene.textures.get('crown').getSourceImage() as HTMLImageElement | HTMLCanvasElement | undefined;
  if (!srcImg) return;
  const w = srcImg instanceof HTMLImageElement ? srcImg.naturalWidth || srcImg.width : srcImg.width;
  const h = srcImg instanceof HTMLImageElement ? srcImg.naturalHeight || srcImg.height : srcImg.height;
  if (w <= 0 || h <= 0) return;

  const variants: Array<{ key: string; mode: 'silver' | 'bronze' }> = [
    { key: 'crown_silver', mode: 'silver' },
    { key: 'crown_bronze', mode: 'bronze' },
  ];

  for (const v of variants) {
    if (scene.textures.exists(v.key)) continue;
    const ct = scene.textures.createCanvas(v.key, w, h);
    if (!ct) continue;
    const ctx = ct.getContext();
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(srcImg, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;

    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3];
      if (a === 0) continue;
      const r = d[i];
      const g = d[i + 1];
      const b = d[i + 2];
      const lum = (0.3 * r + 0.59 * g + 0.11 * b) / 255;

      if (v.mode === 'silver') {
        const s = Math.pow(lum, 0.92);
        const hi = s > 0.72 ? (s - 0.72) * 0.65 : 0;
        d[i] = Math.min(255, Math.round((s * 0.88 + hi * 0.4) * 255));
        d[i + 1] = Math.min(255, Math.round((s * 0.94 + hi * 0.45) * 255));
        d[i + 2] = Math.min(255, Math.round((Math.min(1, s * 1.06 + 0.04) + hi * 0.35) * 255));
      } else {
        const s = Math.pow(lum, 1.04);
        d[i] = Math.min(255, Math.round(Math.min(1, s * 1.08 + 0.03) * 255));
        d[i + 1] = Math.min(255, Math.round(s * 0.63 * 255));
        d[i + 2] = Math.min(255, Math.round(s * 0.34 * 255));
      }
    }

    ctx.putImageData(imgData, 0, 0);
    ct.refresh();
  }
}

interface SharkHeadBounds {
  hingeU: number;
  noseU: number;
  mouthV: number;
  headSpanV: number;
}

/**
 * Samples the opaque pixels of a shark sprite once to locate its nose tip,
 * jaw hinge, and mouth seam so articulated jaws align cleanly on every skin.
 */
function measureSharkHeadBounds(source: HTMLImageElement | HTMLCanvasElement): SharkHeadBounds {
  const fallback: SharkHeadBounds = { hingeU: 0.7, noseU: 0.93, mouthV: 0.56, headSpanV: 0.24 };
  try {
    const sampleSize = 128;
    const c = document.createElement('canvas');
    c.width = sampleSize;
    c.height = sampleSize;
    const ctx = c.getContext('2d');
    if (!ctx) return fallback;
    ctx.clearRect(0, 0, sampleSize, sampleSize);
    ctx.drawImage(source, 0, 0, sampleSize, sampleSize);
    const data = ctx.getImageData(0, 0, sampleSize, sampleSize).data;

    let minX = sampleSize;
    let maxX = 0;
    for (let y = 0; y < sampleSize; y++) {
      for (let x = 0; x < sampleSize; x++) {
        if (data[(y * sampleSize + x) * 4 + 3] > 35) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
        }
      }
    }
    if (maxX <= minX + 10) return fallback;

    const spanX = maxX - minX;
    const headStartX = Math.floor(minX + spanX * 0.72);
    const headEndX = Math.min(sampleSize - 1, Math.ceil(minX + spanX * 0.95));

    let headMinY = sampleSize;
    let headMaxY = 0;
    for (let y = 0; y < sampleSize; y++) {
      for (let x = headStartX; x <= headEndX; x++) {
        if (data[(y * sampleSize + x) * 4 + 3] > 40) {
          if (y < headMinY) headMinY = y;
          if (y > headMaxY) headMaxY = y;
        }
      }
    }
    if (headMaxY <= headMinY + 6) return fallback;

    const hingeU = (minX + spanX * 0.69) / sampleSize;
    const noseU = maxX / sampleSize;
    // Mouth seam sits in the lower-mid portion of the shark's snout (below eye, above chin)
    const mouthV = (headMinY + (headMaxY - headMinY) * 0.62) / sampleSize;
    const headSpanV = Math.max(0.14, (headMaxY - headMinY) / sampleSize);
    return { hingeU, noseU, mouthV, headSpanV };
  } catch {
    return fallback;
  }
}

/**
 * Renders one undulating swim frame (or articulated open-jaw bite frame when jawOpen > 0)
 * of a raster shark sprite onto ctx at (ox, oy).
 */
function drawUndulatingRasterShark(
  ctx: CanvasRenderingContext2D,
  source: HTMLImageElement | HTMLCanvasElement,
  ox: number,
  oy: number,
  swimPhase: number,
  jawOpen: number,
  filter?: string,
  flipVertical = false,
  headBounds?: SharkHeadBounds,
): void {
  const srcW = source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
  const srcH = source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;
  if (srcW <= 0 || srcH <= 0) return;

  const fit = Math.min(220 / srcW, 220 / srcH);
  const drawW = srcW * fit * (1 + jawOpen * 0.05);
  const drawH = srcH * fit * (1 - jawOpen * 0.02);
  const dstLeft = (FRAME_W - drawW) * 0.5;
  const dstTop = (FRAME_H - drawH) * 0.5;

  ctx.save();
  ctx.translate(ox, oy);
  if (flipVertical) {
    ctx.translate(0, FRAME_H);
    ctx.scale(1, -1);
  }
  if (filter) {
    ctx.filter = filter;
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const hb = headBounds ?? { hingeU: 0.7, noseU: 0.93, mouthV: 0.56, headSpanV: 0.24 };

  if (jawOpen <= 0.02) {
    const slices = 22;
    const srcSliceW = srcW / slices;
    const dstSliceW = drawW / slices;

    for (let i = 0; i < slices; i++) {
      // u = 0 at tail (left), u = 1 at nose (right)
      const u = (i + 0.5) / slices;
      // Head stays steady (u > 0.72), rear body & tail undulate organically
      const tailWeight = Math.pow(Math.max(0, 1 - u / 0.84), 1.65);
      const wave = Math.sin(swimPhase - (1 - u) * 3.1) * 12.5 * tailWeight;

      const sx = i * srcSliceW;
      const sw = Math.min(srcSliceW + 0.5, srcW - sx);
      const dx = dstLeft + i * dstSliceW;
      ctx.drawImage(source, sx, 0, sw, srcH, dx, dstTop + wave, dstSliceW + 0.85, drawH);
    }
    ctx.restore();
    return;
  }

  // --- Articulated Jaw Bite Frame (jawOpen in (0, 1]) ---
  const hingeU = hb.hingeU;
  const hingeSrcX = hingeU * srcW;
  const hingeDstX = dstLeft + hingeU * drawW;
  const mouthSrcY = hb.mouthV * srcH;
  const mouthDstY = dstTop + hb.mouthV * drawH;
  const jawLen = Math.max(26, (hb.noseU - hingeU) * drawW);

  const upperAngle = -0.28 * jawOpen;
  const lowerAngle = 0.44 * jawOpen;

  // 1. Rear body & tail slices up to the jaw hinge (overlapping slightly to prevent any seam)
  const bodySlices = 16;
  const bodySrcEnd = Math.min(srcW, hingeSrcX + srcW * 0.025);
  const bodyDstEnd = dstLeft + (bodySrcEnd / srcW) * drawW;
  const bodySrcStep = bodySrcEnd / bodySlices;
  const bodyDstStep = (bodyDstEnd - dstLeft) / bodySlices;

  for (let i = 0; i < bodySlices; i++) {
    const u = ((i + 0.5) / bodySlices) * hingeU;
    const tailWeight = Math.pow(Math.max(0, 1 - u / Math.max(0.1, hingeU)), 1.6);
    const wave = Math.sin(swimPhase - (1 - u) * 3.1) * (12.5 + jawOpen * 3.0) * tailWeight;
    const sx = i * bodySrcStep;
    const sw = Math.min(bodySrcStep + 0.6, bodySrcEnd - sx);
    const dx = dstLeft + i * bodyDstStep;
    ctx.drawImage(source, sx, 0, sw, srcH, dx, dstTop + wave, bodyDstStep + 0.9, drawH);
  }

  // 2. Bold 2.5D open mouth cavity, cartoon tongue, and gleaming white razor teeth
  const upperTipX = hingeDstX + Math.cos(upperAngle) * (jawLen * 0.92);
  const upperTipY = mouthDstY + Math.sin(upperAngle) * (jawLen * 0.92);
  const lowerTipX = hingeDstX + Math.cos(lowerAngle) * (jawLen * 0.86);
  const lowerTipY = mouthDstY + Math.sin(lowerAngle) * (jawLen * 0.86);

  ctx.save();
  // Dark crimson throat interior
  const mouthGrad = ctx.createLinearGradient(hingeDstX - 4, mouthDstY, upperTipX, lowerTipY);
  mouthGrad.addColorStop(0, '#3a0411');
  mouthGrad.addColorStop(0.55, '#8c1229');
  mouthGrad.addColorStop(1, '#c92642');

  ctx.beginPath();
  ctx.moveTo(hingeDstX - 5, mouthDstY);
  ctx.quadraticCurveTo(
    hingeDstX + jawLen * 0.45,
    mouthDstY + Math.sin(upperAngle) * jawLen * 0.35 - 4 * jawOpen,
    upperTipX,
    upperTipY + 2,
  );
  ctx.quadraticCurveTo(
    hingeDstX + jawLen * 0.68,
    mouthDstY + 4 * jawOpen,
    lowerTipX,
    lowerTipY - 2,
  );
  ctx.closePath();
  ctx.fillStyle = mouthGrad;
  ctx.fill();
  ctx.lineWidth = 2.8;
  ctx.strokeStyle = '#0b1e36';
  ctx.stroke();

  // Soft pink cartoon tongue nestled inside the mouth
  if (jawOpen > 0.35) {
    ctx.beginPath();
    ctx.ellipse(
      hingeDstX + jawLen * 0.34,
      mouthDstY + 6.5 * jawOpen,
      jawLen * 0.24,
      Math.max(3.5, 6.2 * jawOpen),
      lowerAngle * 0.55,
      0,
      Math.PI * 2,
    );
    ctx.fillStyle = '#ff6b8b';
    ctx.fill();
  }

  // Gleaming white triangular shark teeth along upper jaw
  const upperTeethCount = jawOpen > 0.7 ? 5 : 4;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#0b1e36';
  ctx.lineWidth = 1.6;
  ctx.lineJoin = 'round';
  for (let t = 0; t < upperTeethCount; t++) {
    const frac = 0.22 + (t / Math.max(1, upperTeethCount - 1)) * 0.66;
    const bx = hingeDstX + Math.cos(upperAngle) * (jawLen * frac);
    const by = mouthDstY + Math.sin(upperAngle) * (jawLen * frac);
    const toothLen = (5.5 + (t % 2) * 2.2) * (0.65 + jawOpen * 0.45);
    const halfW = 3.2;
    const nx = -Math.sin(upperAngle);
    const ny = Math.cos(upperAngle);
    const tx = Math.cos(upperAngle);
    const ty = Math.sin(upperAngle);
    ctx.beginPath();
    ctx.moveTo(bx - tx * halfW, by - ty * halfW);
    ctx.lineTo(bx + nx * toothLen, by + ny * toothLen);
    ctx.lineTo(bx + tx * halfW, by + ty * halfW);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Gleaming white triangular shark teeth along lower jaw
  const lowerTeethCount = jawOpen > 0.7 ? 4 : 3;
  for (let t = 0; t < lowerTeethCount; t++) {
    const frac = 0.24 + (t / Math.max(1, lowerTeethCount - 1)) * 0.58;
    const bx = hingeDstX + Math.cos(lowerAngle) * (jawLen * frac);
    const by = mouthDstY + Math.sin(lowerAngle) * (jawLen * frac);
    const toothLen = (4.8 + (t % 2) * 1.8) * (0.65 + jawOpen * 0.45);
    const halfW = 2.9;
    const nx = Math.sin(lowerAngle);
    const ny = -Math.cos(lowerAngle);
    const tx = Math.cos(lowerAngle);
    const ty = Math.sin(lowerAngle);
    ctx.beginPath();
    ctx.moveTo(bx - tx * halfW, by - ty * halfW);
    ctx.lineTo(bx + nx * toothLen, by + ny * toothLen);
    ctx.lineTo(bx + tx * halfW, by + ty * halfW);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  const headSrcW = Math.max(1, srcW - hingeSrcX);
  const headDstW = Math.max(1, dstLeft + drawW - hingeDstX);
  const upperDstH = Math.max(1, mouthDstY - dstTop);
  const lowerDstH = Math.max(1, dstTop + drawH - mouthDstY);

  // 3. Articulated Upper Head / Snout (rotates upward around jaw hinge)
  ctx.save();
  ctx.translate(hingeDstX, mouthDstY);
  ctx.rotate(upperAngle);
  ctx.drawImage(source, hingeSrcX, 0, headSrcW, mouthSrcY, -2, -upperDstH, headDstW + 2, upperDstH + 1);
  ctx.restore();

  // 4. Articulated Lower Jaw / Chin (rotates downward around jaw hinge)
  ctx.save();
  ctx.translate(hingeDstX, mouthDstY);
  ctx.rotate(lowerAngle);
  ctx.drawImage(
    source,
    hingeSrcX,
    mouthSrcY,
    headSrcW,
    Math.max(1, srcH - mouthSrcY),
    -2,
    -1,
    headDstW + 2,
    lowerDstH + 1,
  );
  ctx.restore();

  ctx.restore();
}

export function getSharkTextureKey(skinId: string): string {
  return `shark_sheet_${skinId}`;
}

export function ensureSharkTexture(scene: Phaser.Scene, skin: SharkSkinDef): string {
  const key = getSharkTextureKey(skin.id);
  if (scene.textures.exists(key)) return key;

  const mapping = getSkinRasterMapping(skin.id);
  const srcTex = scene.textures.exists(mapping.assetKey) ? scene.textures.get(mapping.assetKey) : null;
  const rawImg = srcTex?.getSourceImage() as HTMLImageElement | HTMLCanvasElement | undefined;

  if (!rawImg) {
    return key;
  }

  // Pre-apply CSS color filter ONCE onto a compact offscreen canvas instead of 350+ times per sheet
  let srcImg: HTMLImageElement | HTMLCanvasElement = rawImg;
  if (mapping.filter) {
    const rw = rawImg instanceof HTMLImageElement ? rawImg.naturalWidth || rawImg.width : rawImg.width;
    const rh = rawImg instanceof HTMLImageElement ? rawImg.naturalHeight || rawImg.height : rawImg.height;
    const pre = document.createElement('canvas');
    pre.width = Math.min(256, Math.max(64, rw));
    pre.height = Math.max(64, Math.round((pre.width / Math.max(1, rw)) * rh));
    const pctx = pre.getContext('2d');
    if (pctx) {
      pctx.filter = mapping.filter;
      pctx.imageSmoothingEnabled = true;
      pctx.imageSmoothingQuality = 'high';
      pctx.drawImage(rawImg, 0, 0, pre.width, pre.height);
      srcImg = pre;
    }
  }

  const headBounds = measureSharkHeadBounds(srcImg);

  const canvasTex = scene.textures.createCanvas(key, SHEET_W, SHEET_H);
  if (!canvasTex) return key;
  const ctx = canvasTex.getContext();
  ctx.clearRect(0, 0, SHEET_W, SHEET_H);

  // Rows 0-1: 6 swim frames (f0..f5) + half-open jaw (f6) + wide-open chomp jaw (f7)
  // Rows 2-3: vertically pre-flipped equivalents for left-facing (f0_L..f7_L)
  for (let i = 0; i < 8; i++) {
    const col = i % COLS;
    const row = Math.floor(i / COLS);
    const phase = i < 6 ? (i / 6) * Math.PI * 2 : i === 6 ? 0.45 : 3.55;
    const jawOpen = i < 6 ? 0 : i === 6 ? 0.52 : 1.0;

    const ox = col * FRAME_W;
    const oyR = row * FRAME_H;
    drawUndulatingRasterShark(ctx, srcImg, ox, oyR, phase, jawOpen, undefined, false, headBounds);
    canvasTex.add(`f${i}`, 0, ox, oyR, FRAME_W, FRAME_H);

    const oyL = (row + 2) * FRAME_H;
    drawUndulatingRasterShark(ctx, srcImg, ox, oyL, phase, jawOpen, undefined, true, headBounds);
    canvasTex.add(`f${i}_L`, 0, ox, oyL, FRAME_W, FRAME_H);
  }
  canvasTex.refresh();
  return key;
}

// --- HTML Canvas Preview Cache (for Shop Cards & Lobby Hero Canvas) ---
const previewImgCache = new Map<string, HTMLImageElement>();

function getPreviewImage(path: string, onLoad?: () => void): HTMLImageElement | null {
  let img = previewImgCache.get(path);
  if (!img) {
    img = new Image();
    img.src = path;
    previewImgCache.set(path, img);
  }
  if (img.complete && img.naturalWidth > 0) {
    return img;
  }
  if (onLoad) {
    img.addEventListener('load', onLoad, { once: true });
  }
  return null;
}

// Warm up hero, crown, and avatar preview images immediately
getPreviewImage('assets/ui/hero_great_white_lobby.png');
getPreviewImage('assets/ui/avatar_shark.png');
getPreviewImage('assets/ui/hero_shark_lobby.png');
getPreviewImage(BASE_SHARK_ASSETS.raw_shark_crimson);
getPreviewImage(BASE_SHARK_ASSETS.raw_shark_great_white);
getPreviewImage('assets/sprites/crown_gold.png');

export function drawSharkPreviewToCanvas(canvas: HTMLCanvasElement, skin: SharkSkinDef): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const mapping = getSkinRasterMapping(skin.id);
  const img = getPreviewImage(mapping.assetPath, () => drawSharkPreviewToCanvas(canvas, skin));
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!img) return;

  ctx.save();
  if (mapping.filter) {
    ctx.filter = mapping.filter;
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const natW = img.naturalWidth || img.width || 512;
  const natH = img.naturalHeight || img.height || 512;
  const fit = Math.min((canvas.width * 0.94) / natW, (canvas.height * 1.15) / natH);
  const drawW = natW * fit;
  const drawH = natH * fit;
  const dx = (canvas.width - drawW) * 0.5;
  const dy = (canvas.height - drawH) * 0.5;
  ctx.drawImage(img, dx, dy, drawW, drawH);
  ctx.restore();
}

function drawBubbleDot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, alpha = 0.72): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(210, 248, 255, 0.22)';
  ctx.fill();
  ctx.lineWidth = Math.max(1.2, r * 0.16);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.25, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();
}

export function drawLobbyHero(
  canvas: HTMLCanvasElement,
  skin: SharkSkinDef,
  timeSec: number,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const unit = Math.min(w / 1280, h / 720);

  // 1. Subtle breathing volumetric sunbeam glints from top-center
  ctx.save();
  for (let i = 0; i < 4; i++) {
    const pulse = 0.035 + 0.025 * Math.sin(timeSec * 1.15 + i * 1.5);
    const spread = (i - 1.5) * 0.18;
    const topX = w * (0.5 + spread * 0.35);
    const botX = w * (0.5 + spread * 1.35) + Math.sin(timeSec * 0.6 + i) * 18 * unit;
    const beamW = (70 + (i % 2) * 36) * unit;
    const grad = ctx.createLinearGradient(topX, 0, botX, h * 0.85);
    grad.addColorStop(0, `rgba(190, 250, 255, ${pulse * 1.4})`);
    grad.addColorStop(0.55, `rgba(120, 232, 255, ${pulse * 0.7})`);
    grad.addColorStop(1, 'rgba(120, 232, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(topX - beamW * 0.45, 0);
    ctx.lineTo(topX + beamW * 0.45, 0);
    ctx.lineTo(botX + beamW * 1.3, h * 0.88);
    ctx.lineTo(botX - beamW * 1.3, h * 0.88);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // 2. Gentle rising underwater bubbles around the center ocean
  for (let i = 0; i < 12; i++) {
    const bx = ((i * 0.081 + 0.14) % 0.76) * w + Math.sin(timeSec * 1.3 + i * 2.1) * 10 * unit;
    const speed = (22 + (i % 4) * 10) * unit;
    const by = h - (((timeSec * speed + i * 113 * unit) % (h + 50 * unit)) - 20 * unit);
    const br = (3.5 + (i % 4) * 2.6) * unit;
    drawBubbleDot(ctx, bx, by, br, 0.28 + (i % 3) * 0.13);
  }

  // 3. Centerpiece Expressive Cartoon Shark (reference Great White by default, or equipped Shark Shop skin)
  const heroBob = Math.sin(timeSec * 2.1) * 7 * unit;
  const heroX = w * 0.495;
  const heroY = h * 0.545 + heroBob;
  const heroW = Math.min(w * 0.45, h * 0.8);

  // Subtle soft underwater shadow beneath the shark
  ctx.save();
  ctx.translate(heroX, heroY + heroW * 0.24);
  ctx.fillStyle = 'rgba(4, 34, 62, 0.18)';
  ctx.beginPath();
  ctx.ellipse(0, 0, heroW * 0.34, heroW * 0.065, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const useIconicGreatWhite = skin.id === 'crimson_apex' || skin.id === 'great_white';
  if (useIconicGreatWhite) {
    const heroImg = getPreviewImage('assets/ui/hero_great_white_lobby.png');
    if (heroImg) {
      const aspect = heroImg.naturalHeight / Math.max(1, heroImg.naturalWidth);
      const drawW = heroW;
      const drawH = drawW * aspect;
      ctx.save();
      ctx.translate(heroX, heroY);
      ctx.rotate(Math.sin(timeSec * 1.55) * 0.02);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(heroImg, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
      ctx.restore();
    }
  } else {
    const mapping = getSkinRasterMapping(skin.id);
    const sharkImg = getPreviewImage(mapping.assetPath);
    if (sharkImg) {
      const scale = (heroW * 0.88) / FRAME_W;
      ctx.save();
      ctx.translate(heroX, heroY);
      ctx.rotate(Math.sin(timeSec * 1.7) * 0.028);
      ctx.scale(scale, scale);
      ctx.translate(-FRAME_W * 0.5, -FRAME_H * 0.5);
      drawUndulatingRasterShark(ctx, sharkImg, 0, 0, timeSec * 4.6, 0, mapping.filter, false);
      ctx.restore();
    }
  }

  // Crisp rising bubbles flanking the shark's snout & dorsal fin
  drawBubbleDot(ctx, heroX + heroW * 0.36, heroY - heroW * 0.16 - ((timeSec * 16) % 26) * unit, 10 * unit, 0.62);
  drawBubbleDot(ctx, heroX + heroW * 0.39, heroY - heroW * 0.09 - ((timeSec * 13 + 9) % 22) * unit, 6 * unit, 0.58);
  drawBubbleDot(ctx, heroX - heroW * 0.16, heroY - heroW * 0.12 - ((timeSec * 14 + 5) % 24) * unit, 6.5 * unit, 0.54);
}

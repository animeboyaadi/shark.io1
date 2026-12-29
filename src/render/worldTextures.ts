import Phaser from 'phaser';

const OUTLINE = '#0b1e36';

function createCanvasTex(
  scene: Phaser.Scene,
  key: string,
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
): void {
  if (scene.textures.exists(key)) return;
  const ct = scene.textures.createCanvas(key, w, h);
  if (!ct) return;
  const ctx = ct.getContext();
  ctx.clearRect(0, 0, w, h);
  draw(ctx, w, h);
  ct.refresh();
}

export function buildWorldTextures(scene: Phaser.Scene): void {
  // 1. Ocean Grid Tile (512x512 seamless bright turquoise-blue grid matching reference)
  createCanvasTex(scene, 'ocean_tile', 512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#209ed0';
    ctx.fillRect(0, 0, w, h);

    // Soft sunlit turquoise depth patches (tileable across edges)
    for (let i = 0; i < 18; i++) {
      const cx = (i * 139 + 41) % 512;
      const cy = (i * 227 + 67) % 512;
      const r = 75 + (i % 4) * 32;
      for (const ox of [-512, 0, 512]) {
        for (const oy of [-512, 0, 512]) {
          const g = ctx.createRadialGradient(cx + ox, cy + oy, 8, cx + ox, cy + oy, r);
          g.addColorStop(
            0,
            i % 2 === 0 ? 'rgba(92, 224, 255, 0.16)' : 'rgba(14, 114, 174, 0.13)',
          );
          g.addColorStop(1, 'rgba(32, 158, 208, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(cx + ox, cy + oy, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Crisp turquoise ocean grid lines (64px spacing)
    ctx.strokeStyle = 'rgba(148, 240, 255, 0.23)';
    ctx.lineWidth = 1.6;
    for (let x = 0; x <= w; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, h);
      ctx.stroke();
    }
    for (let y = 0; y <= h; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(w, y + 0.5);
      ctx.stroke();
    }
  });

  // 2. Sunlit Water Caustics Overlay (512x512 seamless Voronoi/cellular lacy water caustics)
  createCanvasTex(scene, 'caustic_tile', 512, 512, (ctx, w, h) => {
    // Generate deterministic cellular seed points for a seamless toroidal Voronoi web
    const pts: Array<{ x: number; y: number }> = [];
    const gridN = 6;
    const cell = w / gridN;
    for (let gy = 0; gy < gridN; gy++) {
      for (let gx = 0; gx < gridN; gx++) {
        const seed = (gx * 73 + gy * 151 + 19) % 97;
        const jx = ((seed * 37) % 100) / 100;
        const jy = ((seed * 53 + 29) % 100) / 100;
        pts.push({
          x: (gx + 0.18 + jx * 0.64) * cell,
          y: (gy + 0.18 + jy * 0.64) * cell,
        });
      }
    }

    // Render caustic ridges at 128x128 then upscale smoothly onto 512x512 for fast boot & soft organic caustics
    const small = document.createElement('canvas');
    small.width = 128;
    small.height = 128;
    const sctx = small.getContext('2d')!;
    const img = sctx.createImageData(128, 128);
    const data = img.data;
    const scale = w / 128;

    for (let py = 0; py < 128; py++) {
      const wy = py * scale;
      for (let px = 0; px < 128; px++) {
        const wx = px * scale;
        let d1 = 1e9;
        let d2 = 1e9;
        for (let i = 0; i < pts.length; i++) {
          let dx = Math.abs(wx - pts[i].x);
          let dy = Math.abs(wy - pts[i].y);
          if (dx > w * 0.5) dx = w - dx;
          if (dy > h * 0.5) dy = h - dy;
          const d = Math.sqrt(dx * dx + dy * dy);
          if (d < d1) {
            d2 = d1;
            d1 = d;
          } else if (d < d2) {
            d2 = d;
          }
        }
        const edge = d2 - d1;
        // Sharp bright caustic filaments where Voronoi cells meet
        const ridge = Math.max(0, 1 - edge / 14);
        const glow = Math.pow(ridge, 2.2);
        const idx = (py * 128 + px) * 4;
        data[idx] = 195;
        data[idx + 1] = 248;
        data[idx + 2] = 255;
        data[idx + 3] = Math.round(glow * 145);
      }
    }
    sctx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(small, 0, 0, w, h);
  });

  // 2b. Big Sweeping Ocean Surface Wave Swells (512x512 seamless POT — organic rolling ocean waves)
  createCanvasTex(scene, 'ocean_waves_tile', 512, 512, (ctx, w, h) => {
    const drawWaveBand = (
      baseY: number,
      amp: number,
      phase: number,
      swellWidth: number,
      crestWidth: number,
      alpha: number,
    ) => {
      for (const oy of [-h, 0, h]) {
        const cy = baseY + oy;
        const steps = 48;

        // 1. Broad soft turquoise-cyan rolling swell body
        ctx.beginPath();
        for (let i = 0; i <= steps; i++) {
          const u = i / steps;
          const x = u * w;
          const y = cy + Math.sin(u * Math.PI * 2 + phase) * amp + Math.sin(u * Math.PI * 4 + phase * 1.7) * (amp * 0.28);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = `rgba(145, 245, 255, ${alpha * 0.28})`;
        ctx.lineWidth = swellWidth;
        ctx.lineCap = 'round';
        ctx.stroke();

        // 2. Crisp undulating sunlit wave crest segments (tapered organic whitecaps)
        for (let seg = 0; seg < 2; seg++) {
          const segStart = seg * 0.5 + 0.06;
          const segEnd = seg * 0.5 + 0.42;
          const segSteps = 20;
          const x0 = segStart * w;
          const x1 = segEnd * w;
          const crestGrad = ctx.createLinearGradient(x0, cy, x1, cy);
          crestGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
          crestGrad.addColorStop(0.25, `rgba(220, 252, 255, ${alpha * 0.72})`);
          crestGrad.addColorStop(0.55, `rgba(255, 255, 255, ${alpha * 0.95})`);
          crestGrad.addColorStop(0.82, `rgba(215, 250, 255, ${alpha * 0.6})`);
          crestGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');

          ctx.beginPath();
          for (let i = 0; i <= segSteps; i++) {
            const u = segStart + (i / segSteps) * (segEnd - segStart);
            const x = u * w;
            const y = cy + Math.sin(u * Math.PI * 2 + phase) * amp + Math.sin(u * Math.PI * 4 + phase * 1.7) * (amp * 0.28);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = crestGrad;
          ctx.lineWidth = crestWidth;
          ctx.lineCap = 'round';
          ctx.stroke();

          // Subtle trailing secondary foam ripple right behind the crest
          ctx.beginPath();
          for (let i = 0; i <= segSteps; i++) {
            const u = segStart + 0.04 + (i / segSteps) * (segEnd - segStart - 0.08);
            const x = u * w;
            const y =
              cy +
              14 +
              Math.sin(u * Math.PI * 2 + phase) * (amp * 0.85) +
              Math.sin(u * Math.PI * 4 + phase * 1.7) * (amp * 0.22);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = `rgba(205, 248, 255, ${alpha * 0.34})`;
          ctx.lineWidth = crestWidth * 0.5;
          ctx.stroke();
        }
      }
    };

    // 4 staggered sweeping ocean wave swells across the 512x512 seamless tile
    drawWaveBand(68, 22, 0.3, 34, 7.0, 0.72);
    drawWaveBand(196, 26, 2.1, 38, 7.8, 0.78);
    drawWaveBand(324, 24, 4.0, 36, 7.2, 0.74);
    drawWaveBand(452, 20, 5.4, 32, 6.5, 0.68);
  });

  // 3. Faint Coral Reef Silhouettes (3 variants, 256x256)
  for (let v = 0; v < 3; v++) {
    createCanvasTex(scene, `coral_${v}`, 256, 256, (ctx, w, h) => {
      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.fillStyle =
        v === 0
          ? 'rgba(10, 96, 148, 0.28)'
          : v === 1
            ? 'rgba(18, 114, 156, 0.26)'
            : 'rgba(12, 102, 138, 0.26)';
      ctx.strokeStyle = 'rgba(8, 74, 118, 0.22)';
      ctx.lineWidth = 4;

      if (v === 0) {
        const branches = [
          [-28, 30, -56, -24],
          [-8, 34, -18, -54],
          [12, 34, 24, -46],
          [32, 28, 62, -16],
        ];
        for (const [x0, y0, x1, y1] of branches) {
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.quadraticCurveTo((x0 + x1) * 0.5 - 10, (y0 + y1) * 0.5, x1, y1);
          ctx.lineWidth = 18;
          ctx.lineCap = 'round';
          ctx.strokeStyle = 'rgba(10, 94, 144, 0.24)';
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.ellipse(0, 38, 52, 22, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (v === 1) {
        ctx.beginPath();
        ctx.ellipse(-20, 12, 58, 34, -0.2, 0, Math.PI * 2);
        ctx.ellipse(26, 22, 46, 26, 0.3, 0, Math.PI * 2);
        ctx.fill();
        for (let i = -2; i <= 2; i++) {
          ctx.beginPath();
          ctx.moveTo(i * 18, 22);
          ctx.bezierCurveTo(i * 18 - 16, -12, i * 18 + 18, -32, i * 18 - 6, -68);
          ctx.lineWidth = 10;
          ctx.lineCap = 'round';
          ctx.strokeStyle = 'rgba(12, 110, 132, 0.24)';
          ctx.stroke();
        }
      } else {
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          ctx.beginPath();
          ctx.ellipse(Math.cos(a) * 34, Math.sin(a) * 34, 34, 22, a, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    });
  }

  // 4. Big, Bold White Foamy Water-Wake Ribbon (256x128 POT — rolling foamy wave curls behind sharks)
  createCanvasTex(scene, 'wake_foam', 256, 128, (ctx) => {
    const g = ctx.createLinearGradient(248, 64, 6, 64);
    g.addColorStop(0, 'rgba(255, 255, 255, 0)');
    g.addColorStop(0.12, 'rgba(255, 255, 255, 0.96)');
    g.addColorStop(0.46, 'rgba(225, 252, 255, 0.78)');
    g.addColorStop(0.8, 'rgba(175, 242, 255, 0.34)');
    g.addColorStop(1, 'rgba(160, 236, 255, 0)');
    ctx.fillStyle = g;

    // Upper wide curling frothy wave ribbon
    ctx.beginPath();
    ctx.moveTo(244, 60);
    ctx.bezierCurveTo(186, 16, 102, 4, 10, 24);
    ctx.bezierCurveTo(78, 30, 146, 46, 214, 60);
    ctx.closePath();
    ctx.fill();

    // Lower wide curling frothy wave ribbon
    ctx.beginPath();
    ctx.moveTo(244, 68);
    ctx.bezierCurveTo(186, 112, 102, 124, 10, 104);
    ctx.bezierCurveTo(78, 98, 146, 82, 214, 68);
    ctx.closePath();
    ctx.fill();

    // Center lacy foam surge
    ctx.beginPath();
    ctx.moveTo(238, 64);
    ctx.quadraticCurveTo(152, 48, 48, 64);
    ctx.quadraticCurveTo(152, 80, 238, 64);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.68)';
    ctx.fill();

    // Frothy water spray droplets & bubbles
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    const drops: Array<[number, number, number]> = [
      [194, 22, 5.0],
      [148, 12, 4.2],
      [104, 18, 3.6],
      [62, 32, 3.0],
      [192, 106, 4.8],
      [144, 116, 4.0],
      [96, 108, 3.4],
      [54, 94, 2.8],
      [134, 64, 3.5],
      [88, 52, 2.8],
      [74, 76, 3.0],
    ];
    for (const [dx, dy, dr] of drops) {
      ctx.beginPath();
      ctx.arc(dx, dy, dr, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  // 4b. Radiant Golden Halo Ring for Special Fish (256x256 POT — matches reference Golden Tuna glow)
  createCanvasTex(scene, 'special_golden_aura', 256, 256, (ctx) => {
    ctx.save();
    ctx.translate(128, 128);

    const aura = ctx.createRadialGradient(0, 0, 18, 0, 0, 122);
    aura.addColorStop(0, 'rgba(255, 250, 186, 0.88)');
    aura.addColorStop(0.45, 'rgba(255, 224, 94, 0.45)');
    aura.addColorStop(0.75, 'rgba(255, 206, 64, 0.18)');
    aura.addColorStop(1, 'rgba(255, 190, 0, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, 122, 0, Math.PI * 2);
    ctx.fill();

    // Crisp luminous golden outer ring
    ctx.strokeStyle = 'rgba(255, 248, 185, 0.78)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, 0, 86, 0, Math.PI * 2);
    ctx.stroke();

    // Soft inner specular ring
    ctx.strokeStyle = 'rgba(255, 255, 235, 0.45)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 74, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  });

  // 5. Soft Power-Up Aura Glow (64x64 radial halo used around sharks with active power-ups)
  createCanvasTex(scene, 'powerup_glow', 64, 64, (ctx) => {
    const g = ctx.createRadialGradient(32, 32, 6, 32, 32, 31);
    g.addColorStop(0, 'rgba(255,255,255,0.85)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.45)');
    g.addColorStop(0.75, 'rgba(255,255,255,0.14)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(32, 32, 31, 0, Math.PI * 2);
    ctx.fill();
  });

  // 6. Glowing Red Warning Arrow (128x128 POT) pointing LEFT (angle PI) -> rotate toward arena center
  createCanvasTex(scene, 'warning_arrow', 128, 128, (ctx) => {
    ctx.save();
    ctx.translate(64, 64);

    // Outer red glow
    const glow = ctx.createRadialGradient(0, 0, 12, 0, 0, 58);
    glow.addColorStop(0, 'rgba(255, 82, 82, 0.55)');
    glow.addColorStop(1, 'rgba(255, 50, 60, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 58, 0, Math.PI * 2);
    ctx.fill();

    // Bold arrow pointing RIGHT (+X direction so rotation = angle toward center)
    ctx.beginPath();
    ctx.moveTo(46, 0);
    ctx.lineTo(4, -36);
    ctx.lineTo(4, -15);
    ctx.lineTo(-42, -15);
    ctx.lineTo(-42, 15);
    ctx.lineTo(4, 15);
    ctx.lineTo(4, 36);
    ctx.closePath();

    const ag = ctx.createLinearGradient(-42, 0, 46, 0);
    ag.addColorStop(0, 'rgba(255, 110, 110, 0.72)');
    ag.addColorStop(1, 'rgba(255, 220, 220, 0.96)');
    ctx.fillStyle = ag;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(255, 240, 240, 0.92)';
    ctx.stroke();
    ctx.restore();
  });

  // 7. Golden Stopwatch Badge (128x128 POT) for 30s Special Fish countdown
  createCanvasTex(scene, 'stopwatch_badge', 128, 128, (ctx) => {
    ctx.save();
    ctx.translate(64, 70);

    // Soft golden outer halo
    const halo = ctx.createRadialGradient(0, 0, 20, 0, 0, 56);
    halo.addColorStop(0, 'rgba(255, 232, 102, 0.55)');
    halo.addColorStop(1, 'rgba(255, 180, 0, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, 56, 0, Math.PI * 2);
    ctx.fill();

    // Top crown button & side nub
    ctx.fillStyle = '#ffd026';
    ctx.strokeStyle = '#6e3400';
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    // Top stem
    ctx.fillRect(-7, -50, 14, 12);
    ctx.strokeRect(-7, -50, 14, 12);
    // Top cap
    ctx.beginPath();
    ctx.roundRect(-14, -58, 28, 10, 4);
    ctx.fill();
    ctx.stroke();
    // Side pusher
    ctx.save();
    ctx.rotate(0.72);
    ctx.beginPath();
    ctx.roundRect(-6, -49, 12, 10, 3);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Outer metallic gold ring
    const rg = ctx.createLinearGradient(0, -40, 0, 40);
    rg.addColorStop(0, '#fff7a8');
    rg.addColorStop(0.5, '#ffca28');
    rg.addColorStop(1, '#d47400');
    ctx.beginPath();
    ctx.arc(0, 0, 40, 0, Math.PI * 2);
    ctx.fillStyle = rg;
    ctx.fill();
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = '#5c2a00';
    ctx.stroke();

    // Inner dark translucent dial face
    const fg = ctx.createRadialGradient(0, -8, 4, 0, 0, 31);
    fg.addColorStop(0, '#c48625');
    fg.addColorStop(1, '#7a4508');
    ctx.beginPath();
    ctx.arc(0, 0, 31, 0, Math.PI * 2);
    ctx.fillStyle = fg;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#fff199';
    ctx.stroke();

    ctx.restore();
  });

  // 8. 4-Point Twinkle Sparkle Star (64x64 POT)
  createCanvasTex(scene, 'sparkle_star', 64, 64, (ctx) => {
    ctx.save();
    ctx.translate(32, 32);
    const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 28);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.4, '#fff299');
    g.addColorStop(1, 'rgba(255, 220, 80, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 28, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(0, -26);
    ctx.quadraticCurveTo(4, -4, 26, 0);
    ctx.quadraticCurveTo(4, 4, 0, 26);
    ctx.quadraticCurveTo(-4, 4, -26, 0);
    ctx.quadraticCurveTo(-4, -4, 0, -26);
    ctx.closePath();
    ctx.fillStyle = '#fffef0';
    ctx.fill();
    ctx.restore();
  });

  // 9. Pellet Orb (32x32)
  createCanvasTex(scene, 'loot_pellet', 32, 32, (ctx) => {
    const g = ctx.createRadialGradient(13, 12, 2, 16, 16, 14);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.55, 'rgba(255,255,255,0.9)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(16, 16, 14, 0, Math.PI * 2);
    ctx.fill();
  });

  // 10. Sushi Roll (64x64)
  createCanvasTex(scene, 'loot_sushi', 64, 64, (ctx) => {
    ctx.save();
    ctx.translate(32, 32);
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fillStyle = '#1b472b';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = OUTLINE;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.fillStyle = '#f8fbff';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-2, -1, 7.5, 0, Math.PI * 2);
    ctx.fillStyle = '#ff6b3d';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(6, 4, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = '#6fe33b';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-6, -6, 3, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fill();
    ctx.restore();
  });

  // 11. Starfish (64x64 matching reference coral-orange starfish)
  createCanvasTex(scene, 'loot_starfish', 64, 64, (ctx) => {
    ctx.save();
    ctx.translate(32, 32);
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      const r = i % 2 === 0 ? 24 : 11;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    const g = ctx.createRadialGradient(-4, -4, 3, 0, 0, 24);
    g.addColorStop(0, '#ffa066');
    g.addColorStop(0.6, '#ff6e3a');
    g.addColorStop(1, '#cc3d18');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 3.6;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = OUTLINE;
    ctx.stroke();

    // Little cream dots along arms
    ctx.fillStyle = '#ffe699';
    ctx.beginPath();
    ctx.arc(0, 0, 3.8, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 11, Math.sin(a) * 11, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  });

  // 12. Glossy Iridescent Pearl (64x64 matching reference pearls)
  createCanvasTex(scene, 'loot_pearl', 64, 64, (ctx) => {
    const g = ctx.createRadialGradient(24, 22, 3, 32, 32, 20);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.45, '#fff0fa');
    g.addColorStop(0.8, '#d4c2f0');
    g.addColorStop(1, '#8c7ab8');
    ctx.beginPath();
    ctx.arc(32, 32, 18, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = OUTLINE;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(25, 24, 5.2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.fill();
  });

  // 13. Gold Coin (64x64)
  createCanvasTex(scene, 'loot_coin', 64, 64, (ctx) => {
    const g = ctx.createRadialGradient(24, 22, 3, 32, 32, 22);
    g.addColorStop(0, '#fff7a8');
    g.addColorStop(0.5, '#ffca28');
    g.addColorStop(1, '#d97b00');
    ctx.beginPath();
    ctx.arc(32, 32, 20, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#7a3c00';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(32, 32, 13, 0, Math.PI * 2);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#fff199';
    ctx.stroke();
  });

  // 13b. Sparkling Faceted Gem (64x64) for golden treasure chest burst VFX
  createCanvasTex(scene, 'loot_gem', 64, 64, (ctx) => {
    ctx.save();
    ctx.translate(32, 32);
    const g = ctx.createLinearGradient(-16, -20, 16, 22);
    g.addColorStop(0, '#c2ffff');
    g.addColorStop(0.38, '#38e8ff');
    g.addColorStop(0.78, '#0c98e8');
    g.addColorStop(1, '#1a4eb8');
    ctx.beginPath();
    ctx.moveTo(0, -23);
    ctx.lineTo(18, -8);
    ctx.lineTo(13, 18);
    ctx.lineTo(0, 24);
    ctx.lineTo(-13, 18);
    ctx.lineTo(-18, -8);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 3.8;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = OUTLINE;
    ctx.stroke();

    // Inner bright crystal facet highlight
    ctx.beginPath();
    ctx.moveTo(0, -15);
    ctx.lineTo(9, -6);
    ctx.lineTo(0, 9);
    ctx.lineTo(-9, -6);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.58)';
    ctx.fill();
    ctx.restore();
  });

  // 14. Tropical School Fish (4 vibrant species, 64x64)
  const fishPalettes = [
    { body: '#ff7d30', shade: '#d4490d', stripe: '#fff6e6', fin: '#e85014' }, // Coral Orange
    { body: '#49c6ff', shade: '#197ec4', stripe: '#b8f0ff', fin: '#2095e6' }, // Tropical Blue
    { body: '#ffe03b', shade: '#d99a0b', stripe: '#fff9cc', fin: '#f5b014' }, // Sunny Yellow
    { body: '#ff6699', shade: '#c72c64', stripe: '#ffd6e6', fin: '#e03e78' }, // Reef Pink
  ];
  fishPalettes.forEach((pal, idx) => {
    createCanvasTex(scene, `fish_${idx}`, 64, 64, (ctx) => {
      ctx.save();
      ctx.translate(32, 32);
      // Tail fin
      ctx.beginPath();
      ctx.moveTo(-11, 0);
      ctx.lineTo(-24, -11);
      ctx.lineTo(-20, 0);
      ctx.lineTo(-24, 11);
      ctx.closePath();
      ctx.fillStyle = pal.fin;
      ctx.fill();
      ctx.lineWidth = 2.8;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();

      // Sleek body
      const bg = ctx.createLinearGradient(0, -11, 0, 11);
      bg.addColorStop(0, pal.body);
      bg.addColorStop(1, pal.shade);
      ctx.beginPath();
      ctx.ellipse(2, 0, 17, 10.5, 0, 0, Math.PI * 2);
      ctx.fillStyle = bg;
      ctx.fill();

      // Glossy dorsal highlight
      ctx.beginPath();
      ctx.ellipse(3, -4, 11, 3.2, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fill();

      ctx.lineWidth = 2.8;
      ctx.strokeStyle = OUTLINE;
      ctx.beginPath();
      ctx.ellipse(2, 0, 17, 10.5, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Eye
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(11, -2.5, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = OUTLINE;
      ctx.beginPath();
      ctx.arc(12, -2.5, 1.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  });

  // 15. 30-Second Golden Special Fish (256x256 POT — matches reference Golden King Tuna)
  createCanvasTex(scene, 'special_golden_tuna', 256, 256, (ctx) => {
    ctx.save();
    ctx.translate(128, 128);

    // Radiant golden aura + ring
    const aura = ctx.createRadialGradient(0, 0, 26, 0, 0, 118);
    aura.addColorStop(0, 'rgba(255, 248, 168, 0.85)');
    aura.addColorStop(0.55, 'rgba(255, 212, 64, 0.42)');
    aura.addColorStop(0.78, 'rgba(255, 240, 140, 0.18)');
    aura.addColorStop(1, 'rgba(255, 190, 0, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, 118, 0, Math.PI * 2);
    ctx.fill();

    // Subtle luminous circle halo
    ctx.strokeStyle = 'rgba(255, 248, 180, 0.65)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, 82, 0, Math.PI * 2);
    ctx.stroke();

    // Sharp dorsal & anal fins
    ctx.fillStyle = '#ffb81c';
    ctx.strokeStyle = '#5c2e00';
    ctx.lineWidth = 4.5;
    ctx.lineJoin = 'round';
    // Top dorsal
    ctx.beginPath();
    ctx.moveTo(14, -26);
    ctx.lineTo(-10, -54);
    ctx.lineTo(-22, -24);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Bottom ventral
    ctx.beginPath();
    ctx.moveTo(8, 24);
    ctx.lineTo(-12, 50);
    ctx.lineTo(-24, 22);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Forked crescent golden tail
    ctx.beginPath();
    ctx.moveTo(-44, 0);
    ctx.quadraticCurveTo(-68, -28, -94, -46);
    ctx.quadraticCurveTo(-76, -12, -68, 0);
    ctx.quadraticCurveTo(-76, 12, -94, 46);
    ctx.quadraticCurveTo(-68, 28, -44, 0);
    ctx.closePath();
    const tg = ctx.createLinearGradient(-94, -44, -44, 44);
    tg.addColorStop(0, '#fff494');
    tg.addColorStop(0.5, '#ffbe1a');
    tg.addColorStop(1, '#c96f00');
    ctx.fillStyle = tg;
    ctx.fill();
    ctx.stroke();

    // Sleek metallic gold body
    const bg = ctx.createLinearGradient(0, -38, 0, 38);
    bg.addColorStop(0, '#fff9b3');
    bg.addColorStop(0.32, '#ffd429');
    bg.addColorStop(0.7, '#f29e00');
    bg.addColorStop(1, '#b86200');
    ctx.beginPath();
    ctx.moveTo(86, 0);
    ctx.quadraticCurveTo(54, -42, -8, -32);
    ctx.quadraticCurveTo(-40, -24, -56, -8);
    ctx.lineTo(-56, 8);
    ctx.quadraticCurveTo(-40, 24, -8, 32);
    ctx.quadraticCurveTo(54, 42, 86, 0);
    ctx.closePath();
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.stroke();

    // Glossy metallic specular streak
    ctx.beginPath();
    ctx.ellipse(16, -14, 42, 7.5, -0.08, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 235, 0.72)';
    ctx.fill();

    // Gill line
    ctx.beginPath();
    ctx.arc(38, 0, 16, Math.PI * 0.68, Math.PI * 1.32);
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#7a3e00';
    ctx.stroke();

    // Bright eye
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(54, -8, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#5c2e00';
    ctx.stroke();
    ctx.fillStyle = '#1b1408';
    ctx.beginPath();
    ctx.arc(56.5, -8, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(58, -10, 2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  });

  createCanvasTex(scene, 'special_rainbow_swordfish', 256, 256, (ctx) => {
    ctx.save();
    ctx.translate(128, 128);
    const aura = ctx.createRadialGradient(0, 0, 22, 0, 0, 115);
    aura.addColorStop(0, 'rgba(255, 140, 245, 0.72)');
    aura.addColorStop(1, 'rgba(80, 220, 255, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, 115, 0, Math.PI * 2);
    ctx.fill();

    // Sword bill
    ctx.beginPath();
    ctx.moveTo(46, -6);
    ctx.lineTo(114, 0);
    ctx.lineTo(46, 6);
    ctx.closePath();
    ctx.fillStyle = '#fff5b8';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = OUTLINE;
    ctx.stroke();

    // Tail
    ctx.beginPath();
    ctx.moveTo(-44, 0);
    ctx.lineTo(-90, -40);
    ctx.lineTo(-70, 0);
    ctx.lineTo(-90, 40);
    ctx.closePath();
    ctx.fillStyle = '#ff4dc4';
    ctx.fill();
    ctx.stroke();

    // Rainbow body
    const g = ctx.createLinearGradient(-46, -26, 52, 26);
    g.addColorStop(0, '#ff4d6d');
    g.addColorStop(0.33, '#ffd93d');
    g.addColorStop(0.66, '#3bf095');
    g.addColorStop(1, '#36c9ff');
    ctx.beginPath();
    ctx.ellipse(2, 0, 56, 26, 0, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 4.5;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(30, -7, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = OUTLINE;
    ctx.beginPath();
    ctx.arc(32, -7, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  createCanvasTex(scene, 'special_electric_manta', 256, 256, (ctx) => {
    ctx.save();
    ctx.translate(128, 128);
    const aura = ctx.createRadialGradient(0, 0, 22, 0, 0, 115);
    aura.addColorStop(0, 'rgba(60, 245, 255, 0.72)');
    aura.addColorStop(1, 'rgba(0, 110, 255, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, 115, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(-28, 0);
    ctx.lineTo(-102, 0);
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#66f7ff';
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(60, 0);
    ctx.quadraticCurveTo(8, -86, -26, -76);
    ctx.quadraticCurveTo(-14, -22, -42, 0);
    ctx.quadraticCurveTo(-14, 22, -26, 76);
    ctx.quadraticCurveTo(8, 86, 60, 0);
    ctx.closePath();
    const g = ctx.createLinearGradient(-36, -70, 56, 70);
    g.addColorStop(0, '#5ef8ff');
    g.addColorStop(0.5, '#1995ff');
    g.addColorStop(1, '#5ef8ff');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = OUTLINE;
    ctx.stroke();

    ctx.fillStyle = '#fff999';
    ctx.beginPath();
    ctx.arc(26, -20, 6.5, 0, Math.PI * 2);
    ctx.arc(26, 20, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  // 16. 5 Glowing Collectible Battlefield Power-Up Orbs (96x96)
  const drawOrbBase = (ctx: CanvasRenderingContext2D, glowColor: string, innerTop: string, innerBot: string, rim: string) => {
    const aura = ctx.createRadialGradient(48, 48, 12, 48, 48, 46);
    aura.addColorStop(0, glowColor);
    aura.addColorStop(0.65, glowColor.replace('0.9)', '0.28)'));
    aura.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(48, 48, 46, 0, Math.PI * 2);
    ctx.fill();

    const sphere = ctx.createLinearGradient(48, 18, 48, 78);
    sphere.addColorStop(0, innerTop);
    sphere.addColorStop(1, innerBot);
    ctx.fillStyle = sphere;
    ctx.beginPath();
    ctx.arc(48, 48, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = rim;
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,255,255,0.48)';
    ctx.beginPath();
    ctx.ellipse(40, 32, 11, 6, -0.45, 0, Math.PI * 2);
    ctx.fill();
  };

  createCanvasTex(scene, 'pu_turbo', 96, 96, (ctx) => {
    drawOrbBase(ctx, 'rgba(255, 224, 54, 0.9)', '#fff48f', '#f59c00', '#fffbd4');
    ctx.beginPath();
    ctx.moveTo(52, 27);
    ctx.lineTo(35, 50);
    ctx.lineTo(47, 50);
    ctx.lineTo(43, 69);
    ctx.lineTo(61, 45);
    ctx.lineTo(49, 45);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#783b00';
    ctx.lineJoin = 'round';
    ctx.stroke();
  });

  createCanvasTex(scene, 'pu_magnet', 96, 96, (ctx) => {
    drawOrbBase(ctx, 'rgba(56, 178, 255, 0.9)', '#78dfff', '#1462cc', '#d4f6ff');
    ctx.save();
    ctx.translate(48, 48);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    for (let arm = 0; arm < 3; arm++) {
      const a0 = (arm * Math.PI * 2) / 3;
      ctx.beginPath();
      for (let s = 0; s <= 12; s++) {
        const t = s / 12;
        const r = 4 + t * 17;
        const a = a0 + t * 2.5;
        if (s === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.stroke();
    }
    ctx.restore();
  });

  createCanvasTex(scene, 'pu_shield', 96, 96, (ctx) => {
    drawOrbBase(ctx, 'rgba(66, 242, 255, 0.9)', '#a8fbff', '#12a6c4', '#e8ffff');
    ctx.beginPath();
    ctx.moveTo(48, 29);
    ctx.lineTo(64, 36);
    ctx.lineTo(62, 52);
    ctx.quadraticCurveTo(59, 63, 48, 69);
    ctx.quadraticCurveTo(37, 63, 34, 52);
    ctx.lineTo(32, 36);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#095270';
    ctx.lineJoin = 'round';
    ctx.stroke();
  });

  createCanvasTex(scene, 'pu_gold_rush', 96, 96, (ctx) => {
    drawOrbBase(ctx, 'rgba(255, 206, 48, 0.9)', '#ffe97a', '#d97b00', '#fff7c4');
    ctx.save();
    ctx.translate(48, 48);
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      const r = i % 2 === 0 ? 19 : 9;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fillStyle = '#fff9d1';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#783b00';
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  });

  createCanvasTex(scene, 'pu_giant', 96, 96, (ctx) => {
    drawOrbBase(ctx, 'rgba(255, 72, 72, 0.9)', '#ff857a', '#c4161e', '#ffd4d4');
    ctx.beginPath();
    ctx.moveTo(48, 28);
    ctx.lineTo(63, 45);
    ctx.lineTo(54, 45);
    ctx.lineTo(54, 66);
    ctx.lineTo(42, 66);
    ctx.lineTo(42, 45);
    ctx.lineTo(33, 45);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#6b0c12';
    ctx.lineJoin = 'round';
    ctx.stroke();
  });

  // 17. Golden Crown (64x64 matching reference #1 crown)
  createCanvasTex(scene, 'crown', 64, 64, (ctx) => {
    ctx.save();
    ctx.translate(32, 34);
    ctx.beginPath();
    ctx.moveTo(-21, 13);
    ctx.lineTo(-25, -12);
    ctx.lineTo(-10, -1);
    ctx.lineTo(0, -19);
    ctx.lineTo(10, -1);
    ctx.lineTo(25, -12);
    ctx.lineTo(21, 13);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, -19, 0, 14);
    g.addColorStop(0, '#fff9a6');
    g.addColorStop(0.52, '#ffd026');
    g.addColorStop(1, '#d97b00');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = OUTLINE;
    ctx.stroke();

    // Little gold pearl tips
    ctx.fillStyle = '#fff5a3';
    for (const [tx, ty] of [
      [-25, -12],
      [0, -19],
      [25, -12],
    ]) {
      ctx.beginPath();
      ctx.arc(tx, ty, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Ruby diamond gem
    ctx.beginPath();
    ctx.moveTo(0, -5);
    ctx.lineTo(5, 2);
    ctx.lineTo(0, 9);
    ctx.lineTo(-5, 2);
    ctx.closePath();
    ctx.fillStyle = '#ff364a';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  });

  // 17b. Fallback Silver (#2) & Bronze (#3) Crowns (64x64)
  const rankCrownSpecs: Array<{
    key: string;
    top: string;
    mid: string;
    bot: string;
    pearl: string;
    gem: string;
  }> = [
    { key: 'crown_silver', top: '#ffffff', mid: '#c8d9e8', bot: '#6e849c', pearl: '#eef7ff', gem: '#38c8ff' },
    { key: 'crown_bronze', top: '#ffd1a6', mid: '#d9823b', bot: '#7d3c12', pearl: '#ffe1c2', gem: '#ff8a3d' },
  ];
  for (const rc of rankCrownSpecs) {
    createCanvasTex(scene, rc.key, 64, 64, (ctx) => {
      ctx.save();
      ctx.translate(32, 34);
      ctx.beginPath();
      ctx.moveTo(-21, 13);
      ctx.lineTo(-25, -12);
      ctx.lineTo(-10, -1);
      ctx.lineTo(0, -19);
      ctx.lineTo(10, -1);
      ctx.lineTo(25, -12);
      ctx.lineTo(21, 13);
      ctx.closePath();
      const g = ctx.createLinearGradient(0, -19, 0, 14);
      g.addColorStop(0, rc.top);
      g.addColorStop(0.52, rc.mid);
      g.addColorStop(1, rc.bot);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();

      ctx.fillStyle = rc.pearl;
      for (const [tx, ty] of [
        [-25, -12],
        [0, -19],
        [25, -12],
      ]) {
        ctx.beginPath();
        ctx.arc(tx, ty, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.moveTo(0, -5);
      ctx.lineTo(5, 2);
      ctx.lineTo(0, 9);
      ctx.lineTo(-5, 2);
      ctx.closePath();
      ctx.fillStyle = rc.gem;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    });
  }

  // 18. Big Foamy White Splash Wave Ring (256x256 POT)
  createCanvasTex(scene, 'splash_ring', 256, 256, (ctx) => {
    ctx.save();
    ctx.translate(128, 128);

    // Outer turquoise-cyan wave swell halo
    ctx.strokeStyle = 'rgba(130, 240, 255, 0.55)';
    ctx.lineWidth = 24;
    ctx.beginPath();
    ctx.arc(0, 0, 92, 0, Math.PI * 2);
    ctx.stroke();

    // Bold bright white foam crest ring
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(0, 0, 92, 0, Math.PI * 2);
    ctx.stroke();

    // Inner secondary wave ripple
    ctx.strokeStyle = 'rgba(195, 250, 255, 0.78)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(0, 0, 64, 0, Math.PI * 2);
    ctx.stroke();

    // Radiating foamy splash droplets around the ring
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.15;
      const dist = 104 + (i % 3) * 6;
      const r = 4.5 + (i % 2) * 2.5;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * dist, Math.sin(a) * dist, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  });

  // 19. Comic Burst Star (128x128)
  createCanvasTex(scene, 'burst_star', 128, 128, (ctx) => {
    ctx.save();
    ctx.translate(64, 64);
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      const r = i % 2 === 0 ? 58 : 26;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    const g = ctx.createRadialGradient(0, 0, 8, 0, 0, 58);
    g.addColorStop(0, '#fffce0');
    g.addColorStop(0.5, '#ffbb29');
    g.addColorStop(1, '#ff521b');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();
  });

  // 20. Bubble (32x32)
  createCanvasTex(scene, 'bubble', 32, 32, (ctx) => {
    ctx.beginPath();
    ctx.arc(16, 16, 12, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(200, 248, 255, 0.36)';
    ctx.fill();
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(12, 12, 3.6, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.fill();
  });

  // 21. Small Water Storm / Whirlpool Outer Vortex (256x256 POT)
  createCanvasTex(scene, 'water_storm', 256, 256, (ctx) => {
    ctx.save();
    ctx.translate(128, 128);

    // Deep swirling ocean vortex depression
    const bg = ctx.createRadialGradient(0, 0, 12, 0, 0, 122);
    bg.addColorStop(0, 'rgba(4, 34, 68, 0.86)');
    bg.addColorStop(0.35, 'rgba(8, 72, 128, 0.72)');
    bg.addColorStop(0.68, 'rgba(26, 154, 212, 0.42)');
    bg.addColorStop(0.88, 'rgba(130, 236, 255, 0.24)');
    bg.addColorStop(1, 'rgba(160, 246, 255, 0)');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(0, 0, 122, 0, Math.PI * 2);
    ctx.fill();

    // 5 curving frothy white-cyan spiral arms
    for (let arm = 0; arm < 5; arm++) {
      const baseA = (arm / 5) * Math.PI * 2;
      ctx.beginPath();
      for (let step = 0; step <= 26; step++) {
        const t = step / 26;
        const r = 18 + t * 96;
        const a = baseA + t * 2.55;
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r;
        if (step === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = arm % 2 === 0 ? 'rgba(225, 252, 255, 0.86)' : 'rgba(128, 232, 255, 0.72)';
      ctx.lineWidth = arm % 2 === 0 ? 7.5 : 5.5;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    // Outer dashed foam turbulence ring
    ctx.strokeStyle = 'rgba(235, 254, 255, 0.58)';
    ctx.lineWidth = 4;
    ctx.setLineDash([22, 16]);
    ctx.beginPath();
    ctx.arc(0, 0, 108, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.restore();
  });

  // 22. Water Storm Inner Funnel Core (128x128 POT — counter-rotates for dynamic swirl)
  createCanvasTex(scene, 'water_storm_core', 128, 128, (ctx) => {
    ctx.save();
    ctx.translate(64, 64);

    const cg = ctx.createRadialGradient(0, 0, 4, 0, 0, 56);
    cg.addColorStop(0, 'rgba(2, 20, 44, 0.92)');
    cg.addColorStop(0.55, 'rgba(18, 124, 186, 0.45)');
    cg.addColorStop(1, 'rgba(140, 240, 255, 0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(0, 0, 56, 0, Math.PI * 2);
    ctx.fill();

    // Inner bright foam swirls
    for (let arm = 0; arm < 3; arm++) {
      const baseA = (arm / 3) * Math.PI * 2;
      ctx.beginPath();
      for (let step = 0; step <= 18; step++) {
        const t = step / 18;
        const r = 8 + t * 44;
        const a = baseA + t * 2.4;
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r;
        if (step === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
      ctx.lineWidth = 4.5;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
    ctx.restore();
  });

  // 23. Big, Dramatic Foamy V-Shaped Wake Trail (512x256 POT — big curling waves behind moving & boosting sharks)
  createCanvasTex(scene, 'wake_v_trail', 512, 256, (ctx) => {
    const outerGrad = ctx.createLinearGradient(492, 128, 12, 128);
    outerGrad.addColorStop(0, 'rgba(180, 248, 255, 0.72)');
    outerGrad.addColorStop(0.35, 'rgba(145, 238, 255, 0.45)');
    outerGrad.addColorStop(0.75, 'rgba(120, 228, 255, 0.16)');
    outerGrad.addColorStop(1, 'rgba(120, 228, 255, 0)');

    const grad = ctx.createLinearGradient(496, 128, 12, 128);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
    grad.addColorStop(0.35, 'rgba(232, 253, 255, 0.78)');
    grad.addColorStop(0.74, 'rgba(175, 244, 255, 0.34)');
    grad.addColorStop(1, 'rgba(150, 234, 255, 0)');

    ctx.lineCap = 'round';

    // Wide turquoise-white outer swell shoulders
    ctx.strokeStyle = outerGrad;
    ctx.lineWidth = 34;
    ctx.beginPath();
    ctx.moveTo(484, 114);
    ctx.quadraticCurveTo(290, 56, 22, 18);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(484, 142);
    ctx.quadraticCurveTo(290, 200, 22, 238);
    ctx.stroke();

    // Thick sunlit white foam Kelvin V-arms
    ctx.strokeStyle = grad;
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.moveTo(488, 116);
    ctx.quadraticCurveTo(292, 60, 24, 22);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(488, 140);
    ctx.quadraticCurveTo(292, 196, 24, 234);
    ctx.stroke();

    // Secondary rolling inner wave chevrons
    ctx.lineWidth = 9.5;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.beginPath();
    ctx.moveTo(448, 120);
    ctx.quadraticCurveTo(286, 84, 96, 54);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(448, 136);
    ctx.quadraticCurveTo(286, 172, 96, 202);
    ctx.stroke();

    // Third delicate lacy wake chevron near center
    ctx.lineWidth = 5.5;
    ctx.strokeStyle = 'rgba(225, 252, 255, 0.56)';
    ctx.beginPath();
    ctx.moveTo(395, 124);
    ctx.quadraticCurveTo(260, 108, 138, 92);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(395, 132);
    ctx.quadraticCurveTo(260, 148, 138, 164);
    ctx.stroke();

    // Bold foamy water spray droplets along the V-arms
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    const foamDots: Array<[number, number, number]> = [
      [414, 92, 6.8],
      [338, 66, 6.0],
      [252, 46, 5.2],
      [164, 32, 4.4],
      [96, 24, 3.8],
      [414, 164, 6.8],
      [338, 190, 6.0],
      [252, 210, 5.2],
      [164, 224, 4.4],
      [96, 232, 3.8],
      [372, 128, 5.4],
      [284, 128, 4.5],
      [196, 128, 3.6],
    ];
    for (const [fx, fy, fr] of foamDots) {
      ctx.beginPath();
      ctx.arc(fx, fy, fr, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  // 24. Big Animated Ocean Water Ripple Wave Ring (256x256 POT — expands boldly behind swimming sharks)
  createCanvasTex(scene, 'water_ripple', 256, 256, (ctx) => {
    ctx.save();
    ctx.translate(128, 128);

    // Soft outer turquoise-cyan wave swell band
    ctx.strokeStyle = 'rgba(135, 242, 255, 0.42)';
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.arc(0, 0, 100, 0, Math.PI * 2);
    ctx.stroke();

    // Bold translucent water wave crest ring
    ctx.strokeStyle = 'rgba(225, 253, 255, 0.84)';
    ctx.lineWidth = 9.5;
    ctx.beginPath();
    ctx.arc(0, 0, 100, 0, Math.PI * 2);
    ctx.stroke();

    // Bright sunlit white foam highlight arcs
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
    ctx.lineWidth = 6.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, 100, -Math.PI * 0.82, -Math.PI * 0.2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 100, Math.PI * 0.18, Math.PI * 0.68);
    ctx.stroke();

    // Inner secondary wave crest ring
    ctx.strokeStyle = 'rgba(185, 248, 255, 0.58)';
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.arc(0, 0, 68, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  });

  // 25. 7 Funny Cartoon Shark Emote Speech Bubbles (256x128 POT each)
  const emoteSpecs: Array<{
    id: string;
    label: string;
    bgTop: string;
    bgBottom: string;
    border: string;
  }> = [
    { id: 'chomp', label: 'Chomp!', bgTop: '#ff6e6e', bgBottom: '#cc2233', border: '#ffd6d6' },
    { id: 'oops', label: 'Oops!', bgTop: '#56c4ff', bgBottom: '#1a75cc', border: '#d6f4ff' },
    { id: 'gg', label: 'GG!', bgTop: '#5ee85e', bgBottom: '#1c9e34', border: '#dbffdb' },
    { id: 'run', label: 'Run!', bgTop: '#ffa43d', bgBottom: '#d95308', border: '#ffe8c2' },
    { id: 'yum', label: 'Yum!', bgTop: '#ffd94a', bgBottom: '#d98400', border: '#fff7c4' },
    { id: 'hehe', label: 'Hehe!', bgTop: '#c475ff', bgBottom: '#7324cf', border: '#eed9ff' },
    { id: 'king', label: 'King!', bgTop: '#ffe45e', bgBottom: '#c77600', border: '#fff9cc' },
  ];

  for (const em of emoteSpecs) {
    createCanvasTex(scene, `emote_${em.id}`, 256, 128, (ctx) => {
      ctx.save();

      // Drop shadow
      ctx.fillStyle = 'rgba(4, 24, 48, 0.34)';
      ctx.beginPath();
      ctx.roundRect(14, 16, 228, 86, 38);
      ctx.fill();

      // Speech bubble pointer tail (bottom-center)
      ctx.beginPath();
      ctx.moveTo(114, 94);
      ctx.lineTo(128, 120);
      ctx.lineTo(146, 94);
      ctx.closePath();
      ctx.fillStyle = em.bgBottom;
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();

      // Main glossy rounded pill bubble
      const bg = ctx.createLinearGradient(0, 12, 0, 98);
      bg.addColorStop(0, em.bgTop);
      bg.addColorStop(1, em.bgBottom);
      ctx.beginPath();
      ctx.roundRect(12, 12, 232, 86, 40);
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.lineWidth = 6;
      ctx.strokeStyle = OUTLINE;
      ctx.stroke();

      // Inner bright rim
      ctx.beginPath();
      ctx.roundRect(17, 17, 222, 76, 35);
      ctx.lineWidth = 3;
      ctx.strokeStyle = em.border;
      ctx.stroke();

      // Glossy top specular sheen
      ctx.beginPath();
      ctx.roundRect(28, 20, 200, 20, 10);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.fill();

      // Expressive mini cartoon shark face icon on the left (center at 58, 55)
      drawMiniSharkEmoteFace(ctx, em.id, 58, 55);

      // Bold outlined Lilita One caption on the right
      ctx.font = 'bold 34px "Lilita One", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 7;
      ctx.strokeStyle = OUTLINE;
      ctx.strokeText(em.label, 162, 57);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(em.label, 162, 57);

      ctx.restore();
    });
  }
}

function drawMiniSharkEmoteFace(ctx: CanvasRenderingContext2D, id: string, cx: number, cy: number): void {
  ctx.save();
  ctx.translate(cx, cy);

  // Cute round shark head medallion
  const headGrad = ctx.createLinearGradient(0, -24, 0, 24);
  if (id === 'chomp') {
    headGrad.addColorStop(0, '#ff8f8f');
    headGrad.addColorStop(1, '#d93848');
  } else if (id === 'king') {
    headGrad.addColorStop(0, '#72c8ff');
    headGrad.addColorStop(1, '#2678c4');
  } else if (id === 'hehe') {
    headGrad.addColorStop(0, '#a88cff');
    headGrad.addColorStop(1, '#5838b8');
  } else {
    headGrad.addColorStop(0, '#6ec6ff');
    headGrad.addColorStop(1, '#2472b8');
  }

  // Little dorsal fin on top
  ctx.beginPath();
  ctx.moveTo(-6, -21);
  ctx.quadraticCurveTo(2, -34, 12, -22);
  ctx.closePath();
  ctx.fillStyle = id === 'chomp' ? '#e04252' : '#358cd6';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();

  // Head circle
  ctx.beginPath();
  ctx.arc(0, 0, 24, 0, Math.PI * 2);
  ctx.fillStyle = headGrad;
  ctx.fill();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = OUTLINE;
  ctx.stroke();

  // White shark jaw/chin belly
  ctx.beginPath();
  ctx.arc(0, 4, 19, 0.12 * Math.PI, 0.88 * Math.PI);
  ctx.fillStyle = '#f5fbff';
  ctx.fill();

  if (id === 'chomp') {
    // Fierce angry brows + wide toothy jaws
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-9, -6, 5.5, 0, Math.PI * 2);
    ctx.arc(9, -6, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = OUTLINE;
    ctx.beginPath();
    ctx.arc(-8, -5, 2.6, 0, Math.PI * 2);
    ctx.arc(8, -5, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-15, -13);
    ctx.lineTo(-4, -9);
    ctx.moveTo(15, -13);
    ctx.lineTo(4, -9);
    ctx.stroke();
    // Open red mouth with zigzag teeth
    ctx.fillStyle = '#8a1122';
    ctx.beginPath();
    ctx.arc(0, 6, 13, 0, Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    for (let t = -9; t <= 9; t += 6) {
      ctx.beginPath();
      ctx.moveTo(t - 2.5, 6);
      ctx.lineTo(t, 12);
      ctx.lineTo(t + 2.5, 6);
      ctx.closePath();
      ctx.fill();
    }
  } else if (id === 'oops') {
    // Wide shocked eyes + tiny O mouth + sweat drop
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-9, -4, 6.8, 0, Math.PI * 2);
    ctx.arc(9, -4, 6.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.fillStyle = OUTLINE;
    ctx.beginPath();
    ctx.arc(-9, -4, 2.4, 0, Math.PI * 2);
    ctx.arc(9, -4, 2.4, 0, Math.PI * 2);
    ctx.fill();
    // Little O mouth
    ctx.fillStyle = '#9e2638';
    ctx.beginPath();
    ctx.ellipse(0, 10, 5.5, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Sweat drop
    ctx.fillStyle = '#8ef4ff';
    ctx.beginPath();
    ctx.moveTo(19, -18);
    ctx.quadraticCurveTo(25, -8, 19, -5);
    ctx.quadraticCurveTo(13, -8, 19, -18);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.stroke();
  } else if (id === 'gg') {
    // Cool dark sunglasses + confident toothy grin
    ctx.fillStyle = '#121b2b';
    ctx.strokeStyle = '#ffe866';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(-18, -11, 16, 10, 3);
    ctx.roundRect(2, -11, 16, 10, 3);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-2, -7);
    ctx.lineTo(2, -7);
    ctx.stroke();
    // Lens shine
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-14, -9);
    ctx.lineTo(-10, -4);
    ctx.moveTo(6, -9);
    ctx.lineTo(10, -4);
    ctx.stroke();
    // Big grin
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.8;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 5, 11, 0.08 * Math.PI, 0.92 * Math.PI);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (id === 'run') {
    // Panicked spiral/wide eyes + wavy scream mouth + motion sweat
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-9, -5, 6.5, 0, Math.PI * 2);
    ctx.arc(9, -5, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.fillStyle = OUTLINE;
    ctx.beginPath();
    ctx.arc(-11, -5, 2.2, 0, Math.PI * 2);
    ctx.arc(7, -5, 2.2, 0, Math.PI * 2);
    ctx.fill();
    // Screaming open mouth
    ctx.fillStyle = '#a81c2e';
    ctx.beginPath();
    ctx.ellipse(0, 10, 9, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Two panic sweat drops
    ctx.fillStyle = '#8ef4ff';
    ctx.beginPath();
    ctx.arc(-20, -14, 3.8, 0, Math.PI * 2);
    ctx.arc(20, -12, 3.4, 0, Math.PI * 2);
    ctx.fill();
  } else if (id === 'yum') {
    // Happy curved eyes + tongue sticking out!
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(-9, -4, 5.5, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(9, -4, 5.5, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
    // Smile + cheeky pink tongue
    ctx.beginPath();
    ctx.arc(0, 4, 11, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.stroke();
    ctx.fillStyle = '#ff5e8a';
    ctx.beginPath();
    ctx.ellipse(6, 13, 5.5, 6.5, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2.4;
    ctx.stroke();
  } else if (id === 'hehe') {
    // Mischievous squinting half-lidded eyes + cheeky smirk
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-9, -3, 5.8, 0, Math.PI);
    ctx.arc(9, -3, 5.8, 0, Math.PI);
    ctx.fill();
    ctx.fillStyle = OUTLINE;
    ctx.beginPath();
    ctx.arc(-8, -1, 2.4, 0, Math.PI * 2);
    ctx.arc(10, -1, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-15, -4);
    ctx.lineTo(-3, -4);
    ctx.moveTo(3, -4);
    ctx.lineTo(15, -4);
    ctx.stroke();
    // Sideways smirk with one fang
    ctx.beginPath();
    ctx.moveTo(-10, 9);
    ctx.quadraticCurveTo(2, 14, 13, 5);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(4, 10);
    ctx.lineTo(7, 15);
    ctx.lineTo(10, 8);
    ctx.closePath();
    ctx.fill();
  } else if (id === 'king') {
    // Golden crown perched on head + smug eyes
    ctx.fillStyle = '#ffd22e';
    ctx.strokeStyle = '#5c2800';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-13, -18);
    ctx.lineTo(-15, -31);
    ctx.lineTo(-5, -24);
    ctx.lineTo(0, -34);
    ctx.lineTo(5, -24);
    ctx.lineTo(15, -31);
    ctx.lineTo(13, -18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Confident eyes + grin
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-8, -4, 5.2, 0, Math.PI * 2);
    ctx.arc(8, -4, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = OUTLINE;
    ctx.beginPath();
    ctx.arc(-7, -4, 2.5, 0, Math.PI * 2);
    ctx.arc(9, -4, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(0, 5, 10, 0.1 * Math.PI, 0.9 * Math.PI);
    ctx.stroke();
  }

  ctx.restore();
}


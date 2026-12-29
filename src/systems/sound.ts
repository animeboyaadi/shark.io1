import { createAudio, type AudioManager } from '@pillowfort/web-kit/audio';

const AUDIO_TRACKS: Record<string, string> = {
  bgm: 'assets/audio/bgm_tropical.mp3',
  chomp: 'assets/audio/sfx_chomp.wav',
  eat: 'assets/audio/sfx_eat.wav',
  coin: 'assets/audio/sfx_coin.wav',
  busted: 'assets/audio/sfx_busted.wav',
  boost: 'assets/audio/sfx_boost.wav',
  powerup: 'assets/audio/sfx_powerup.wav',
  alert: 'assets/audio/sfx_alert.wav',
  clash: 'assets/audio/sfx_clash.wav',
  click: 'assets/audio/sfx_click.wav',
  gameover: 'assets/audio/sfx_gameover.wav',
};

export class SoundSystem {
  private audio: AudioManager;
  private loaded = false;
  private bgmStarted = false;
  private ambienceStarted = false;
  private ambienceNodes: AudioNode[] = [];
  private ambienceBubbleTimer: number | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private masterVolume = 0.85;
  private lastSplashAt = 0;
  private lastSwooshAt = 0;
  private lastCrunchAt = 0;
  private lastHeavyCrunchAt = 0;

  constructor() {
    this.audio = createAudio({
      bgmVolume: 0.36,
      sfxVolume: 0.7,
      muteStorageKey: 'shark_io_muted',
      defaultSfxMinGapMs: 50,
    });
  }

  async preload(): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;
    await this.audio.load(AUDIO_TRACKS);
  }

  unlockAndStartBgm(): void {
    this.audio.unlock();
    if (!this.bgmStarted) {
      this.bgmStarted = true;
      this.audio.playBgm('bgm', { loop: true, volume: 0.34 * this.masterVolume, fadeMs: 600 });
    }
    this.startUnderwaterAmbience();
  }

  /** Continuous immersive underwater ambient soundscape (deep-water hum + ocean swell + soft bubbles) */
  private startUnderwaterAmbience(): void {
    if (this.ambienceStarted) return;
    const ctx = this.audio.context;
    const dest = this.audio.bgmGain;
    if (!ctx || !dest) return;
    this.ambienceStarted = true;

    try {
      // 1. Looping warm low-pass filtered ocean current bed with gentle swell LFO
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = this.getNoiseBuffer(ctx);
      noiseSrc.loop = true;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(240, ctx.currentTime);
      lp.Q.setValueAtTime(1.1, ctx.currentTime);

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(0.14, ctx.currentTime);
      const lfoGain = ctx.createGain();
      lfoGain.gain.setValueAtTime(95, ctx.currentTime);
      lfo.connect(lfoGain);
      lfoGain.connect(lp.frequency);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.24, ctx.currentTime);

      noiseSrc.connect(lp);
      lp.connect(noiseGain);
      noiseGain.connect(dest);

      noiseSrc.start();
      lfo.start();
      this.ambienceNodes.push(noiseSrc, lp, lfo, lfoGain, noiseGain);

      // 2. Subtle deep-ocean harmonic hum (58Hz + 87Hz)
      const hum1 = ctx.createOscillator();
      hum1.type = 'sine';
      hum1.frequency.setValueAtTime(58, ctx.currentTime);
      const hum2 = ctx.createOscillator();
      hum2.type = 'sine';
      hum2.frequency.setValueAtTime(87, ctx.currentTime);
      const humGain = ctx.createGain();
      humGain.gain.setValueAtTime(0.055, ctx.currentTime);
      hum1.connect(humGain);
      hum2.connect(humGain);
      humGain.connect(dest);
      hum1.start();
      hum2.start();
      this.ambienceNodes.push(hum1, hum2, humGain);

      // 3. Occasional distant underwater bubble pops
      const scheduleBubble = () => {
        this.ambienceBubbleTimer = window.setTimeout(() => {
          this.playAmbientBubblePop();
          scheduleBubble();
        }, 1400 + Math.random() * 2100);
      };
      scheduleBubble();
    } catch {
      this.ambienceStarted = false;
    }
  }

  private playAmbientBubblePop(): void {
    if (this.audio.isMuted()) return;
    const ctx = this.audio.context;
    const dest = this.audio.bgmGain;
    if (!ctx || !dest || ctx.state !== 'running') return;

    const t = ctx.currentTime;
    const count = Math.random() < 0.45 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const bt = t + i * (0.08 + Math.random() * 0.08);
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      const baseF = 290 + Math.random() * 340;
      osc.frequency.setValueAtTime(baseF, bt);
      osc.frequency.exponentialRampToValueAtTime(baseF * 2.15, bt + 0.085);
      g.gain.setValueAtTime(0.0005, bt);
      g.gain.linearRampToValueAtTime(0.048, bt + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0005, bt + 0.095);
      osc.connect(g);
      g.connect(dest);
      osc.start(bt);
      osc.stop(bt + 0.1);
    }
  }

  play(
    key: keyof typeof AUDIO_TRACKS,
    opts?: { volume?: number; rate?: number; jitter?: number; minGapMs?: number },
  ): void {
    if (key === 'bgm') return;
    this.audio.playSfx(key, opts);
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 2.4);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    // Pink-ish water noise (warmer & more realistic than harsh white noise)
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.18) * 1.6));
    }
    this.noiseBuffer = buf;
    return buf;
  }

  /** Realistic water splash + rising bubble pops via Web Audio API */
  playWaterSplash(intensity = 0.7): void {
    if (this.audio.isMuted()) return;
    const ctx = this.audio.context;
    const dest = this.audio.sfxGain;
    if (!ctx || !dest || ctx.state !== 'running') return;

    const nowMs = performance.now();
    if (nowMs - this.lastSplashAt < 70) return;
    this.lastSplashAt = nowMs;

    const t = ctx.currentTime;
    const amp = Math.min(1, Math.max(0.15, intensity)) * 0.42;

    // 1. Surface spray noise burst (swept bandpass filter)
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(1.4, t);
    filter.frequency.setValueAtTime(1500 + intensity * 900, t);
    filter.frequency.exponentialRampToValueAtTime(340, t + 0.24 + intensity * 0.14);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(amp, t + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28 + intensity * 0.16);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(t, Math.random() * 0.4, 0.48);

    // 2. Crisp rising bubble pops (2-4 droplets)
    const bubbles = intensity > 0.65 ? 4 : 2;
    for (let i = 0; i < bubbles; i++) {
      const bt = t + 0.02 + i * 0.038 + Math.random() * 0.025;
      const osc = ctx.createOscillator();
      const bGain = ctx.createGain();
      osc.type = 'sine';
      const baseF = 340 + Math.random() * 420;
      osc.frequency.setValueAtTime(baseF, bt);
      osc.frequency.exponentialRampToValueAtTime(baseF * 2.3, bt + 0.065);
      bGain.gain.setValueAtTime(0.001, bt);
      bGain.gain.linearRampToValueAtTime(amp * 0.34, bt + 0.01);
      bGain.gain.exponentialRampToValueAtTime(0.001, bt + 0.075);
      osc.connect(bGain);
      bGain.connect(dest);
      osc.start(bt);
      osc.stop(bt + 0.08);
    }
  }

  /** Electric sting zap when touching a jellyfish hazard */
  playJellyZap(): void {
    if (this.audio.isMuted()) return;
    const ctx = this.audio.context;
    const dest = this.audio.sfxGain;
    if (!ctx || !dest || ctx.state !== 'running') return;

    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(420, t);
    osc.frequency.exponentialRampToValueAtTime(135, t + 0.18);
    osc.frequency.exponentialRampToValueAtTime(320, t + 0.24);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.22, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    osc.connect(g);
    g.connect(dest);
    osc.start(t);
    osc.stop(t + 0.28);
    this.playWaterSplash(0.6);
  }

  /** Pressurized bubble-jet swoosh when boosting or carving a sharp turn */
  playBoostSwoosh(): void {
    if (this.audio.isMuted()) return;
    const ctx = this.audio.context;
    const dest = this.audio.sfxGain;
    if (!ctx || !dest || ctx.state !== 'running') return;

    const nowMs = performance.now();
    if (nowMs - this.lastSwooshAt < 180) return;
    this.lastSwooshAt = nowMs;

    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(2.4, t);
    filter.frequency.setValueAtTime(380, t);
    filter.frequency.exponentialRampToValueAtTime(1650, t + 0.11);
    filter.frequency.exponentialRampToValueAtTime(520, t + 0.28);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.26, t + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(t, Math.random() * 0.5, 0.34);

    // Quick effervescent bubble trail
    for (let i = 0; i < 3; i++) {
      const bt = t + 0.03 + i * 0.055;
      const osc = ctx.createOscillator();
      const bGain = ctx.createGain();
      osc.type = 'sine';
      const f = 520 + i * 160 + Math.random() * 140;
      osc.frequency.setValueAtTime(f, bt);
      osc.frequency.exponentialRampToValueAtTime(f * 1.9, bt + 0.05);
      bGain.gain.setValueAtTime(0.001, bt);
      bGain.gain.linearRampToValueAtTime(0.09, bt + 0.01);
      bGain.gain.exponentialRampToValueAtTime(0.001, bt + 0.055);
      osc.connect(bGain);
      bGain.connect(dest);
      osc.start(bt);
      osc.stop(bt + 0.06);
    }
  }

  /**
   * Crisp, punchy, satisfying shark crunch/chomp sound effect.
   * Scales weight cleanly across small fish ('light'), gold/special fish ('medium'),
   * and rival shark / diver eliminations ('heavy'), while rate-limiting rapid eats.
   */
  playCrunchBite(weight: 'light' | 'medium' | 'heavy' = 'light'): void {
    if (this.audio.isMuted()) return;
    const ctx = this.audio.context;
    const dest = this.audio.sfxGain;

    const nowMs = performance.now();
    if (weight === 'light') {
      if (nowMs - this.lastCrunchAt < 72) return;
      this.lastCrunchAt = nowMs;
    } else {
      if (nowMs - this.lastHeavyCrunchAt < 58) return;
      this.lastHeavyCrunchAt = nowMs;
      this.lastCrunchAt = nowMs;
    }

    // Layer crisp preloaded chomp sample for medium/heavy kills
    if (weight === 'heavy') {
      this.play('chomp', { volume: 0.72, rate: 0.94, jitter: 0.08, minGapMs: 55 });
    } else if (weight === 'medium') {
      this.play('chomp', { volume: 0.44, rate: 1.08, jitter: 0.09, minGapMs: 60 });
    }

    if (!ctx || !dest || ctx.state !== 'running') return;

    const t = ctx.currentTime;
    const pitchJitter = 0.92 + Math.random() * 0.16;
    const isHeavy = weight === 'heavy';
    const isMedium = weight === 'medium';

    // 1. Snappy teeth-clack transient (ivory jaw snap)
    const snapOsc = ctx.createOscillator();
    const snapGain = ctx.createGain();
    snapOsc.type = 'triangle';
    const snapStartF = (isHeavy ? 720 : isMedium ? 860 : 1040) * pitchJitter;
    const snapEndF = (isHeavy ? 140 : isMedium ? 190 : 260) * pitchJitter;
    snapOsc.frequency.setValueAtTime(snapStartF, t);
    snapOsc.frequency.exponentialRampToValueAtTime(snapEndF, t + 0.026);
    const snapAmp = isHeavy ? 0.34 : isMedium ? 0.25 : 0.18;
    snapGain.gain.setValueAtTime(0.001, t);
    snapGain.gain.linearRampToValueAtTime(snapAmp, t + 0.003);
    snapGain.gain.exponentialRampToValueAtTime(0.001, t + 0.032);
    snapOsc.connect(snapGain);
    snapGain.connect(dest);
    snapOsc.start(t);
    snapOsc.stop(t + 0.035);

    // 2. Multi-grain crispy crunch bursts (2 grains for light, 3 for medium, 4 for heavy)
    const grainCount = isHeavy ? 4 : isMedium ? 3 : 2;
    const noiseBuf = this.getNoiseBuffer(ctx);
    for (let i = 0; i < grainCount; i++) {
      const gt = t + i * (isHeavy ? 0.024 : 0.02) + Math.random() * 0.005;
      const gDur = isHeavy ? 0.042 : isMedium ? 0.034 : 0.028;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;

      // High-crisp bandpass for the unmistakable "CR-R-UNCH!" crackle
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      const centerF = ((isHeavy ? 1450 : isMedium ? 1850 : 2250) + i * 240) * pitchJitter;
      bp.frequency.setValueAtTime(centerF, gt);
      bp.frequency.exponentialRampToValueAtTime(centerF * 0.58, gt + gDur);
      bp.Q.setValueAtTime(isHeavy ? 1.8 : 2.3, gt);

      const gGain = ctx.createGain();
      const grainAmp = (isHeavy ? 0.44 : isMedium ? 0.32 : 0.22) * (1 - i * 0.16);
      gGain.gain.setValueAtTime(0.001, gt);
      gGain.gain.linearRampToValueAtTime(grainAmp, gt + 0.004);
      gGain.gain.exponentialRampToValueAtTime(0.001, gt + gDur);

      src.connect(bp);
      bp.connect(gGain);
      gGain.connect(dest);
      src.start(gt, Math.random() * 1.1, gDur + 0.015);
    }

    // 3. Meaty low-end bite thump (subtle on small fish, deep and heavy on shark/diver kills)
    const thumpOsc = ctx.createOscillator();
    const thumpGain = ctx.createGain();
    thumpOsc.type = 'sine';
    const thumpStart = (isHeavy ? 175 : isMedium ? 195 : 220) * pitchJitter;
    const thumpEnd = isHeavy ? 44 : isMedium ? 62 : 88;
    const thumpDur = isHeavy ? 0.13 : isMedium ? 0.085 : 0.055;
    const thumpAmp = isHeavy ? 0.42 : isMedium ? 0.24 : 0.11;
    thumpOsc.frequency.setValueAtTime(thumpStart, t);
    thumpOsc.frequency.exponentialRampToValueAtTime(thumpEnd, t + thumpDur);
    thumpGain.gain.setValueAtTime(0.001, t);
    thumpGain.gain.linearRampToValueAtTime(thumpAmp, t + 0.007);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, t + thumpDur);
    thumpOsc.connect(thumpGain);
    thumpGain.connect(dest);
    thumpOsc.start(t);
    thumpOsc.stop(t + thumpDur + 0.01);
  }

  /** Crunchy jaw chomp + realistic water splash ring */
  playChompSplash(): void {
    this.playCrunchBite('heavy');
    this.playWaterSplash(0.95);
  }

  /** Celebratory tropical chime on eliminations or Golden Special Fish */
  playCelebrationChime(isSpecial = false): void {
    if (this.audio.isMuted()) return;
    const ctx = this.audio.context;
    const dest = this.audio.sfxGain;
    if (!ctx || !dest || ctx.state !== 'running') return;

    const t = ctx.currentTime;
    const notes = isSpecial
      ? [523.25, 659.25, 783.99, 1046.5, 1318.5] // C5 E5 G5 C6 E6
      : [587.33, 739.99, 880.0, 1174.66]; // D5 F#5 A5 D6

    notes.forEach((freq, i) => {
      const nt = t + i * 0.055;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = isSpecial ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, nt);
      g.gain.setValueAtTime(0.001, nt);
      g.gain.linearRampToValueAtTime(isSpecial ? 0.2 : 0.15, nt + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, nt + 0.32);
      osc.connect(g);
      g.connect(dest);
      osc.start(nt);
      osc.stop(nt + 0.34);
    });

    this.playWaterSplash(isSpecial ? 1.0 : 0.85);
  }

  /** Crunchy chest-chomp + shimmering golden treasure chime + coin cascade */
  playTreasureChestOpen(): void {
    this.playCrunchBite('heavy');
    this.play('coin', { volume: 0.62, rate: 1.06, jitter: 0.06, minGapMs: 40 });
    this.playWaterSplash(0.9);

    if (this.audio.isMuted()) return;
    const ctx = this.audio.context;
    const dest = this.audio.sfxGain;
    if (!ctx || !dest || ctx.state !== 'running') return;

    const t = ctx.currentTime;
    // Sparkling rising treasure fanfare arpeggio (C5 E5 G5 B5 C6 E6)
    const notes = [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.5];
    notes.forEach((freq, i) => {
      const nt = t + 0.03 + i * 0.048;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = i % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, nt);
      g.gain.setValueAtTime(0.001, nt);
      g.gain.linearRampToValueAtTime(0.19, nt + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, nt + 0.36);
      osc.connect(g);
      g.connect(dest);
      osc.start(nt);
      osc.stop(nt + 0.38);
    });
  }

  setMasterVolume(vol: number): void {
    this.masterVolume = Math.max(0, Math.min(1, vol));
    this.audio.setBgmVolume(0.36 * this.masterVolume);
    this.audio.setSfxVolume(0.7 * this.masterVolume);
  }

  getMasterVolume(): number {
    return this.masterVolume;
  }

  toggleMute(): boolean {
    return this.audio.toggleMute();
  }

  isMuted(): boolean {
    return this.audio.isMuted();
  }

  dispose(): void {
    if (this.ambienceBubbleTimer !== null) {
      window.clearTimeout(this.ambienceBubbleTimer);
      this.ambienceBubbleTimer = null;
    }
    for (const node of this.ambienceNodes) {
      try {
        node.disconnect();
      } catch {
        // ignore
      }
    }
    this.ambienceNodes = [];
    this.ambienceStarted = false;
    this.audio.dispose();
  }
}

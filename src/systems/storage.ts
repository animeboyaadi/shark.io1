import { deleteState, loadState, registerAutoSave, saveState } from '@pillowfort/web-kit/platform';
import { GAME_MODES, SHARK_SKINS } from '../data/catalog';
import type {
  ActiveMatchSnapshot,
  DailyMissionProgress,
  GameModeId,
  LastMatchEntry,
  PlayerSaveData,
} from '../types';

const FALLBACK_SAVE_KEYS = ['shark_io_profile_v2', 'shark_io_profile_v1'];
const SAVE_KEY = 'shark_io_profile_v3';
const ACTIVE_MATCH_KEY = 'shark_io_active_match_v1';
const PERMANENT_UNLOCKS_KEY = 'shark_io_permanent_unlocks_v1';

interface PermanentUnlocksRecord {
  unlockedModes?: GameModeId[];
}

function safeReadLocal<T>(key: string): T | null {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function safeWriteLocal(key: string, value: unknown): void {
  try {
    if (value === null || value === undefined) {
      globalThis.localStorage?.removeItem(key);
      return;
    }
    const serialized = JSON.stringify(value);
    if (serialized !== undefined) {
      globalThis.localStorage?.setItem(key, serialized);
    }
  } catch {
    // Sandboxed iframes may disallow direct localStorage; platform storage handles persistence.
  }
}

function isValidActiveMatch(raw: unknown): raw is ActiveMatchSnapshot {
  if (!raw || typeof raw !== 'object') return false;
  const m = raw as Partial<ActiveMatchSnapshot>;
  if (m.version !== 1) return false;
  const validModes = new Set<string>(GAME_MODES.map((g) => g.id));
  if (typeof m.mode !== 'string' || !validModes.has(m.mode)) return false;
  if (!Array.isArray(m.sharks) || m.sharks.length === 0) return false;
  const hasAlivePlayer = m.sharks.some(
    (s) =>
      s &&
      typeof s === 'object' &&
      s.isPlayer === true &&
      s.alive === true &&
      Number.isFinite(s.x) &&
      Number.isFinite(s.y) &&
      Number.isFinite(s.mass) &&
      s.mass > 0,
  );
  return hasAlivePlayer;
}

function getTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function emptyDailyProgress(): DailyMissionProgress {
  return {
    kills: 0,
    bestLength: 0,
    gamesPlayed: 0,
    specialFishEaten: 0,
  };
}

export const MAX_DAILY_AD_SPINS = 3;

export const DEFAULT_SAVE: PlayerSaveData = {
  schemaVersion: 8,
  coins: 0,
  gems: 0,
  equippedSkin: 'crimson_apex',
  selectedMode: 'classic',
  unlockedModes: ['classic', 'duel', 'frenzy', 'leviathan', 'nightmare'],
  unlockedSkins: ['crimson_apex'],
  trialSkins: {},
  upgrades: {
    speed: 0,
    boost: 0,
    magnet: 0,
    coinBonus: 0,
  },
  sharkUpgrades: {
    swimSpeed: 1,
    boostDuration: 1,
    biteSize: 1,
    foodMagnet: 1,
    goldGreed: 1,
    dashPower: 1,
  },
  bestLength: 0,
  totalKills: 0,
  gamesPlayed: 0,
  completedRounds: 0,
  specialFishEaten: 0,
  claimedMissions: [],
  lastMissionDate: getTodayKey(),
  dailyProgress: emptyDailyProgress(),
  dailyRewardStreak: 0,
  lastDailyRewardDate: '',
  lastMatchLeaderboard: [],
  lastSpinDate: '',
  adSpinsDate: '',
  adSpinsUsedToday: 0,
  xp: 0,
  bonusBoostCharges: 0,
  bonusShieldCharges: 0,
  adsRemoved: false,
};

export class SaveManager {
  public data: PlayerSaveData = structuredClone(DEFAULT_SAVE);
  public activeMatch: ActiveMatchSnapshot | null = null;
  private activeMatchProvider: (() => ActiveMatchSnapshot | null) | null = null;
  private unsubscribeAutoSave: (() => void) | null = null;
  private pageHideHandler: (() => void) | null = null;

  public setActiveMatchProvider(provider: () => ActiveMatchSnapshot | null): void {
    this.activeMatchProvider = provider;
  }

  public hasActiveMatch(): boolean {
    return this.activeMatch !== null;
  }

  public getActiveMatch(): ActiveMatchSnapshot | null {
    return this.activeMatch;
  }

  public saveActiveMatch(snapshot: ActiveMatchSnapshot | null): void {
    if (!snapshot) return;
    this.activeMatch = snapshot;
    safeWriteLocal(ACTIVE_MATCH_KEY, snapshot);
    void saveState(ACTIVE_MATCH_KEY, snapshot);
  }

  public clearActiveMatch(): void {
    this.activeMatch = null;
    safeWriteLocal(ACTIVE_MATCH_KEY, null);
    void deleteState(ACTIVE_MATCH_KEY).catch(() => {});
  }

  public unlockMode(modeId: GameModeId): boolean {
    const base: GameModeId[] = ['classic', 'duel', 'frenzy', 'leviathan', 'nightmare'];
    const current = Array.isArray(this.data.unlockedModes) ? this.data.unlockedModes : [...base];
    const next = Array.from(new Set<GameModeId>([...base, ...current, modeId]));
    const wasUnlocked = current.includes(modeId);
    this.data.unlockedModes = next;
    const perm: PermanentUnlocksRecord = { unlockedModes: next };
    safeWriteLocal(PERMANENT_UNLOCKS_KEY, perm);
    void saveState(PERMANENT_UNLOCKS_KEY, perm);
    this.save();
    return !wasUnlocked;
  }

  async init(): Promise<PlayerSaveData> {
    // Load persisted profile from BOTH platform storage and localStorage so permanent unlocks never regress.
    const platformRaw = await loadState<Partial<PlayerSaveData> | null>(SAVE_KEY, null);
    const localRaw = safeReadLocal<Partial<PlayerSaveData>>(SAVE_KEY);
    let raw: Partial<PlayerSaveData> | null =
      platformRaw && typeof platformRaw === 'object' ? platformRaw : localRaw;

    if (!raw || typeof raw !== 'object') {
      // Non-destructive read-only fallback if a player only has an older profile key
      for (const fallbackKey of FALLBACK_SAVE_KEYS) {
        const legacy = await loadState<Partial<PlayerSaveData> | null>(fallbackKey, null);
        if (legacy && typeof legacy === 'object') {
          raw = legacy;
          break;
        }
      }
    }

    // Also read redundant permanent unlocks record from both platform storage & localStorage
    const platformPerm = await loadState<PermanentUnlocksRecord | null>(PERMANENT_UNLOCKS_KEY, null);
    const localPerm = safeReadLocal<PermanentUnlocksRecord>(PERMANENT_UNLOCKS_KEY);

    const validModes = new Set<string>(GAME_MODES.map((m) => m.id));
    const baseUnlockedModes: GameModeId[] = ['classic', 'duel', 'frenzy', 'leviathan', 'nightmare'];
    const collectValidModes = (arr: unknown): GameModeId[] =>
      Array.isArray(arr) ? arr.filter((m): m is GameModeId => typeof m === 'string' && validModes.has(m)) : [];
    const mergedUnlockedModes: GameModeId[] = Array.from(
      new Set<GameModeId>([
        ...baseUnlockedModes,
        ...collectValidModes(raw?.unlockedModes),
        ...collectValidModes(platformRaw?.unlockedModes),
        ...collectValidModes(localRaw?.unlockedModes),
        ...collectValidModes(platformPerm?.unlockedModes),
        ...collectValidModes(localPerm?.unlockedModes),
      ]),
    );

    if (raw && typeof raw === 'object') {
      const validSkinIds = new Set(SHARK_SKINS.map((s) => s.id));
      const unlockedSkins = Array.isArray(raw.unlockedSkins)
        ? Array.from(new Set([...DEFAULT_SAVE.unlockedSkins, ...raw.unlockedSkins.filter((id) => validSkinIds.has(id))]))
        : [...DEFAULT_SAVE.unlockedSkins];

      const trialSkins: Record<string, number> = {};
      if (raw.trialSkins && typeof raw.trialSkins === 'object') {
        for (const [k, v] of Object.entries(raw.trialSkins)) {
          if (validSkinIds.has(k) && typeof v === 'number' && Number.isFinite(v) && v > 0) {
            trialSkins[k] = Math.floor(v);
          }
        }
      }

      const rawUp = raw.upgrades && typeof raw.upgrades === 'object' ? raw.upgrades : undefined;
      const clampLv = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.min(5, Math.floor(n))) : 0);

      const canEquip = (id: unknown): id is string =>
        typeof id === 'string' && (unlockedSkins.includes(id) || (trialSkins[id] ?? 0) > 0);

      const rawDaily = raw.dailyProgress && typeof raw.dailyProgress === 'object' ? raw.dailyProgress : undefined;
      const dailyProgress: DailyMissionProgress = {
        kills: Number.isFinite(rawDaily?.kills) ? Math.max(0, Math.floor(rawDaily!.kills)) : 0,
        bestLength: Number.isFinite(rawDaily?.bestLength) ? Math.max(0, Math.floor(rawDaily!.bestLength)) : 0,
        gamesPlayed: Number.isFinite(rawDaily?.gamesPlayed) ? Math.max(0, Math.floor(rawDaily!.gamesPlayed)) : 0,
        specialFishEaten: Number.isFinite(rawDaily?.specialFishEaten) ? Math.max(0, Math.floor(rawDaily!.specialFishEaten)) : 0,
      };

      const lastMatchLeaderboard: LastMatchEntry[] = Array.isArray(raw.lastMatchLeaderboard)
        ? raw.lastMatchLeaderboard
            .filter((e) => e && typeof e.name === 'string' && Number.isFinite(e.length))
            .slice(0, 12)
            .map((e) => ({
              name: e.name,
              length: Math.max(0, Math.floor(e.length)),
              kills: Number.isFinite(e.kills) ? Math.max(0, Math.floor(e.kills)) : 0,
              isPlayer: Boolean(e.isPlayer),
            }))
        : [];

      const unlockedModes = mergedUnlockedModes;
      const rawSelected: GameModeId =
        typeof raw.selectedMode === 'string' && validModes.has(raw.selectedMode)
          ? (raw.selectedMode as GameModeId)
          : 'classic';
      const selectedMode: GameModeId = unlockedModes.includes(rawSelected) ? rawSelected : 'classic';

      const rawSharkUp = raw.sharkUpgrades && typeof raw.sharkUpgrades === 'object' ? raw.sharkUpgrades : undefined;
      const clampStatLv = (n: unknown) =>
        typeof n === 'number' && Number.isFinite(n) ? Math.max(1, Math.min(10, Math.floor(n))) : 1;

      this.data = {
        schemaVersion: DEFAULT_SAVE.schemaVersion,
        coins: Number.isFinite(raw.coins) && (raw.coins as number) >= 0 ? Math.floor(raw.coins as number) : DEFAULT_SAVE.coins,
        gems: Number.isFinite(raw.gems) && (raw.gems as number) >= 0 ? Math.floor(raw.gems as number) : 0,
        bestLength: Number.isFinite(raw.bestLength) ? Math.max(0, Math.floor(raw.bestLength as number)) : 0,
        totalKills: Number.isFinite(raw.totalKills) ? Math.max(0, Math.floor(raw.totalKills as number)) : 0,
        gamesPlayed: Number.isFinite(raw.gamesPlayed) ? Math.max(0, Math.floor(raw.gamesPlayed as number)) : 0,
        completedRounds: Number.isFinite(raw.completedRounds) ? Math.max(0, Math.floor(raw.completedRounds as number)) : 0,
        specialFishEaten: Number.isFinite(raw.specialFishEaten) ? Math.max(0, Math.floor(raw.specialFishEaten as number)) : 0,
        xp: Number.isFinite(raw.xp) ? Math.max(0, Math.floor(raw.xp as number)) : 0,
        equippedSkin: canEquip(raw.equippedSkin) ? raw.equippedSkin : DEFAULT_SAVE.equippedSkin,
        selectedMode,
        unlockedModes,
        unlockedSkins,
        trialSkins,
        upgrades: {
          speed: clampLv(rawUp?.speed),
          boost: clampLv(rawUp?.boost),
          magnet: clampLv(rawUp?.magnet),
          coinBonus: clampLv(rawUp?.coinBonus),
        },
        sharkUpgrades: {
          swimSpeed: clampStatLv(rawSharkUp?.swimSpeed),
          boostDuration: clampStatLv(rawSharkUp?.boostDuration),
          biteSize: clampStatLv(rawSharkUp?.biteSize),
          foodMagnet: clampStatLv(rawSharkUp?.foodMagnet),
          goldGreed: clampStatLv(rawSharkUp?.goldGreed),
          dashPower: clampStatLv(rawSharkUp?.dashPower),
        },
        claimedMissions: Array.isArray(raw.claimedMissions) ? raw.claimedMissions.filter((m) => typeof m === 'string') : [],
        lastMissionDate: typeof raw.lastMissionDate === 'string' ? raw.lastMissionDate : getTodayKey(),
        dailyProgress,
        dailyRewardStreak:
          typeof raw.dailyRewardStreak === 'number' && Number.isFinite(raw.dailyRewardStreak)
            ? Math.max(0, Math.min(7, Math.floor(raw.dailyRewardStreak)))
            : 0,
        lastDailyRewardDate: typeof raw.lastDailyRewardDate === 'string' ? raw.lastDailyRewardDate : '',
        lastMatchLeaderboard,
        lastSpinDate: typeof raw.lastSpinDate === 'string' ? raw.lastSpinDate : '',
        adSpinsDate: typeof raw.adSpinsDate === 'string' ? raw.adSpinsDate : '',
        adSpinsUsedToday:
          typeof raw.adSpinsUsedToday === 'number' && Number.isFinite(raw.adSpinsUsedToday)
            ? Math.max(0, Math.min(MAX_DAILY_AD_SPINS, Math.floor(raw.adSpinsUsedToday)))
            : 0,
        bonusBoostCharges: Number.isFinite(raw.bonusBoostCharges) ? Math.max(0, Math.floor(raw.bonusBoostCharges as number)) : 0,
        bonusShieldCharges: Number.isFinite(raw.bonusShieldCharges) ? Math.max(0, Math.floor(raw.bonusShieldCharges as number)) : 0,
        adsRemoved: Boolean(raw.adsRemoved || platformRaw?.adsRemoved || localRaw?.adsRemoved),
      };
    } else {
      if (mergedUnlockedModes.length > baseUnlockedModes.length) {
        this.data.unlockedModes = mergedUnlockedModes;
      }
      if (platformRaw?.adsRemoved || localRaw?.adsRemoved) {
        this.data.adsRemoved = true;
      }
    }

    // Load any interrupted mid-match snapshot so stopping/restarting can resume seamlessly
    let rawMatch = await loadState<ActiveMatchSnapshot | null>(ACTIVE_MATCH_KEY, null);
    if (!rawMatch) {
      rawMatch = safeReadLocal<ActiveMatchSnapshot>(ACTIVE_MATCH_KEY);
    }
    this.activeMatch = isValidActiveMatch(rawMatch) ? rawMatch : null;

    this.ensureDailyReset();

    const buildAutoSavePayload = (): Record<string, unknown> => {
      const liveMatch = this.activeMatchProvider?.() ?? null;
      if (liveMatch) {
        this.activeMatch = liveMatch;
      }
      const payload: Record<string, unknown> = {
        [SAVE_KEY]: this.data,
        [PERMANENT_UNLOCKS_KEY]: { unlockedModes: this.data.unlockedModes ?? baseUnlockedModes },
      };
      if (this.activeMatch) {
        payload[ACTIVE_MATCH_KEY] = this.activeMatch;
      }
      return payload;
    };

    this.unsubscribeAutoSave = registerAutoSave(buildAutoSavePayload, {
      intervalMs: 5000,
    });

    this.pageHideHandler = () => {
      const payload = buildAutoSavePayload();
      safeWriteLocal(SAVE_KEY, payload[SAVE_KEY]);
      safeWriteLocal(PERMANENT_UNLOCKS_KEY, payload[PERMANENT_UNLOCKS_KEY]);
      if (payload[ACTIVE_MATCH_KEY]) {
        safeWriteLocal(ACTIVE_MATCH_KEY, payload[ACTIVE_MATCH_KEY]);
      }
    };
    window.addEventListener('pagehide', this.pageHideHandler);
    window.addEventListener('beforeunload', this.pageHideHandler);
    return this.data;
  }

  public ensureDailyReset(): boolean {
    const today = getTodayKey();
    let changed = false;
    if (this.data.lastMissionDate !== today || !this.data.dailyProgress) {
      this.data.lastMissionDate = today;
      this.data.claimedMissions = [];
      this.data.dailyProgress = emptyDailyProgress();
      changed = true;
    }
    if (this.data.adSpinsDate !== today) {
      this.data.adSpinsDate = today;
      this.data.adSpinsUsedToday = 0;
      changed = true;
    }
    if (this.data.lastDailyRewardDate !== today && (this.data.dailyRewardStreak ?? 0) >= 7) {
      this.data.dailyRewardStreak = 0;
      changed = true;
    }
    if (changed) {
      this.save();
    }
    return changed;
  }

  public getDailyProgress(): DailyMissionProgress {
    this.ensureDailyReset();
    if (!this.data.dailyProgress) {
      this.data.dailyProgress = emptyDailyProgress();
    }
    return this.data.dailyProgress;
  }

  public canClaimDailyRewardToday(): boolean {
    this.ensureDailyReset();
    return this.data.lastDailyRewardDate !== getTodayKey();
  }

  public getDailyRewardStreak(): number {
    this.ensureDailyReset();
    return Math.max(0, Math.min(7, this.data.dailyRewardStreak ?? 0));
  }

  public markDailyRewardClaimed(): number {
    this.ensureDailyReset();
    const nextStreak = Math.min(7, (this.data.dailyRewardStreak ?? 0) + 1);
    this.data.dailyRewardStreak = nextStreak;
    this.data.lastDailyRewardDate = getTodayKey();
    this.save();
    return nextStreak;
  }

  public recordLastMatchLeaderboard(entries: LastMatchEntry[]): void {
    this.data.lastMatchLeaderboard = entries.slice(0, 12);
    this.save();
  }

  public recordCompletedRound(): number {
    const next = Math.max(0, Math.floor(this.data.completedRounds ?? 0)) + 1;
    this.data.completedRounds = next;
    this.save();
    return next;
  }

  save(): void {
    safeWriteLocal(SAVE_KEY, this.data);
    void saveState(SAVE_KEY, this.data);
    if (this.data.unlockedModes?.includes('tidal')) {
      const perm: PermanentUnlocksRecord = { unlockedModes: this.data.unlockedModes };
      safeWriteLocal(PERMANENT_UNLOCKS_KEY, perm);
      void saveState(PERMANENT_UNLOCKS_KEY, perm);
    }
  }

  getRankNumber(): number {
    return 1 + Math.floor(this.data.xp / 250);
  }

  canSpinToday(): boolean {
    this.ensureDailyReset();
    return this.data.lastSpinDate !== getTodayKey();
  }

  markSpinUsed(): void {
    this.ensureDailyReset();
    this.data.lastSpinDate = getTodayKey();
    this.save();
  }

  getAdSpinsRemaining(): number {
    this.ensureDailyReset();
    const used = this.data.adSpinsUsedToday ?? 0;
    return Math.max(0, MAX_DAILY_AD_SPINS - used);
  }

  canAdSpinToday(): boolean {
    return this.getAdSpinsRemaining() > 0;
  }

  markAdSpinUsed(): void {
    this.ensureDailyReset();
    const used = this.data.adSpinsUsedToday ?? 0;
    this.data.adSpinsDate = getTodayKey();
    this.data.adSpinsUsedToday = Math.min(MAX_DAILY_AD_SPINS, used + 1);
    this.save();
  }

  dispose(): void {
    this.unsubscribeAutoSave?.();
    this.unsubscribeAutoSave = null;
    if (this.pageHideHandler) {
      window.removeEventListener('pagehide', this.pageHideHandler);
      window.removeEventListener('beforeunload', this.pageHideHandler);
      this.pageHideHandler = null;
    }
  }
}

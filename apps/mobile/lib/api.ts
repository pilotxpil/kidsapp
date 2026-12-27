import { Platform } from 'react-native';
import { API_URL } from './config';
import * as Application from 'expo-application';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type {
  KidPlaySettings,
  SignupAttribution,
  KidLearningSummary,
  KidPlayHub,
  KidStickerAlbum,
  KidPet,
  PetActionResult,
  PetFamilyBoard,
  PetGift,
  PetRunReport,
  PetRunResult,
  KidChampionRiddle,
  RiddleBoard,
  KidWordGame,
  KidDailyLesson,
  DailyLessonAnswerResult,
  KidWelcomeQuest,
  WelcomeQuestClaimResult,
  StickerDrop,
  AuthResponse,
  GoogleAuthResponse,
  User,
  Task,
  Reward,
  KidProfile,
  ParentDashboard,
  UiThemeId,
  FamilyInviteInfo,
  ReferralInfo,
  DailyStarStatus,
  DailyStarClaimResult,
  FortuneWheelStatus,
  FortuneWheelSpinResult,
  TreasureChestStatus,
  TreasureChestOpenResult,
  FamilyTaskTemplate,
  LearningPackSummary,
  LearningPackDetail,
  LearningCheckResult,
  PointTransaction,
  Redemption,
  KidShopPurchase,
  LearningCatalogItem,
  LearningCategory,
  PushPlatform,
  KidDailyWord,
  KidDailyRiddle,
  RiddleTrack,
  ShopFreebies,
  BadgeUnlock,
  FamilyEntitlements,
  AppRuntimeConfig,
  PremiumFeature,
  CreateFamilyRiddle,
  DuelResult,
  FamilyBoss,
  KidDuel,
  KidFamilyRiddle,
  KidSocial,
  ParentFamilyRiddle,
  PetRoom,
  TradeOptions,
} from '@kidsapp/shared';

/** Error thrown by the API client. `code === 'PREMIUM_REQUIRED'` means "show the paywall". */
export class ApiError extends Error {
  status: number;
  code?: string;
  feature?: PremiumFeature;
  constructor(message: string, status: number, code?: string, feature?: PremiumFeature) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.feature = feature;
  }
}

export function isPremiumRequired(err: unknown): err is ApiError {
  return err instanceof ApiError && err.code === 'PREMIUM_REQUIRED';
}

const TOKEN_KEY = 'kidsapp_token';
const APP_VERSION: string | null = Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? null;

async function getToken(): Promise<string | null> {
  return AsyncStorage.getItem(TOKEN_KEY);
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = await getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    // Lets the server send only what this build can show (e.g. picture riddles from 2.3.1).
    ...(APP_VERSION ? { 'X-App-Version': APP_VERSION } : {}),
    // Recorded on new families (where signups come from); android | ios | web.
    'X-Platform': Platform.OS,
    ...(options.headers as Record<string, string>),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const res = await fetch(`${API_URL}${path}`, {
      ...options,
      headers,
      signal: controller.signal,
    });

    const text = await res.text();
    let data: Record<string, unknown> = {};
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        throw new Error('תגובה לא תקינה מהשרת');
      }
    }

    if (!res.ok) {
      throw new ApiError(
        (data.error as string) || 'שגיאה בשרת',
        res.status,
        data.code as string | undefined,
        data.feature as PremiumFeature | undefined
      );
    }

    return data as T;
  } catch (err: unknown) {
    if (err instanceof Error) {
      if (err.name === 'AbortError') {
        throw new Error('השרת לא מגיב. בדקו את החיבור לאינטרנט ונסו שוב.');
      }
      if (err.message === 'Network request failed' || err.message.includes('Network')) {
        throw new Error('לא ניתן להתחבר לשרת. בדקו את החיבור לאינטרנט ונסו שוב.');
      }
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

export type DuelRun = { score: number; sparkles: number; seconds: number };
export type DuelReport = { pet: KidPet; board: PetFamilyBoard; result: PetRunResult; grewTo?: number; duel: DuelResult };

export const api = {
  async saveToken(token: string) {
    await AsyncStorage.setItem(TOKEN_KEY, token);
  },

  async clearToken() {
    await AsyncStorage.removeItem(TOKEN_KEY);
  },

  async getToken() {
    return getToken();
  },

  parentRegister(
    email: string,
    password: string,
    displayName: string,
    familyName?: string,
    inviteCode?: string,
    attribution?: SignupAttribution
  ) {
    return request<AuthResponse>('/auth/parent/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, displayName, familyName, inviteCode, attribution }),
    });
  },

  parentLogin(email: string, password: string) {
    return request<AuthResponse>('/auth/parent/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },

  /**
   * Sign in / sign up with a Google ID token. Without family details an unknown Google account
   * comes back as `needsSignup`; send it again with `displayName` + `familyName` or `inviteCode`.
   */
  googleAuth(body: {
    credential: string;
    displayName?: string;
    familyName?: string;
    inviteCode?: string;
    attribution?: SignupAttribution;
  }) {
    return request<GoogleAuthResponse>('/auth/google', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  kidLogin(username: string, pin: string, familyCode: string) {
    return request<
      AuthResponse & {
        dailyGiftAvailable?: boolean;
        dailyStarAvailable?: boolean;
        avatarGiftJustUnlocked?: boolean;
      }
    >('/auth/kid/login', {
      method: 'POST',
      body: JSON.stringify({ username, pin, familyCode }),
    });
  },

  forgotPassword(email: string) {
    return request<{ ok: true }>('/auth/password/forgot', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  resetPassword(email: string, code: string, password: string) {
    return request<AuthResponse>('/auth/password/reset', {
      method: 'POST',
      body: JSON.stringify({ email, code, password }),
    });
  },

  changePassword(currentPassword: string, newPassword: string) {
    return request<{ ok: true }>('/auth/password/change', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
  },

  /** Confirm with the password, or with a fresh Google ID token for Google-linked accounts. */
  deleteAccount(confirm: { password: string } | { googleCredential: string }) {
    return request<{ ok: true; deleted: 'left' | 'family' }>('/auth/me', {
      method: 'DELETE',
      body: JSON.stringify(confirm),
    });
  },

  deleteKid(id: string) {
    return request<{ success: true }>(`/kids/${id}`, { method: 'DELETE' });
  },

  getAppConfig() {
    return request<AppRuntimeConfig>('/app/config');
  },

  getBillingStatus() {
    return request<{ entitlements: FamilyEntitlements; billingEnabled: boolean }>('/billing/status');
  },

  verifyPlayPurchase(purchaseToken: string) {
    return request<{ entitlements: FamilyEntitlements; billingEnabled: boolean }>('/billing/play/verify', {
      method: 'POST',
      body: JSON.stringify({ purchaseToken }),
    });
  },

  syncBilling() {
    return request<{ entitlements: FamilyEntitlements; billingEnabled: boolean }>('/billing/sync', {
      method: 'POST',
    });
  },

  getMe() {
    return request<{ user: User; avatarGiftJustUnlocked?: boolean }>('/auth/me');
  },

  updateMe(data: { uiTheme?: UiThemeId; displayName?: string; avatar?: string; heroLine?: string }) {
    return request<{ user: User }>('/auth/me', {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },

  getTasks(kidId?: string) {
    const query = kidId ? `?kidId=${kidId}` : '';
    return request<{ tasks: Task[] }>(`/tasks${query}`);
  },

  createTask(
    data: Omit<Partial<Task>, 'assignedTo'> & {
      assignedTo: string | string[];
      saveAsTemplate?: boolean;
    }
  ) {
    return request<{ task: Task; tasks: Task[] }>('/tasks', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  getTaskTemplates() {
    return request<{ templates: FamilyTaskTemplate[] }>('/tasks/templates');
  },

  deleteTaskTemplate(id: string) {
    return request(`/tasks/templates/${id}`, { method: 'DELETE' });
  },

  updateTask(id: string, data: Partial<Task>) {
    return request(`/tasks/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  deleteTask(id: string) {
    return request(`/tasks/${id}`, { method: 'DELETE' });
  },

  completeTask(id: string, proofPhoto?: string) {
    return request(`/tasks/${id}/complete`, {
      method: 'POST',
      body: JSON.stringify(proofPhoto ? { proofPhoto } : {}),
    });
  },

  getPendingCompletions() {
    return request<{ completions: any[] }>('/tasks/completions/pending');
  },

  approveCompletion(id: string, action: 'approve' | 'reject', rejectNote?: string) {
    return request(`/tasks/completions/${id}/approve`, {
      method: 'POST',
      body: JSON.stringify({ action, rejectNote }),
    });
  },

  getRewards() {
    return request<{ rewards: Reward[] }>('/rewards');
  },

  createReward(data: Partial<Reward>) {
    return request<{ reward: Reward }>('/rewards', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  updateReward(id: string, data: Partial<Reward>) {
    return request(`/rewards/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  deleteReward(id: string) {
    return request(`/rewards/${id}`, { method: 'DELETE' });
  },

  redeemReward(id: string) {
    return request(`/rewards/${id}/redeem`, { method: 'POST' });
  },

  getPendingRedemptions() {
    return request<{ redemptions: any[] }>('/rewards/redemptions/pending');
  },

  getKidGifts(kidId: string) {
    return request<{ redemptions: Redemption[]; shopPurchases: KidShopPurchase[] }>(
      `/rewards/redemptions?kidId=${encodeURIComponent(kidId)}`
    );
  },

  markGiftUsed(id: string) {
    return request<{ redemption: Redemption }>(
      `/rewards/redemptions/${id}/use`,
      { method: 'POST' }
    );
  },

  approveRedemption(id: string, action: 'approve' | 'reject') {
    return request(`/rewards/redemptions/${id}/approve`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
  },

  getKids() {
    return request<{ kids: User[] }>('/kids');
  },

  createKid(data: {
    displayName: string;
    username: string;
    pin: string;
    avatar: string;
    grade?: number;
  }) {
    return request<{ kid: User }>('/kids', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  awardKidBonus(id: string, amount: number, reason?: string) {
    return request<{ kid: User; amount: number; reason: string }>(`/kids/${id}/bonus`, {
      method: 'POST',
      body: JSON.stringify({ amount, reason }),
    });
  },

  updateKid(
    id: string,
    data: {
      uiTheme?: UiThemeId;
      avatar?: string;
      displayName?: string;
      username?: string;
      pin?: string;
      grade?: number | null;
      playSettings?: Partial<KidPlaySettings>;
    }
  ) {
    return request<{ kid: User }>(`/kids/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },

  getKidProfile(id: string) {
    return request<{ profile: KidProfile }>(`/kids/${id}/profile`);
  },

  getDailyStar(id: string) {
    return request<{ status: DailyStarStatus }>(`/kids/${id}/daily-star`);
  },

  claimDailyStar(id: string) {
    return request<DailyStarClaimResult>(`/kids/${id}/daily-star/claim`, { method: 'POST' });
  },

  getFortuneWheel(id: string) {
    return request<{ status: FortuneWheelStatus }>(`/kids/${id}/fortune-wheel`);
  },

  spinFortuneWheel(id: string) {
    return request<FortuneWheelSpinResult>(`/kids/${id}/fortune-wheel/spin`, { method: 'POST' });
  },

  getTreasureChest(id: string) {
    return request<{ status: TreasureChestStatus }>(`/kids/${id}/treasure-chest`);
  },

  openTreasureChest(id: string) {
    return request<TreasureChestOpenResult>(`/kids/${id}/treasure-chest/open`, { method: 'POST' });
  },

  getDailyWord(id: string) {
    return request<{ dailyWord: KidDailyWord }>(`/kids/${id}/daily-word`);
  },

  getDailyRiddle(id: string, slot: RiddleTrack = 'math') {
    return request<{ dailyRiddle: KidDailyRiddle }>(`/kids/${id}/daily-riddle?slot=${slot}`);
  },

  getDailyRiddles(id: string) {
    return request<{ dailyRiddles: KidDailyRiddle[] }>(`/kids/${id}/daily-riddles`);
  },

  appealDailyRiddle(id: string, slot: RiddleTrack = 'math') {
    return request<{ dailyRiddle: KidDailyRiddle }>(`/kids/${id}/daily-riddle/appeal`, {
      method: 'POST',
      body: JSON.stringify({ slot }),
    });
  },

  /** `date` is the appeal's day: today or up to RIDDLE_APPEAL_DAYS before it. */
  reviewDailyRiddleAppeal(id: string, action: 'approve' | 'reject', slot?: RiddleTrack, date?: string) {
    return request<{ ok: true; points?: number }>(`/kids/${id}/daily-riddle/appeal/review`, {
      method: 'POST',
      body: JSON.stringify({ action, slot, date }),
    });
  },

  guessDailyRiddle(id: string, guess: string, slot: RiddleTrack = 'math') {
    return request<{
      dailyRiddle: KidDailyRiddle;
      correct: boolean;
      pointsAwarded?: number;
      points?: number;
      level?: number;
      xp?: number;
      newBadges?: BadgeUnlock[];
      sticker?: StickerDrop;
      petGrewTo?: number;
    }>(`/kids/${id}/daily-riddle/guess`, {
      method: 'POST',
      body: JSON.stringify({ guess, slot }),
    });
  },

  // ---- 2.5 play layer (kid only)
  getPlayHub(id: string) {
    return request<KidPlayHub>(`/kids/${id}/play`);
  },

  getLearningKidSummary(kidId: string) {
    return request<{ summary: KidLearningSummary }>(`/learning/kid-summary?kidId=${encodeURIComponent(kidId)}`);
  },

  getStickerAlbum(id: string) {
    return request<{ album: KidStickerAlbum }>(`/kids/${id}/album`);
  },

  getPet(id: string) {
    return request<{ pet: KidPet }>(`/kids/${id}/pet`);
  },

  feedPet(id: string) {
    return request<PetActionResult>(`/kids/${id}/pet/feed`, { method: 'POST' });
  },

  playWithPet(id: string) {
    return request<PetActionResult>(`/kids/${id}/pet/play`, { method: 'POST' });
  },

  buyPetItem(id: string, itemId: string) {
    return request<PetActionResult>(`/kids/${id}/pet/items/${itemId}/buy`, { method: 'POST' });
  },

  equipPetItem(id: string, slot: string, itemId: string | null) {
    return request<PetActionResult>(`/kids/${id}/pet/equip`, { method: 'POST', body: JSON.stringify({ slot, itemId }) });
  },

  renamePet(id: string, name: string) {
    return request<{ pet: KidPet }>(`/kids/${id}/pet`, { method: 'PATCH', body: JSON.stringify({ name }) });
  },

  /** Piko's world: the pet with everything in it, and the family's weekly game board. */
  getPetWorld(id: string) {
    return request<{ pet: KidPet; board: PetFamilyBoard }>(`/kids/${id}/pet/world`);
  },

  reportPetRun(id: string, run: PetRunReport) {
    return request<{ pet: KidPet; board: PetFamilyBoard; result: PetRunResult; grewTo?: number }>(`/kids/${id}/pet/run`, {
      method: 'POST',
      body: JSON.stringify(run),
    });
  },

  openPetGifts(id: string) {
    return request<{ pet: KidPet; gifts: PetGift[] }>(`/kids/${id}/pet/gifts`, { method: 'POST' });
  },

  /** Switch to a character or place; `buy` pays its sparkles first. */
  setPetLook(id: string, kind: 'char' | 'place', lookId: string, buy = false) {
    return request<{ pet: KidPet }>(`/kids/${id}/pet/look`, { method: 'POST', body: JSON.stringify({ kind, id: lookId, buy }) });
  },

  savePetRoom(id: string, room: PetRoom) {
    return request<{ pet: KidPet }>(`/kids/${id}/pet/room`, { method: 'PUT', body: JSON.stringify(room) });
  },

  buyFurniture(id: string, itemId: string) {
    return request<{ pet: KidPet }>(`/kids/${id}/pet/furniture/${itemId}/buy`, { method: 'POST' });
  },

  // ---- 2.9: siblings, the weekly boss and the parents' riddles
  getKidSocial(id: string) {
    return request<KidSocial>(`/kids/${id}/social`);
  },

  /** Run first, then send it as a challenge. */
  startDuel(id: string, body: { to: string; seed: number; trace: number[]; run: DuelRun }) {
    return request<DuelReport>(`/kids/${id}/duels`, { method: 'POST', body: JSON.stringify(body) });
  },

  getDuel(id: string, duelId: string) {
    return request<{ duel: KidDuel; trace: number[] }>(`/kids/${id}/duels/${duelId}`);
  },

  answerDuel(id: string, duelId: string, run: DuelRun) {
    return request<DuelReport>(`/kids/${id}/duels/${duelId}/answer`, { method: 'POST', body: JSON.stringify({ run }) });
  },

  markDuelsSeen(id: string) {
    return request<{ ok: true }>(`/kids/${id}/duels/seen`, { method: 'POST' });
  },

  getTradeOptions(id: string, otherId: string) {
    return request<TradeOptions>(`/kids/${id}/trades/with/${otherId}`);
  },

  offerTrade(id: string, body: { to: string; give: string; want: string }) {
    return request<{ ok: true }>(`/kids/${id}/trades`, { method: 'POST', body: JSON.stringify(body) });
  },

  answerTrade(id: string, tradeId: string, action: 'accept' | 'decline' | 'cancel') {
    return request<{ sticker?: StickerDrop }>(`/kids/${id}/trades/${tradeId}`, { method: 'POST', body: JSON.stringify({ action }) });
  },

  getFamilyBoss(id: string) {
    return request<{ boss: FamilyBoss | null }>(`/kids/${id}/boss`);
  },

  openBossTreasure(id: string) {
    return request<{ boss: FamilyBoss | null; sticker?: StickerDrop; sparkles: number }>(`/kids/${id}/boss/treasure`, { method: 'POST' });
  },

  guessFamilyRiddle(id: string, riddleId: string, guess: string) {
    return request<{
      correct: boolean;
      riddle: KidFamilyRiddle;
      pointsAwarded?: number;
      points?: number;
      level?: number;
      xp?: number;
      newBadges?: BadgeUnlock[];
      sticker?: StickerDrop;
      petGrewTo?: number;
    }>(`/kids/${id}/family-riddles/${riddleId}/guess`, { method: 'POST', body: JSON.stringify({ guess }) });
  },

  getFamilyRiddles() {
    return request<{ riddles: ParentFamilyRiddle[] }>('/family/riddles');
  },

  createFamilyRiddle(body: CreateFamilyRiddle) {
    return request<{ riddles: ParentFamilyRiddle[] }>('/family/riddles', { method: 'POST', body: JSON.stringify(body) });
  },

  deleteFamilyRiddle(id: string) {
    return request<{ deleted: boolean }>(`/family/riddles/${id}`, { method: 'DELETE' });
  },

  getChampionRiddle(id: string) {
    return request<{ champion: KidChampionRiddle }>(`/kids/${id}/champion-riddle`);
  },

  guessChampionRiddle(id: string, guess: string) {
    return request<{
      correct: boolean;
      champion: KidChampionRiddle;
      pointsAwarded?: number;
      points?: number;
      level?: number;
      xp?: number;
      newBadges?: BadgeUnlock[];
      sticker?: StickerDrop;
      petGrewTo?: number;
    }>(`/kids/${id}/champion-riddle/guess`, { method: 'POST', body: JSON.stringify({ guess }) });
  },

  getRiddleBoard(id: string) {
    return request<{ board: RiddleBoard }>(`/kids/${id}/riddle-board`);
  },

  getWordGame(id: string) {
    return request<{ game: KidWordGame }>(`/kids/${id}/word-game`);
  },

  guessWordGame(id: string, guess: string) {
    return request<{
      correct: boolean;
      game: KidWordGame;
      pointsAwarded?: number;
      points?: number;
      level?: number;
      xp?: number;
      newBadges?: BadgeUnlock[];
      sticker?: StickerDrop;
      petGrewTo?: number;
    }>(`/kids/${id}/word-game/guess`, { method: 'POST', body: JSON.stringify({ guess }) });
  },

  getDailyLesson(id: string) {
    return request<{ lesson: KidDailyLesson | null }>(`/kids/${id}/daily-lesson`);
  },

  answerDailyLesson(id: string, activityId: string, answer: string | string[]) {
    return request<DailyLessonAnswerResult & { newBadges?: BadgeUnlock[]; petGrewTo?: number }>(`/kids/${id}/daily-lesson/answer`, {
      method: 'POST',
      body: JSON.stringify({ activityId, answer }),
    });
  },

  getWelcomeQuest(id: string) {
    return request<{ quest: KidWelcomeQuest | null }>(`/kids/${id}/welcome-quest`);
  },

  claimQuestStep(id: string, step: string) {
    return request<WelcomeQuestClaimResult>(`/kids/${id}/welcome-quest/claim`, { method: 'POST', body: JSON.stringify({ step }) });
  },

  openQuestChest(id: string) {
    return request<WelcomeQuestClaimResult>(`/kids/${id}/welcome-quest/chest`, { method: 'POST' });
  },

  getShopFreebies(id: string) {
    return request<{ freebies: ShopFreebies; kid: User }>(`/kids/${id}/shop-freebies`);
  },

  claimShopPoints(id: string) {
    return request<{ freebies: ShopFreebies; points: number; kid: User }>(
      `/kids/${id}/shop-freebies/points`,
      { method: 'POST' }
    );
  },

  claimShopRental(id: string) {
    return request<{
      freebies: ShopFreebies;
      rental: { id: string; label: string };
      kid: User;
    }>(`/kids/${id}/shop-freebies/rental`, { method: 'POST' });
  },

  reviewDailyWord(id: string, action: 'approve' | 'reject') {
    return request<{ ok: true; points?: number }>(`/kids/${id}/daily-word/review`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
  },

  getTransactions(id: string) {
    return request<{ transactions: PointTransaction[] }>(`/kids/${id}/transactions`);
  },

  getLeaderboard() {
    return request<{ leaderboard: any[] }>('/kids/leaderboard');
  },

  getDashboard() {
    return request<{ dashboard: ParentDashboard }>('/kids/dashboard');
  },

  getFamilyInvite() {
    return request<FamilyInviteInfo>('/family/invite');
  },

  /** Bring-a-family code and counts (parents). */
  getReferral() {
    return request<ReferralInfo>('/family/referral');
  },

  getLearningPacks() {
    return request<{ packs: LearningPackSummary[]; assignedOnly?: boolean }>('/learning/packs');
  },

  getLearningCatalog(params?: {
    search?: string;
    category?: LearningCategory;
    grade?: number;
    grades?: number[];
  }) {
    const q = new URLSearchParams();
    if (params?.search?.trim()) q.set('search', params.search.trim());
    if (params?.category) q.set('category', params.category);
    if (params?.grades?.length) q.set('grades', params.grades.join(','));
    else if (params?.grade != null) q.set('grade', String(params.grade));
    const query = q.toString();
    return request<{ items: LearningCatalogItem[] }>(
      `/learning/catalog${query ? `?${query}` : ''}`
    );
  },

  assignLearningPack(
    packId: string,
    kidIds: string[],
    options?: { pointsPerActivity?: number; difficulty?: import('@kidsapp/shared').LearningDifficulty }
  ) {
    return request<{
      packId: string;
      assignedKidIds: string[];
      pointsPerActivity: number;
      difficulty: import('@kidsapp/shared').LearningDifficulty;
    }>('/learning/assign', {
      method: 'POST',
      body: JSON.stringify({
        packId,
        kidIds,
        pointsPerActivity: options?.pointsPerActivity,
        difficulty: options?.difficulty,
      }),
    });
  },

  createCustomLearningPack(pack: import('@kidsapp/shared').LearningPackInput) {
    return request<{ pack: import('@kidsapp/shared').LearningPack }>('/learning/custom-packs', {
      method: 'POST',
      body: JSON.stringify(pack),
    });
  },

  updateCustomLearningPack(packId: string, pack: import('@kidsapp/shared').LearningPackInput) {
    return request<{ pack: import('@kidsapp/shared').LearningPack }>(
      `/learning/custom-packs/${encodeURIComponent(packId)}`,
      {
        method: 'PUT',
        body: JSON.stringify(pack),
      }
    );
  },

  deleteCustomLearningPack(packId: string) {
    return request<{ success: boolean; packId: string }>(
      `/learning/custom-packs/${encodeURIComponent(packId)}`,
      { method: 'DELETE' }
    );
  },

  importLearningPacks(payload: unknown) {
    return request<{
      packs: import('@kidsapp/shared').LearningPack[];
      errors?: string[];
    }>('/learning/custom-packs/import', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  exportLearningPack(packId: string) {
    return request<{ pack: import('@kidsapp/shared').LearningPack }>(
      `/learning/custom-packs/${encodeURIComponent(packId)}/export`
    );
  },

  getLearningPack(packId: string) {
    return request<LearningPackDetail>(`/learning/packs/${encodeURIComponent(packId)}`);
  },

  checkLearningAnswer(packId: string, activityId: string, answer: string | string[]) {
    return request<LearningCheckResult>(
      `/learning/packs/${encodeURIComponent(packId)}/check`,
      {
        method: 'POST',
        body: JSON.stringify({ activityId, answer }),
      }
    );
  },

  registerPushToken(token: string, platform?: PushPlatform) {
    return request<{ success: boolean }>('/push/register', {
      method: 'POST',
      body: JSON.stringify({ token, platform }),
    });
  },

  unregisterPushToken(token: string) {
    return request<{ success: boolean }>('/push/unregister', {
      method: 'POST',
      body: JSON.stringify({ token }),
    });
  },

  getFamilyChallenge() {
    return request<{ challenge: import('@kidsapp/shared').FamilyChallenge }>('/family/challenge');
  },

  updateFamilyChallenge(data: {
    title?: string;
    targetCount?: number;
    rewardTitle?: string;
    rewardPoints?: number;
  }) {
    return request<{ challenge: import('@kidsapp/shared').FamilyChallenge }>('/family/challenge', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },

  getFamilyAchievements() {
    return request<{
      achievements: import('@kidsapp/shared').FamilyAchievementEntry[];
      weekKingCount: number;
    }>('/family/achievements');
  },

  getPersonalGoal(kidId?: string) {
    const query = kidId ? `?kidId=${kidId}` : '';
    return request<{ goal: import('@kidsapp/shared').PersonalGoal | null }>(`/kids/goal${query}`);
  },

  setPersonalGoal(rewardId: string | null, kidId?: string) {
    return request<{ goal: import('@kidsapp/shared').PersonalGoal | null }>('/kids/goal', {
      method: 'PUT',
      body: JSON.stringify({ rewardId, kidId }),
    });
  },

  getCosmetics(kidId?: string) {
    const query = kidId ? `?kidId=${kidId}` : '';
    return request<{
      items: import('@kidsapp/shared').CosmeticItem[];
      owned: string[];
      equippedFrame?: string;
      equippedEffect?: string;
      avatar: string;
      points: number;
      rentalAvatar?: string;
    }>(`/kids/cosmetics${query}`);
  },

  buyCosmetic(itemId: string, kidId?: string) {
    return request<{ kid: User; item: import('@kidsapp/shared').CosmeticItem }>(
      `/kids/cosmetics/${itemId}/buy`,
      {
        method: 'POST',
        body: JSON.stringify(kidId ? { kidId } : {}),
      }
    );
  },

  equipCosmetic(itemId: string, kidId?: string) {
    return request<{ kid: User }>(`/kids/cosmetics/${itemId}/equip`, {
      method: 'POST',
      body: JSON.stringify(kidId ? { kidId } : {}),
    });
  },

  getLearningMistakes(kidId: string) {
    return request<{ mistakes: import('@kidsapp/shared').LearningMistakeEntry[] }>(
      `/learning/mistakes?kidId=${kidId}`
    );
  },

  getLearningResults(kidId: string) {
    return request<{ results: import('@kidsapp/shared').LearningAnswerReview[] }>(
      `/learning/results?kidId=${kidId}`
    );
  },
};

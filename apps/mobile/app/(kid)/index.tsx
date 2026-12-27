import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import type {
  DailyStarClaimResult,
  FortuneWheelSpinResult,
  KidChampionRiddle,
  KidDailyLesson,
  KidDailyRiddle,
  KidPlayHub,
  KidProfile,
  KidWordGame,
  PersonalGoal,
  RiddleBoard,
  Task,
} from '@kidsapp/shared';
import { FREE_AVATAR_ID } from '@kidsapp/shared';
import { useAuth } from '../../lib/auth';
import { api } from '../../lib/api';
import { useFocusLoad } from '../../hooks/useFocusLoad';
import { useTheme } from '../../lib/theme-context';
import { c } from '../../lib/i18n';
import { useCelebrateBadges } from '../../lib/badge-celebration';
import { ScreenCacheKey, readScreenCache, writeScreenCache } from '../../lib/screen-cache';
import { consumeAvatarGiftUnlocked, isAvatarGiftPending, subscribeAvatarGift } from '../../lib/avatar-gift';
import { INK } from '../../constants/themes';
import {
  Coin,
  EmptyState,
  GiftBox,
  KidScreen,
  ProgressBar,
  Row,
  SectionTitle,
  Sticker,
  ToyButton,
  Txt,
  formatNum,
} from '../../components/ui';
import { KidSkyHeader } from '../../components/kid/KidSky';
import { PetStage, type PetStageHandle } from '../../components/pet/PetStage';
import { QuestCard } from '../../components/kid/QuestCard';
import { useCompleteTask } from '../../components/kid/CompleteTaskSheet';
import { DailyStar } from '../../components/DailyStar';
import { FortuneWheel } from '../../components/FortuneWheel';
import { DailyRiddle } from '../../components/DailyRiddle';
import { notifyPlayChanged, presentLevelUp, subscribePlayChanged } from '../../lib/play-events';
import { PetCard } from '../../components/play/PetCard';
import { SecretWordCard } from '../../components/play/SecretWord';
import { ChampionCard } from '../../components/play/ChampionCard';
import { BossCard, FamilyNotices, FamilyRiddleCard } from '../../components/play/FamilyCards';
import { DailyLessonCard } from '../../components/play/DailyLesson';
import { AlbumCard, EventBanner, RiddleBoardCard, TodayChallenges, WelcomeQuestCard } from '../../components/play/HomeCards';
import { AvatarGiftModal } from '../../components/AvatarGiftModal';
import { ScreenSkeleton } from '../../components/ScreenSkeleton';

type PlayState = {
  hub: KidPlayHub | null;
  word: KidWordGame | null;
  champion: KidChampionRiddle | null;
  lesson: KidDailyLesson | null;
  riddles: KidDailyRiddle[];
  board: RiddleBoard | null;
};
type HomeCache = { profile: KidProfile; goal: PersonalGoal | null; play?: PlayState };

const EMPTY_PLAY: PlayState = { hub: null, word: null, champion: null, lesson: null, riddles: [], board: null };

/** All of the 2.5 play data for the home; each part fails on its own (older API → empty). */
async function loadPlay(kidId: string): Promise<PlayState> {
  const [hub, word, champion, lesson, riddles, board] = await Promise.all([
    api.getPlayHub(kidId).catch(() => null),
    api.getWordGame(kidId).then((r) => r.game).catch(() => null),
    api.getChampionRiddle(kidId).then((r) => r.champion).catch(() => null),
    api.getDailyLesson(kidId).then((r) => r.lesson).catch(() => null),
    api.getDailyRiddles(kidId).then((r) => r.dailyRiddles).catch(() => [] as KidDailyRiddle[]),
    api.getRiddleBoard(kidId).then((r) => r.board).catch(() => null),
  ]);
  return { hub, word, champion, lesson, riddles, board };
}

function GoalCard({ goal, onShop }: { goal: PersonalGoal | null; onShop: () => void }) {
  const { world } = useTheme();
  if (!goal) {
    return (
      <Sticker onPress={onShop} accessibilityLabel={c.kid.goalPick}>
        <Row gap={12}>
          <GiftBox size={52} color={world.accent} />
          <View style={{ flex: 1 }}>
            <Txt v="title">{c.kid.goalPick}</Txt>
            <Txt v="caption" muted>
              {c.kid.goalPickBody}
            </Txt>
          </View>
        </Row>
      </Sticker>
    );
  }
  const need = Math.max(0, goal.rewardCost - goal.currentPoints);
  return (
    <Sticker onPress={onShop} accessibilityLabel={`${c.kid.goal}: ${goal.rewardTitle}`}>
      <Row gap={12} align="center">
        <View style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: world.accentSoft, borderWidth: 2, borderColor: INK, alignItems: 'center', justifyContent: 'center' }}>
          <Txt size={30} align="center">
            {goal.rewardIcon}
          </Txt>
        </View>
        <View style={{ flex: 1, gap: 6 }}>
          <Txt v="caption" muted>
            {c.kid.goal}
          </Txt>
          <Txt v="title" numberOfLines={1}>
            {goal.rewardTitle}
          </Txt>
          <ProgressBar value={goal.progress / 100} color="#FFC233" />
          <Row gap={4}>
            <Coin size={16} />
            <Txt v="caption" num>
              {need > 0 ? c.kid.goalNeed.replace('{n}', formatNum(need)) : c.kid.goalReady}
            </Txt>
          </Row>
        </View>
      </Row>
    </Sticker>
  );
}

export default function KidHomeScreen() {
  const { user, patchUser, refreshUser } = useAuth();
  const router = useRouter();
  const celebrateBadges = useCelebrateBadges();
  const userId = user?._id;
  const cached = useRef(readScreenCache<HomeCache>(ScreenCacheKey.kidHome)).current;
  const [profile, setProfile] = useState<KidProfile | null>(cached?.profile ?? null);
  const [goal, setGoal] = useState<PersonalGoal | null>(cached?.goal ?? null);
  const [tasks, setTasks] = useState<Task[]>(() => readScreenCache<Task[]>(ScreenCacheKey.kidTasks) ?? []);
  const [play, setPlay] = useState<PlayState>(cached?.play ?? EMPTY_PLAY);
  const patchPlay = useCallback((part: Partial<PlayState>) => setPlay((p) => ({ ...p, ...part })), []);
  const [refreshing, setRefreshing] = useState(false);
  const [giftKey, setGiftKey] = useState(0);
  const [avatarGift, setAvatarGift] = useState(false);
  const petStage = useRef<PetStageHandle>(null);
  const knownLevel = useRef<number | null>(user?.level ?? null);
  const level = user?.level ?? 1;

  // Game moment: any level increase while the kid is in the app gets a celebration (queued
  // with stickers and Piko so two never open at once).
  useEffect(() => {
    if (knownLevel.current != null && level > knownLevel.current) presentLevelUp(level);
    knownLevel.current = level;
  }, [level]);

  useEffect(() => {
    const show = () => {
      if (!isAvatarGiftPending()) return;
      consumeAvatarGiftUnlocked();
      setAvatarGift(true);
    };
    show();
    return subscribeAvatarGift(show);
  }, []);

  const load = useCallback(async () => {
    if (!userId) return;
    const [p, g, t, pl] = await Promise.all([
      api.getKidProfile(userId),
      api.getPersonalGoal().catch(() => ({ goal: null })),
      api.getTasks(userId),
      loadPlay(userId),
    ]);
    setProfile(p.profile);
    setGoal(g.goal);
    setTasks(t.tasks);
    setPlay(pl);
    writeScreenCache(ScreenCacheKey.kidHome, { profile: p.profile, goal: g.goal, play: pl });
    writeScreenCache(ScreenCacheKey.kidTasks, t.tasks);
    patchUser({
      points: p.profile.points,
      level: p.profile.level,
      xp: p.profile.xp,
      streak: p.profile.streak,
      badges: p.profile.badges,
      learningStreak: p.profile.learningStreak,
    });
  }, [userId, patchUser]);

  const ready = useFocusLoad(load, !!userId);

  // A game finished somewhere (a card or a sheet): refresh the play cards and the challenge list.
  useEffect(() => {
    if (!userId) return;
    return subscribePlayChanged(() => {
      void loadPlay(userId).then(setPlay);
    });
  }, [userId]);

  const complete = useCompleteTask((id) =>
    setTasks((prev) => prev.map((t) => (t._id === id ? { ...t, completionStatus: 'pending' as const } : t)))
  );

  const applyPoints = (r: { points: number; level: number; xp: number; streak?: number; newBadges?: { id: string; xpAwarded: number }[] }) => {
    patchUser({ points: r.points, level: r.level, xp: r.xp, ...(r.streak != null ? { streak: r.streak } : {}) });
    setProfile((prev) => (prev ? { ...prev, points: r.points, level: r.level, xp: r.xp, ...(r.streak != null ? { streak: r.streak } : {}) } : prev));
    if (r.newBadges?.length) celebrateBadges(r.newBadges);
  };

  const today = useMemo(() => {
    const daily = tasks.filter((t) => t.recurrence === 'daily');
    const list = daily.length ? daily : tasks;
    const done = list.filter((t) => t.completionStatus !== 'available').length;
    const open = tasks
      .filter((t) => (t.completionStatus ?? 'available') === 'available')
      .sort((a, b) => (a.recurrence === 'daily' ? -1 : 0) - (b.recurrence === 'daily' ? -1 : 0))
      .slice(0, 3);
    return { total: list.length, done, open };
  }, [tasks]);

  const riddleDone = (slot: 'math' | 'language') => play.riddles.some((r) => (r.slot ?? 'math') === slot && r.status !== 'open');
  const riddlesAnswered = (riddleDone('math') ? 1 : 0) + (riddleDone('language') ? 1 : 0);
  const chips = [
    { key: 'word', emoji: '🔐', label: c.play.chipWord, done: !!play.word && play.word.status !== 'open', show: !!play.word },
    { key: 'math', emoji: '🔢', label: c.play.chipMath, done: riddleDone('math'), show: play.riddles.length > 0 },
    { key: 'lang', emoji: '🗣️', label: c.play.chipLang, done: riddleDone('language'), show: play.riddles.length > 0 },
    {
      key: 'champion',
      emoji: '👑',
      label: c.play.chipChampion,
      done: !!play.champion && (play.champion.status === 'won' || play.champion.status === 'missed'),
      locked: play.champion?.status === 'locked',
      show: !!play.champion,
    },
    { key: 'lesson', emoji: '🧠', label: c.play.chipLesson, done: play.lesson?.status === 'done', show: !!play.lesson },
  ].filter((x) => x.show);

  // `world` is missing only when the API is older than the app
  const pet = play.hub?.pet.world ? play.hub.pet : null;
  const family = play.hub?.family ?? null;
  const points = profile?.points ?? user?.points ?? 0;
  const streak = profile?.streak ?? user?.streak ?? 0;
  const xp = profile?.xp ?? user?.xp ?? 0;

  return (
    <KidScreen
      refreshing={refreshing}
      onRefresh={async () => {
        setRefreshing(true);
        try {
          await load();
        } catch {
          // keep showing cached data
        }
        setGiftKey((k) => k + 1);
        setRefreshing(false);
      }}
      sky={
        <View>
          <KidSkyHeader
            points={points}
            streak={streak}
            xp={xp}
            line={user?.heroLine}
            onAvatar={() => router.push('/(kid)/avatar-shop')}
          />
          {/* wait for the pet, so the kid's own character is the first thing on the island */}
          {pet || ready ? <PetStage ref={petStage} pet={pet} height={230} /> : <View style={{ height: 230 }} />}
        </View>
      }
      overlay={
        userId ? (
          <>
            <DailyStar
              key={`star-${giftKey}`}
              kidId={userId}
              onClaimed={(r: DailyStarClaimResult) => {
                applyPoints(r);
                notifyPlayChanged();
              }}
            />
            <FortuneWheel
              key={`wheel-${giftKey}`}
              kidId={userId}
              onWon={(r: FortuneWheelSpinResult) => {
                applyPoints(r);
                notifyPlayChanged();
              }}
            />
            {complete.ui}
            <AvatarGiftModal
              visible={avatarGift}
              onSkip={() => setAvatarGift(false)}
              onUse={async () => {
                try {
                  const res = await api.equipCosmetic(FREE_AVATAR_ID);
                  patchUser(res.kid);
                } catch {
                  await refreshUser();
                }
                setAvatarGift(false);
              }}
            />
          </>
        ) : null
      }
    >
      {play.hub?.event ? <EventBanner event={play.hub.event} /> : null}

      {userId && play.hub?.quest ? (
        <WelcomeQuestCard kidId={userId} quest={play.hub.quest} onQuest={(quest) => patchPlay({ hub: play.hub ? { ...play.hub, quest } : null })} onPoints={applyPoints} />
      ) : null}

      {userId && pet ? (
        <PetCard
          kidId={userId}
          pet={pet}
          onFed={() => petStage.current?.feed()}
          onEnter={() => router.push('/(kid)/piko')}
          points={points}
          onChange={(pet, result) => {
            patchPlay({ hub: play.hub ? { ...play.hub, pet } : null });
            if (result?.points != null && result.level != null && result.xp != null) applyPoints({ points: result.points, level: result.level, xp: result.xp });
          }}
        />
      ) : null}

      {userId && family ? (
        <>
          <FamilyNotices family={family} onDuels={() => router.push('/(kid)/piko')} onTrades={() => router.push('/(kid)/album')} />
          {family.riddles.map((r) => (
            <FamilyRiddleCard
              key={r.id}
              kidId={userId}
              riddle={r}
              onRiddle={(next) =>
                setPlay((p) =>
                  p.hub?.family ? { ...p, hub: { ...p.hub, family: { ...p.hub.family, riddles: p.hub.family.riddles.map((x) => (x.id === next.id ? next : x)) } } } : p
                )
              }
              onWon={applyPoints}
            />
          ))}
          {family.boss ? <BossCard boss={family.boss} onOpen={() => router.push('/(kid)/boss')} /> : null}
        </>
      ) : null}

      <SectionTitle
        title={c.kid.today}
        action={tasks.length ? c.kid.allTasks : undefined}
        onAction={() => router.push('/(kid)/tasks')}
      />
      {!ready && !tasks.length && !cached ? (
        <ScreenSkeleton cards={2} />
      ) : tasks.length === 0 ? (
        <Sticker>
          <EmptyState title={c.kid.noTasks} body={c.kid.noTasksBody} mood="sleepy" />
        </Sticker>
      ) : (
        <>
          <Sticker pad={14}>
            <View style={{ gap: 8 }}>
              <Row justify="between">
                <Txt v="title">{today.open.length === 0 ? c.kid.todayDone : c.kid.todayProgress.replace('{done}', String(today.done)).replace('{total}', String(today.total))}</Txt>
                <Txt v="h2" num>
                  {today.total ? Math.round((today.done / today.total) * 100) : 0}%
                </Txt>
              </Row>
              <ProgressBar value={today.total ? today.done / today.total : 0} color="#1DBF7F" />
            </View>
          </Sticker>
          {today.open.map((task) => (
            <QuestCard key={task._id} task={task} compact onComplete={complete.start} busy={complete.busyId === task._id} />
          ))}
        </>
      )}

      {userId ? (
        <View style={{ gap: 14, marginTop: 4 }}>
          {chips.length ? <TodayChallenges chips={chips} /> : null}
          <SecretWordCard kidId={userId} game={play.word} onGame={(word) => patchPlay({ word })} onWon={(r) => applyPoints(r)} />
          <DailyRiddle kidId={userId} slot="math" onWon={(r) => applyPoints(r)} />
          <DailyRiddle kidId={userId} slot="language" onWon={(r) => applyPoints(r)} />
          <ChampionCard
            kidId={userId}
            champion={play.champion}
            riddlesAnswered={riddlesAnswered}
            onChampion={(champion) => patchPlay({ champion })}
            onWon={(r) => applyPoints(r)}
          />
          <DailyLessonCard kidId={userId} lesson={play.lesson} onLesson={(lesson) => patchPlay({ lesson })} onWon={(r) => applyPoints(r)} />
          <RiddleBoardCard board={play.board} meId={userId} />
        </View>
      ) : null}

      <SectionTitle title={c.kid.goal} />
      <GoalCard goal={goal} onShop={() => router.push('/(kid)/shop')} />

      {play.hub ? (
        <AlbumCard owned={play.hub.album.owned} total={play.hub.album.total} onOpen={() => router.push('/(kid)/album')} />
      ) : null}

      {tasks.length > 3 ? (
        <ToyButton title={c.kid.allTasks} variant="secondary" full icon="tasks" onPress={() => router.push('/(kid)/tasks')} />
      ) : null}
    </KidScreen>
  );
}

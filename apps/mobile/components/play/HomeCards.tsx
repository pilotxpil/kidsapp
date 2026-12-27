import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import type { KidWelcomeQuest, RiddleBoard, WelcomeQuestClaimResult } from '@kidsapp/shared';
import { GOLD, INK, MINT, WHITE } from '../../constants/themes';
import { api } from '../../lib/api';
import { c } from '../../lib/i18n';
import { useTheme } from '../../lib/theme-context';
import { haptic } from '../../lib/haptics';
import { playSfx } from '../../lib/sfx';
import { presentWinExtras } from '../../lib/play-events';
import { GleamCard } from '../animations/CardGleam';
import { KidAvatar } from '../KidAvatar';
import { RewardBurst } from '../kid/RewardBurst';
import { Coin, CrownToy, Flame, GiftBox, LockToy, ProgressBar, Row, Sticker, ToyButton, Txt, toast } from '../ui';

// ------------------------------------------------------------------ today's challenges

export interface ChallengeChip {
  key: string;
  emoji: string;
  label: string;
  done: boolean;
  locked?: boolean;
  onPress?: () => void;
}

/** One glance: which of today's games are done. */
export function TodayChallenges({ chips }: { chips: ChallengeChip[] }) {
  const { world } = useTheme();
  const done = chips.filter((x) => x.done).length;
  const all = done === chips.length && chips.length > 0;
  return (
    <Sticker pad={14} color={all ? '#E6FAF1' : WHITE}>
      <Row justify="between" align="center" style={{ marginBottom: 10 }}>
        <Txt v="title">{all ? c.play.challengesAll : c.play.challenges}</Txt>
        <Txt v="h2" num color={all ? MINT : world.accentDark}>
          {done}/{chips.length}
        </Txt>
      </Row>
      <Row justify="between">
        {chips.map((chip) => (
          <Pressable
            key={chip.key}
            onPress={chip.onPress}
            disabled={!chip.onPress}
            accessibilityRole="button"
            accessibilityLabel={chip.label}
            style={{ alignItems: 'center', gap: 4, flex: 1 }}
          >
            <View
              style={[
                styles.chip,
                {
                  backgroundColor: chip.done ? MINT : chip.locked ? '#EFEDF7' : world.accentSoft,
                  borderColor: chip.locked ? '#CFC9E6' : INK,
                },
              ]}
            >
              <Txt size={22} style={{ opacity: chip.locked ? 0.45 : 1 }}>
                {chip.emoji}
              </Txt>
              {chip.done ? (
                <View style={styles.check}>
                  <Txt v="tiny" color={WHITE}>
                    ✓
                  </Txt>
                </View>
              ) : null}
            </View>
            <Txt v="tiny" align="center" muted={!chip.done} numberOfLines={1}>
              {chip.label}
            </Txt>
          </Pressable>
        ))}
      </Row>
    </Sticker>
  );
}

// ------------------------------------------------------------------ riddle board

/** This week's family riddle podium, or a solo streak card for an only child. */
export function RiddleBoardCard({ board, meId }: { board: RiddleBoard | null; meId: string }) {
  const { world } = useTheme();
  if (!board || !board.kids.length) return null;
  const me = board.kids.find((k) => k.kidId === meId);
  if (!me) return null;

  const streakRow = (
    <Row gap={6} style={{ marginTop: 10 }}>
      <Flame size={22} dim={me.streak === 0} />
      <Txt v="strong">
        {me.streak === 0 ? c.play.boardStreakNone : me.streak === 1 ? c.play.boardStreakOne : c.play.boardStreak.replace('{n}', String(me.streak))}
      </Txt>
      <Txt v="caption" muted>
        · {c.play.boardBest.replace('{n}', String(me.bestStreak))}
      </Txt>
    </Row>
  );

  if (board.kids.length === 1) {
    return (
      <Sticker pad={14}>
        <Row gap={10}>
          <CrownToy size={34} />
          <View style={{ flex: 1 }}>
            <Txt v="title">{c.play.boardTitle}</Txt>
            <Txt v="caption" muted>
              {c.play.boardSolo.replace('{n}', String(me.solved))}
            </Txt>
          </View>
        </Row>
        {streakRow}
      </Sticker>
    );
  }

  const ranked = board.kids;
  const leader = ranked[0]!;
  const myRank = ranked.findIndex((k) => k.kidId === meId);
  const tieTop = ranked.length > 1 && ranked[0]!.solved === ranked[1]!.solved;
  const above = myRank > 0 ? ranked[myRank - 1]! : null;
  const chase = tieTop && myRank <= 1
    ? c.play.boardTie
    : myRank === 0
      ? c.play.boardLead
      : c.play.boardChase.replace('{n}', String(above!.solved - me.solved + 1)).replace('{name}', above!.displayName);

  // Podium order on screen (RTL row): 2nd, 1st, 3rd — the winner in the middle.
  const podium = [ranked[1], ranked[0], ranked[2]].filter(Boolean) as typeof ranked;
  const heights: Record<string, number> = { [leader.kidId]: 70 };
  if (ranked[1]) heights[ranked[1].kidId] = 50;
  if (ranked[2]) heights[ranked[2].kidId] = 36;

  return (
    <Sticker pad={14}>
      <Row justify="between" align="center">
        <View>
          <Txt v="title">{c.play.boardTitle}</Txt>
          <Txt v="caption" muted>
            {c.play.boardSub}
          </Txt>
        </View>
        <CrownToy size={30} />
      </Row>
      <Row justify="center" align="flex-end" gap={10} style={{ marginTop: 12 }}>
        {podium.map((k) => {
          const first = k.kidId === leader.kidId && !tieTop;
          const isMe = k.kidId === meId;
          return (
            <View key={k.kidId} style={{ alignItems: 'center', width: 86 }}>
              {first ? <CrownToy size={26} /> : <View style={{ height: 26 }} />}
              <View style={[styles.avatarRing, { borderColor: isMe ? world.accent : INK }]}>
                <KidAvatar avatar={k.avatar} size={50} />
              </View>
              <Txt v="caption" numberOfLines={1} style={{ marginTop: 4 }}>
                {k.displayName}
              </Txt>
              <View style={[styles.step, { height: heights[k.kidId] ?? 30, backgroundColor: first ? GOLD : isMe ? world.accentSoft : '#EDEAF8' }]}>
                <Txt v="h2" num align="center">
                  {k.solved}
                </Txt>
              </View>
            </View>
          );
        })}
      </Row>
      <Txt v="strong" align="center" style={{ marginTop: 10 }}>
        {chase}
      </Txt>
      {streakRow}
    </Sticker>
  );
}

// ------------------------------------------------------------------ album entry

export function AlbumCard({ owned, total, onOpen }: { owned: number; total: number; onOpen: () => void }) {
  return (
    <Sticker onPress={onOpen} accessibilityLabel={c.play.albumTitle} pad={14} color="#FFF7E8">
      <Row gap={12} align="center">
        <View style={styles.albumIcon}>
          <Txt size={30}>📒</Txt>
        </View>
        <View style={{ flex: 1, gap: 6 }}>
          <Row justify="between">
            <Txt v="title">{c.play.albumTitle}</Txt>
            <Txt v="caption" num muted>
              {c.play.albumSub.replace('{owned}', String(owned)).replace('{total}', String(total))}
            </Txt>
          </Row>
          <ProgressBar value={total ? owned / total : 0} color="#FF8A3D" height={12} />
          <Txt v="tiny" muted>
            {c.play.albumHow}
          </Txt>
        </View>
      </Row>
    </Sticker>
  );
}

// ------------------------------------------------------------------ holiday banners

function Flicker({ delay }: { delay: number }) {
  const s = useSharedValue(1);
  useEffect(() => {
    s.value = withDelay(
      delay,
      withRepeat(withSequence(withTiming(1.18, { duration: 260, easing: Easing.inOut(Easing.quad) }), withTiming(0.92, { duration: 300 })), -1, true, undefined, ReduceMotion.System)
    );
  }, [s, delay]);
  const style = useAnimatedStyle(() => ({ transform: [{ scaleY: s.value }] }));
  return (
    <Animated.View style={[{ width: 10, height: 16, alignItems: 'center' }, style]}>
      <Svg width={10} height={16} viewBox="0 0 10 16">
        <Path d="M5 0 C9 6 9 10 5 16 C1 10 1 6 5 0 Z" fill="#FF9F1C" stroke={INK} strokeWidth={1.2} />
        <Path d="M5 6 C7 9 7 11 5 14 C3 11 3 9 5 6 Z" fill="#FFE066" />
      </Svg>
    </Animated.View>
  );
}

/** Nine candle menorah; `lit` candles burn (from the right, like the blessing order), plus the shamash. */
function Menorah({ lit }: { lit: number }) {
  // Physical left → right: candles 8..5, shamash, 4..1 (the first night's candle is on the right).
  const slots = [8, 7, 6, 5, 0, 4, 3, 2, 1];
  return (
    <View style={{ alignItems: 'center' }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4, direction: 'ltr' }}>
        {slots.map((n, i) => {
          const isShamash = n === 0;
          const on = isShamash || n <= lit;
          return (
            <View key={i} style={{ alignItems: 'center', marginBottom: isShamash ? 10 : 0 }}>
              {on ? <Flicker delay={i * 90} /> : <View style={{ height: 16 }} />}
              <View style={{ width: 8, height: 22, borderRadius: 3, backgroundColor: on ? '#FFFFFF' : '#C9D7FF', borderWidth: 1.5, borderColor: INK }} />
            </View>
          );
        })}
      </View>
      <Svg width={150} height={30} viewBox="0 0 150 30">
        <Rect x={6} y={0} width={138} height={7} rx={3} fill="#FFD23F" stroke={INK} strokeWidth={2} />
        <Rect x={70} y={7} width={10} height={16} fill="#FFD23F" stroke={INK} strokeWidth={2} />
        <Rect x={50} y={22} width={50} height={7} rx={3} fill="#FFD23F" stroke={INK} strokeWidth={2} />
      </Svg>
    </View>
  );
}

const HOLIDAYS: Record<string, { emoji: string; title: string; sub: string; colors: [string, string, string]; border: string; glow: string }> = {
  tubishvat: { emoji: '🌳', title: c.play.eventTubishvat, sub: c.play.eventTubishvatSub, colors: ['#DDF8D8', '#4FBF6A', '#1F7A44'], border: '#BFF0C4', glow: '#7BE08C' },
  purim: { emoji: '🎭', title: c.play.eventPurim, sub: c.play.eventPurimSub, colors: ['#FFE0F0', '#FF6FB5', '#8A35D6'], border: '#FFC7E3', glow: '#FF9BD0' },
};

export function EventBanner({ event }: { event: { id: string; title: string; day: number; days: number } | undefined }) {
  const holiday = event ? HOLIDAYS[event.id] : undefined;
  if (holiday) {
    return (
      <GleamCard colors={holiday.colors} border={holiday.border} glow={holiday.glow} radius={24}>
        <Row gap={12} align="center">
          <Txt size={52} style={{ lineHeight: 64 }}>
            {holiday.emoji}
          </Txt>
          <View style={{ flex: 1 }}>
            <Txt v="h1" color={WHITE}>
              {holiday.title}
            </Txt>
            <Txt v="strong" color={WHITE}>
              {holiday.sub}
            </Txt>
          </View>
        </Row>
      </GleamCard>
    );
  }
  if (!event || event.id !== 'hanukkah') return null;
  const night = Math.min(8, Math.max(1, event.day));
  return (
    <GleamCard colors={['#DDE8FF', '#5B8CFF', '#2346C8']} border="#BFD3FF" glow="#7FA6FF" radius={24}>
      <Row gap={12} align="center">
        <Menorah lit={night} />
        <View style={{ flex: 1 }}>
          <Txt v="h1" color={WHITE}>
            {c.play.eventHanukkah}
          </Txt>
          <Txt v="strong" color={WHITE}>
            {c.play.eventNight.replace('{n}', String(night))}
          </Txt>
        </View>
      </Row>
    </GleamCard>
  );
}

// ------------------------------------------------------------------ first-week quest

export function WelcomeQuestCard({
  kidId,
  quest,
  onQuest,
  onPoints,
}: {
  kidId: string;
  quest: KidWelcomeQuest | null;
  onQuest: (q: KidWelcomeQuest | null) => void;
  onPoints: (r: { points: number; level: number; xp: number }) => void;
}) {
  const { world } = useTheme();
  const [busy, setBusy] = useState<string | null>(null);
  const [chestOpen, setChestOpen] = useState<WelcomeQuestClaimResult | null>(null);
  if (!quest && !chestOpen) return null;

  const claim = async (step: string) => {
    if (busy) return;
    setBusy(step);
    try {
      const res = step === 'chest' ? await api.openQuestChest(kidId) : await api.claimQuestStep(kidId, step);
      onPoints(res);
      playSfx('coin');
      haptic.success();
      if (step === 'chest') setChestOpen(res);
      else toast(`+${res.pointsAwarded} 🪙`);
      onQuest(res.quest);
    } catch (err) {
      playSfx('error');
      toast(err instanceof Error ? err.message : 'משהו השתבש', 'error');
    } finally {
      setBusy(null);
    }
  };

  const chestBurst = (
    <RewardBurst
      visible={!!chestOpen}
      title={c.play.questChestTitle}
      body={c.play.questChestBody2.replace('{n}', String(chestOpen?.pointsAwarded ?? 0))}
      coins={chestOpen?.pointsAwarded}
      onClose={() => {
        const drop = chestOpen?.sticker;
        setChestOpen(null);
        if (drop) setTimeout(() => presentWinExtras({ sticker: drop }), 300);
      }}
    />
  );
  if (!quest) return chestBurst;

  const open = quest.steps.filter((s) => s.state === 'ready' || s.state === 'todo');
  const nextLocked = quest.steps.find((s) => s.state === 'locked');
  const claimedCount = quest.steps.filter((s) => s.state === 'claimed').length;

  return (
    <>
      <GleamCard colors={['#FFF4D6', '#FFB347', '#FF6A3D']} border="#FFD9A0" glow="#FFB347" radius={24}>
        <Row justify="between" align="center">
          <View style={{ flex: 1 }}>
            <Txt v="h2" color={INK}>
              {c.play.questTitle} 🗺️
            </Txt>
            <Txt v="caption" color={INK}>
              {c.play.questSub.replace('{day}', String(Math.min(7, quest.day)))}
            </Txt>
          </View>
          <Txt v="h2" num color={INK}>
            {claimedCount}/7
          </Txt>
        </Row>

        {/* The trail: 7 stops and the chest. */}
        <Row gap={4} align="center" style={{ marginVertical: 12 }}>
          {quest.steps.map((s) => (
            <View
              key={s.id}
              style={[
                styles.stop,
                {
                  backgroundColor: s.state === 'claimed' ? MINT : s.state === 'ready' ? GOLD : s.state === 'locked' ? 'rgba(255,255,255,0.45)' : WHITE,
                  borderColor: s.state === 'locked' ? 'rgba(36,21,71,0.35)' : INK,
                },
              ]}
            >
              <Txt size={15} style={{ opacity: s.state === 'locked' ? 0.4 : 1 }}>
                {s.state === 'claimed' ? '✓' : s.emoji}
              </Txt>
            </View>
          ))}
          <View style={[styles.stop, { width: 38, height: 38, backgroundColor: quest.chest === 'ready' ? GOLD : WHITE }]}>
            {quest.chest === 'locked' ? <LockToy size={20} /> : <GiftBox size={24} />}
          </View>
        </Row>

        <View style={{ gap: 8 }}>
          {open.map((s) => (
            <Row key={s.id} gap={10} style={styles.stepRow}>
              <Txt size={24}>{s.emoji}</Txt>
              <View style={{ flex: 1 }}>
                <Txt v="title">{s.title}</Txt>
                <Txt v="caption" muted>
                  {s.body}
                </Txt>
              </View>
              {s.state === 'ready' ? (
                <ToyButton title={c.play.questClaim.replace('{n}', String(s.coins))} size="sm" variant="gold" lead={<Coin size={14} />} loading={busy === s.id} onPress={() => claim(s.id)} sound={false} />
              ) : (
                <View style={[styles.todo, { backgroundColor: world.accentSoft }]}>
                  <Txt v="tiny" color={world.accentDark}>
                    {c.play.questTodo}
                  </Txt>
                </View>
              )}
            </Row>
          ))}
          {quest.chest === 'ready' ? (
            <ToyButton title={c.play.questChestOpen} variant="gold" full lead={<GiftBox size={20} />} loading={busy === 'chest'} onPress={() => claim('chest')} sound={false} />
          ) : !open.length && nextLocked ? (
            <Txt v="caption" color={INK} align="center">
              🔒 {nextLocked.title} ·{' '}
              {nextLocked.unlocksInDays === 1 ? c.play.questLockedTomorrow : c.play.questLockedIn.replace('{n}', String(nextLocked.unlocksInDays ?? 1))}
            </Txt>
          ) : null}
        </View>
      </GleamCard>
      {chestBurst}
    </>
  );
}

const styles = StyleSheet.create({
  chip: { width: 48, height: 48, borderRadius: 16, borderWidth: 2.5, alignItems: 'center', justifyContent: 'center' },
  check: {
    position: 'absolute',
    bottom: -6,
    left: -6,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: WHITE,
  },
  avatarRing: { borderWidth: 3, borderRadius: 16, padding: 2, backgroundColor: WHITE },
  step: {
    width: 74,
    marginTop: 6,
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    borderWidth: 2.5,
    borderBottomWidth: 0,
    borderColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  albumIcon: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: '#FFE1B8',
    borderWidth: 2.5,
    borderColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stop: { width: 30, height: 30, borderRadius: 15, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  stepRow: {
    backgroundColor: 'rgba(255,255,255,0.85)',
    borderRadius: 16,
    borderWidth: 2,
    borderColor: INK,
    padding: 10,
  },
  todo: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, borderWidth: 2, borderColor: INK },
});

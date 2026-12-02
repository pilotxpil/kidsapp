import React, { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import type { KidChampionRiddle } from '@kidsapp/shared';
import { INK, WHITE } from '../../constants/themes';
import { api } from '../../lib/api';
import { c } from '../../lib/i18n';
import { ltrMath } from '../../lib/bidi';
import { haptic } from '../../lib/haptics';
import { playSfx } from '../../lib/sfx';
import { notifyPlayChanged, presentWinExtras } from '../../lib/play-events';
import { TEXT_START } from '../../lib/dir';
import { F } from '../../lib/fonts';
import { GleamCard } from '../animations/CardGleam';
import { RiddleVisualView } from '../DailyRiddle';
import { SpeakButton } from './SpeakButton';
import { CrownToy, LockToy, Row, ToyButton, Txt, toast } from '../ui';

const LOOK = {
  colors: ['#FFF1C1', '#B98CFF', '#5B2BD8'] as const,
  border: '#E3D2FF',
  glow: '#B98CFF',
  title: '#1E0B4A',
  body: '#2E1670',
};

type Points = { points: number; level: number; xp: number; newBadges?: { id: string; xpAwarded: number }[] };

/** The champion riddle: locked until both daily riddles are answered, then a typed answer, 3 tries. */
export function ChampionCard({
  kidId,
  champion,
  riddlesAnswered,
  onChampion,
  onWon,
}: {
  kidId: string;
  champion: KidChampionRiddle | null;
  /** How many of today's two riddles were answered (for the locked state). */
  riddlesAnswered: number;
  onChampion: (c: KidChampionRiddle) => void;
  onWon: (r: Points) => void;
}) {
  const [guess, setGuess] = useState('');
  const [busy, setBusy] = useState(false);
  const shake = useSharedValue(0);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));
  if (!champion) return null;

  const locked = champion.status === 'locked';
  const left = champion.maxAttempts - champion.attempts;

  const send = async () => {
    if (busy || !guess.trim()) return;
    setBusy(true);
    try {
      const res = await api.guessChampionRiddle(kidId, guess.trim());
      onChampion(res.champion);
      notifyPlayChanged();
      if (res.correct) {
        playSfx('cheer');
        haptic.success();
        setGuess('');
        if (res.points != null && res.level != null && res.xp != null) onWon({ points: res.points, level: res.level, xp: res.xp, newBadges: res.newBadges });
        presentWinExtras(res);
      } else {
        playSfx('error');
        haptic.error();
        shake.value = withSequence(withTiming(-10, { duration: 50 }), withTiming(10, { duration: 50 }), withTiming(-6, { duration: 50 }), withTiming(0, { duration: 50 }));
        setGuess('');
      }
    } catch (err) {
      playSfx('error');
      toast(err instanceof Error ? err.message : 'משהו השתבש', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <GleamCard colors={LOOK.colors} border={LOOK.border} glow={LOOK.glow} radius={24}>
      <Row gap={10} align="center">
        <View style={styles.badge}>{locked ? <LockToy size={34} /> : <CrownToy size={36} />}</View>
        <View style={{ flex: 1 }}>
          <Txt v="h2" color={LOOK.title}>
            {c.play.champTitle}
          </Txt>
          <Txt v="caption" color={LOOK.body}>
            {locked
              ? c.play.champLocked
              : champion.status === 'won'
                ? c.play.champWon.replace('{n}', String(champion.points))
                : champion.status === 'missed'
                  ? c.play.champMissed
                  : c.play.champOpen.replace('{n}', String(champion.points))}
          </Txt>
        </View>
      </Row>

      {locked ? (
        <Row gap={8} style={{ marginTop: 12 }}>
          {[0, 1].map((i) => (
            <View key={i} style={[styles.step, { backgroundColor: i < riddlesAnswered ? '#1DBF7F' : 'rgba(255,255,255,0.6)' }]}>
              <Txt v="caption" color={i < riddlesAnswered ? WHITE : LOOK.title} align="center">
                {i < riddlesAnswered ? '✓ ' : ''}
                {i === 0 ? c.play.chipMath : c.play.chipLang}
              </Txt>
            </View>
          ))}
        </Row>
      ) : (
        <View style={{ marginTop: 12, gap: 10 }}>
          <View style={styles.paper}>
            <View style={{ alignItems: 'flex-end' }}>
              <SpeakButton text={[champion.prompt ?? '', champion.extra ?? ''].join('. ')} size={34} />
            </View>
            <Txt v="title" color={LOOK.title}>
              {ltrMath(champion.prompt ?? '')}
            </Txt>
            {champion.extra ? (
              <Txt v="h2" color={LOOK.title} align="center" style={{ marginTop: 6 }}>
                {ltrMath(champion.extra)}
              </Txt>
            ) : null}
            {champion.visual ? <RiddleVisualView visual={champion.visual} /> : null}
          </View>

          {champion.hint && champion.status === 'open' ? (
            <Txt v="caption" color={LOOK.body}>
              💡 {c.play.champHint}: {champion.hint}
            </Txt>
          ) : null}

          {champion.status === 'open' ? (
            <Animated.View style={[{ gap: 8 }, shakeStyle]}>
              <Row gap={6}>
                {Array.from({ length: champion.maxAttempts }, (_, i) => (
                  <View key={i} style={[styles.dot, { backgroundColor: i < left ? '#FFD23F' : 'rgba(30,11,74,0.25)' }]} />
                ))}
                <Txt v="tiny" color={LOOK.body}>
                  {champion.attempts > 0 ? c.play.champWrong.replace('{n}', String(left)) : c.play.champTries.replace('{n}', String(champion.maxAttempts))}
                </Txt>
              </Row>
              <TextInput
                value={guess}
                onChangeText={setGuess}
                placeholder={c.play.champPlaceholder}
                placeholderTextColor="rgba(30,11,74,0.45)"
                style={[styles.input, { textAlign: TEXT_START }]}
                onSubmitEditing={send}
                returnKeyType="send"
                maxLength={40}
              />
              <ToyButton title={c.play.champSend} variant="gold" full onPress={send} loading={busy} disabled={!guess.trim()} />
            </Animated.View>
          ) : (
            <View style={styles.paper}>
              <Txt v="tiny" color={LOOK.body}>
                {c.play.champAnswer}
              </Txt>
              <Txt v="h2" color={LOOK.title}>
                {ltrMath(champion.answer ?? '')}
              </Txt>
              {champion.why ? (
                <Txt v="caption" color={LOOK.body} style={{ marginTop: 4 }}>
                  {c.play.champWhy} {ltrMath(champion.why)}
                </Txt>
              ) : null}
            </View>
          )}
        </View>
      )}
    </GleamCard>
  );
}

const styles = StyleSheet.create({
  badge: {
    width: 58,
    height: 58,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.75)',
    borderWidth: 2.5,
    borderColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  step: { flex: 1, borderRadius: 12, borderWidth: 2, borderColor: INK, paddingVertical: 6 },
  paper: { backgroundColor: 'rgba(255,255,255,0.78)', borderRadius: 16, borderWidth: 2, borderColor: 'rgba(30,11,74,0.25)', padding: 12 },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: INK },
  input: {
    backgroundColor: WHITE,
    borderRadius: 14,
    borderWidth: 2.5,
    borderColor: INK,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 18,
    fontFamily: F.semibold,
    color: INK,
  },
});

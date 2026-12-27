import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, TextInput, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { BOSS_BY_ID, type FamilyBoss, type KidFamilyRiddle, type PlayHubFamily } from '@kidsapp/shared';
import { CORAL, INK, WHITE } from '../../constants/themes';
import { api } from '../../lib/api';
import { ltrMath } from '../../lib/bidi';
import { TEXT_START } from '../../lib/dir';
import { F } from '../../lib/fonts';
import { haptic } from '../../lib/haptics';
import { c } from '../../lib/i18n';
import { BOSS_IMAGE } from '../../lib/pet-images';
import { notifyPlayChanged, presentWinExtras } from '../../lib/play-events';
import { playSfx } from '../../lib/sfx';
import { Coin, GiftBox, ProgressBar, Row, Sticker, ToyButton, Txt, formatNum, toast } from '../ui';
import { SpeakButton } from './SpeakButton';

/** Races and swaps that are waiting for this kid. */
export function FamilyNotices({ family, onDuels, onTrades }: { family: PlayHubFamily; onDuels: () => void; onTrades: () => void }) {
  const rows = [
    ...(family.duelsWaiting ? [{ key: 'duel', emoji: '⚔️', text: c.fam.noticeDuel.replace('{name}', family.duelFrom ?? ''), cta: c.fam.duelAccept, go: onDuels }] : []),
    ...(family.duelResults ? [{ key: 'result', emoji: '🏁', text: c.fam.noticeResult, cta: c.fam.look, go: onDuels }] : []),
    ...(family.tradesWaiting
      ? [{ key: 'trade', emoji: '🔄', text: family.tradesWaiting === 1 ? c.fam.noticeTrade : c.fam.noticeTrades.replace('{n}', String(family.tradesWaiting)), cta: c.fam.look, go: onTrades }]
      : []),
  ];
  if (!rows.length) return null;
  return (
    <Sticker pad={12} color="#FFE9D6">
      <View style={{ gap: 10 }}>
        {rows.map((r) => (
          <Row key={r.key} gap={10}>
            <Txt size={28}>{r.emoji}</Txt>
            <Txt v="title" style={{ flex: 1 }}>
              {r.text}
            </Txt>
            <ToyButton size="sm" variant="gold" title={r.cta} onPress={r.go} style={{ alignSelf: 'center' }} />
          </Row>
        ))}
      </View>
    </Sticker>
  );
}

/** The boss at a glance: what is left of it, or the treasure. */
export function BossCard({ boss, onOpen }: { boss: FamilyBoss; onOpen: () => void }) {
  const def = BOSS_BY_ID[boss.boss];
  if (!def) return null;
  const left = Math.max(0, boss.hp - boss.damage);
  return (
    <Sticker onPress={onOpen} accessibilityLabel={c.fam.boss} pad={14} color={boss.treasure ? '#FFF4CC' : '#F1ECFF'}>
      <Row gap={12}>
        <Image source={BOSS_IMAGE[boss.boss]} style={{ width: 84, height: 84, opacity: boss.beaten ? 0.55 : 1 }} resizeMode="contain" />
        <View style={{ flex: 1, gap: 5 }}>
          <Txt v="tiny" muted num>
            {c.fam.boss} · {boss.daysLeft === 1 ? c.fam.bossLastDay : c.fam.bossDays.replace('{n}', String(boss.daysLeft))}
          </Txt>
          <Txt v="title">{(boss.beaten ? c.fam.bossBeaten : c.fam.bossHome).replace('{name}', def.name)}</Txt>
          <ProgressBar value={left / boss.hp} color={CORAL} height={14} />
          <Txt v="caption" num color={boss.treasure ? '#B25E00' : undefined} muted={!boss.treasure}>
            {boss.treasure
              ? boss.treasure.week === boss.week
                ? `🎁 ${c.fam.bossTreasure}`
                : `🎁 ${c.fam.bossTreasureOld}`
              : boss.beaten
                ? boss.claimed
                  ? c.fam.bossTreasureDone
                  : c.fam.bossTreasureHelp
                : c.fam.bossHp.replace('{n}', formatNum(left))}
          </Txt>
        </View>
        {boss.treasure ? <GiftBox size={38} /> : null}
      </Row>
    </Sticker>
  );
}

type Points = { points: number; level: number; xp: number; newBadges?: { id: string; xpAwarded: number }[] };

/** A riddle from mum or dad: choices, or a typed answer with a few tries. */
export function FamilyRiddleCard({ kidId, riddle, onRiddle, onWon }: { kidId: string; riddle: KidFamilyRiddle; onRiddle: (r: KidFamilyRiddle) => void; onWon: (r: Points) => void }) {
  const [guess, setGuess] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const shake = useSharedValue(0);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));
  const left = riddle.maxAttempts - riddle.attempts;

  const send = async (value: string) => {
    if (busy || !value.trim()) return;
    setBusy(value);
    try {
      const res = await api.guessFamilyRiddle(kidId, riddle.id, value.trim());
      onRiddle(res.riddle);
      setGuess('');
      if (res.correct) {
        playSfx('cheer');
        haptic.success();
        if (res.points != null && res.level != null && res.xp != null) onWon({ points: res.points, level: res.level, xp: res.xp, newBadges: res.newBadges });
        presentWinExtras(res);
        notifyPlayChanged();
      } else {
        playSfx('error');
        haptic.error();
        shake.value = withSequence(withTiming(-10, { duration: 50 }), withTiming(10, { duration: 50 }), withTiming(-6, { duration: 50 }), withTiming(0, { duration: 50 }));
      }
    } catch (err) {
      playSfx('error');
      toast(err instanceof Error ? err.message : 'משהו השתבש', 'error');
    } finally {
      setBusy(null);
    }
  };

  const open = riddle.status === 'open';
  return (
    <Sticker pad={14} color={riddle.status === 'won' ? '#E6FAF1' : '#FFEAF3'}>
      <View style={{ gap: 10 }}>
        <Row gap={10}>
          <Txt size={32}>💌</Txt>
          <View style={{ flex: 1 }}>
            <Txt v="h2">{c.fam.riddleFrom.replace('{name}', riddle.from)}</Txt>
            <Row gap={4}>
              {open && riddle.points ? <Coin size={15} /> : null}
              <Txt v="caption" muted num>
                {riddle.status === 'won'
                  ? riddle.points
                    ? c.fam.riddleWonCoins.replace('{n}', String(riddle.points))
                    : c.fam.riddleWon.replace('{name}', riddle.from)
                  : riddle.status === 'missed'
                    ? c.fam.riddleMissed
                    : riddle.points
                      ? c.fam.riddlePrize.replace('{n}', String(riddle.points))
                      : c.fam.riddleLove}
              </Txt>
            </Row>
          </View>
          <SpeakButton text={[riddle.prompt, ...riddle.choices].join('. ')} size={34} />
        </Row>
        <Txt v="title">{ltrMath(riddle.prompt)}</Txt>
        {!open ? (
          <Txt v="body" num>
            {c.play.champAnswer} <Txt v="title">{ltrMath(riddle.answer ?? '')}</Txt>
          </Txt>
        ) : riddle.choices.length ? (
          <View style={{ gap: 8 }}>
            {riddle.choices.map((ch) => (
              <Pressable
                key={ch}
                disabled={!!busy}
                onPress={() => send(ch)}
                accessibilityRole="button"
                accessibilityLabel={ch}
                style={({ pressed }) => [styles.choice, busy === ch ? { backgroundColor: '#FFE066' } : null, pressed ? { transform: [{ translateY: 2 }] } : null]}
              >
                <Txt v="title" align="center">
                  {ltrMath(ch)}
                </Txt>
              </Pressable>
            ))}
          </View>
        ) : (
          <Animated.View style={[{ gap: 8 }, shakeStyle]}>
            <Txt v="tiny" muted num>
              {riddle.attempts > 0 ? c.play.champWrong.replace('{n}', String(left)) : c.play.champTries.replace('{n}', String(riddle.maxAttempts))}
            </Txt>
            <TextInput
              value={guess}
              onChangeText={setGuess}
              placeholder={c.play.champPlaceholder}
              placeholderTextColor="rgba(36,21,71,0.45)"
              style={[styles.input, { textAlign: TEXT_START }]}
              onSubmitEditing={() => send(guess)}
              returnKeyType="send"
              maxLength={60}
            />
            <ToyButton title={c.play.champSend} variant="gold" full loading={!!busy} disabled={!guess.trim()} onPress={() => send(guess)} />
          </Animated.View>
        )}
      </View>
    </Sticker>
  );
}

const styles = StyleSheet.create({
  choice: { backgroundColor: WHITE, borderRadius: 16, borderWidth: 2.5, borderColor: INK, paddingVertical: 11, paddingHorizontal: 12, boxShadow: `0px 3px 0px ${INK}` },
  input: { backgroundColor: WHITE, borderRadius: 14, borderWidth: 2.5, borderColor: INK, paddingHorizontal: 14, paddingVertical: 12, fontSize: 18, fontFamily: F.semibold, color: INK },
});

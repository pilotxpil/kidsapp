import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { WORD_GAME_HINT_AFTER, withFinalLetter, type KidWordGame, type WordMark } from '@kidsapp/shared';
import { GOLD, INK, MINT, WHITE } from '../../constants/themes';
import { api } from '../../lib/api';
import { c } from '../../lib/i18n';
import { haptic } from '../../lib/haptics';
import { playSfx } from '../../lib/sfx';
import { notifyPlayChanged, presentWinExtras, type WinExtras } from '../../lib/play-events';
import { Confetti } from '../animations/Confetti';
import { GOLD_INGOT, ShineShell } from '../DailyWord';
import { Icon, Row, Sheet, ToyButton, Txt, toast } from '../ui';
import { ButtonLook } from './ButtonLook';
import { SpeakButton } from './SpeakButton';

const INGOT = require('../../assets/daily-word-ingot.png');

const MARK_COLOR: Record<WordMark, string> = { hit: MINT, near: GOLD, miss: '#B9B3D1' };
const MARK_TEXT: Record<WordMark, string> = { hit: WHITE, near: INK, miss: WHITE };

/** Alphabet keyboard (final forms are typed with the base letter). First key sits on the right. */
const KEY_ROWS = [
  ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח'],
  ['ט', 'י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע'],
  ['פ', 'צ', 'ק', 'ר', 'ש', 'ת'],
];

type Points = { points: number; level: number; xp: number; newBadges?: { id: string; xpAwarded: number }[] };

/** Gold-bar home card for the secret word; opens the game sheet. */
export function SecretWordCard({
  kidId,
  game,
  onGame,
  onWon,
}: {
  kidId: string;
  game: KidWordGame | null;
  onGame: (g: KidWordGame) => void;
  onWon: (r: Points) => void;
}) {
  const [open, setOpen] = useState(false);
  if (!game) return null;
  const last = game.guesses[game.guesses.length - 1];
  const status =
    game.status === 'won'
      ? c.play.wordWon.replace('{n}', String(game.points))
      : game.status === 'lost'
        ? c.play.wordLost.replace('{word}', game.word ?? '')
        : `${c.play.wordSub.replace('{n}', String(game.maxGuesses))} · +${game.points}`;
  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={c.play.wordTitle}>
        <ShineShell>
          <Row gap={10} align="center">
            <Image source={INGOT} style={{ width: 64, height: 50 }} resizeMode="contain" />
            <View style={{ flex: 1, gap: 2 }}>
              <Txt v="h2" color={GOLD_INGOT.title}>
                {c.play.wordTitle}
              </Txt>
              <Txt v="caption" color={GOLD_INGOT.body}>
                {status}
              </Txt>
              {game.status === 'open' ? (
                <Row gap={4} style={{ marginTop: 4 }}>
                  {Array.from({ length: game.length }, (_, i) => (
                    <View
                      key={i}
                      style={[
                        styles.mini,
                        { backgroundColor: last ? MARK_COLOR[last.marks[i]!] : 'rgba(255,255,255,0.65)' },
                      ]}
                    />
                  ))}
                </Row>
              ) : null}
            </View>
            {game.status === 'open' ? (
              <ButtonLook title={c.play.wordPlay} />
            ) : (
              <Txt size={30}>{game.status === 'won' ? '🏅' : '📖'}</Txt>
            )}
          </Row>
        </ShineShell>
      </Pressable>
      <WordGameSheet visible={open} onClose={() => setOpen(false)} kidId={kidId} game={game} onGame={onGame} onWon={onWon} />
    </>
  );
}

function Tile({ letter, mark, index, revealKey, size }: { letter: string; mark?: WordMark; index: number; revealKey: number; size: number }) {
  const flip = useSharedValue(mark ? 1 : 0);
  const pop = useSharedValue(1);
  useEffect(() => {
    if (!mark || !revealKey) return;
    flip.value = 0;
    flip.value = withDelay(index * 160, withTiming(1, { duration: 320 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealKey]);
  useEffect(() => {
    if (mark || !letter) return;
    pop.value = withSequence(withTiming(1.12, { duration: 70 }), withSpring(1, { damping: 10 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [letter]);
  const style = useAnimatedStyle(() => {
    const half = flip.value < 0.5;
    return {
      transform: [{ perspective: 500 }, { rotateX: `${(half ? flip.value : 1 - flip.value) * 180}deg` }, { scale: pop.value }],
      backgroundColor: mark && !half ? MARK_COLOR[mark] : WHITE,
    };
  });
  return (
    <Animated.View style={[styles.tile, { width: size, height: size, borderColor: letter ? INK : '#D8D2EE' }, style]}>
      <Txt size={size * 0.5} color={mark ? MARK_TEXT[mark] : INK} align="center" style={{ lineHeight: size * 0.62 }}>
        {letter}
      </Txt>
    </Animated.View>
  );
}

function WordGameSheet({
  visible,
  onClose,
  kidId,
  game,
  onGame,
  onWon,
}: {
  visible: boolean;
  onClose: () => void;
  kidId: string;
  game: KidWordGame;
  onGame: (g: KidWordGame) => void;
  onWon: (r: Points) => void;
}) {
  const [typed, setTyped] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [revealKey, setRevealKey] = useState(0);
  const [how, setHow] = useState(false);
  const [celebrate, setCelebrate] = useState(false);
  const extras = useRef<WinExtras | null>(null);
  const shake = useSharedValue(0);

  // The sticker reveal waits until the sheet is closed (one modal at a time).
  const close = () => {
    onClose();
    if (extras.current) {
      const e = extras.current;
      extras.current = null;
      setTimeout(() => presentWinExtras(e), 350);
    }
  };
  const open = game.status === 'open';
  const rows = game.maxGuesses;
  const size = Math.min(48, Math.floor(300 / Math.max(5, game.length)));

  useEffect(() => {
    if (!visible) setTyped([]);
  }, [visible]);

  const keyMarks = useMemo(() => {
    const rank: Record<WordMark, number> = { miss: 0, near: 1, hit: 2 };
    const out: Record<string, WordMark> = {};
    for (const g of game.guesses) {
      g.letters.forEach((l, i) => {
        const m = g.marks[i]!;
        if (!out[l] || rank[m] > rank[out[l]!]) out[l] = m;
      });
    }
    return out;
  }, [game.guesses]);

  const press = useCallback(
    (letter: string) => {
      if (!open || busy) return;
      haptic.tap();
      setTyped((t) => (t.length < game.length ? [...t, letter] : t));
    },
    [open, busy, game.length]
  );

  const back = () => {
    haptic.tap();
    setTyped((t) => t.slice(0, -1));
  };

  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));

  const submit = async () => {
    if (!open || busy) return;
    if (typed.length !== game.length) {
      shake.value = withSequence(withTiming(-8, { duration: 50 }), withTiming(8, { duration: 50 }), withTiming(-6, { duration: 50 }), withTiming(0, { duration: 50 }));
      haptic.warn();
      toast(c.play.wordNeed.replace('{n}', String(game.length)), 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await api.guessWordGame(kidId, typed.join(''));
      setTyped([]);
      setRevealKey((k) => k + 1);
      onGame(res.game);
      notifyPlayChanged();
      if (res.correct) {
        setTimeout(() => {
          setCelebrate(true);
          playSfx('cheer');
          haptic.success();
        }, game.length * 160 + 300);
        if (res.points != null && res.level != null && res.xp != null) {
          onWon({ points: res.points, level: res.level, xp: res.xp, newBadges: res.newBadges });
        }
        extras.current = { sticker: res.sticker, petGrewTo: res.petGrewTo };
      } else {
        playSfx(res.game.status === 'lost' ? 'error' : 'tap');
      }
    } catch (err) {
      playSfx('error');
      toast(err instanceof Error ? err.message : 'משהו השתבש', 'error');
    } finally {
      setBusy(false);
    }
  };

  const triesLeft = rows - game.guesses.length;
  return (
    <Sheet visible={visible} onClose={close} title={c.play.wordTitle} subtitle={open ? c.play.wordTries.replace('{n}', String(triesLeft)) : undefined}>
      <Confetti active={celebrate} count={50} />
      <View style={styles.clue}>
        <Row justify="between" align="center">
          <Row gap={8}>
            <Txt v="tiny" color={GOLD_INGOT.muted}>
              {c.play.wordClue} 💡
            </Txt>
            <SpeakButton text={game.definition} size={30} />
          </Row>
          <Pressable onPress={() => setHow((h) => !h)} accessibilityRole="button" accessibilityLabel={c.play.wordHowTitle} hitSlop={10}>
            <Icon name="help" size={20} color={GOLD_INGOT.muted} />
          </Pressable>
        </Row>
        <Txt v="title" color={GOLD_INGOT.title}>
          {game.definition}
        </Txt>
        {game.hint && open ? (
          <Txt v="caption" color={GOLD_INGOT.body} style={{ marginTop: 6 }}>
            {c.play.wordExample}: {game.hint}
          </Txt>
        ) : null}
      </View>

      {how ? (
        <View style={styles.how}>
          <Txt v="title">{c.play.wordHowTitle}</Txt>
          {(['hit', 'near', 'miss'] as WordMark[]).map((m) => (
            <Row key={m} gap={8}>
              <View style={[styles.mini, { width: 22, height: 22, backgroundColor: MARK_COLOR[m] }]} />
              <Txt v="caption">{m === 'hit' ? c.play.wordHowHit : m === 'near' ? c.play.wordHowNear : c.play.wordHowMiss}</Txt>
            </Row>
          ))}
        </View>
      ) : null}

      {/* Grid: each row is one guess; letters read right to left. */}
      <View style={{ gap: 6, alignItems: 'center', marginVertical: 12 }}>
        {Array.from({ length: rows }, (_, r) => {
          const guess = game.guesses[r];
          const isCurrent = r === game.guesses.length && open;
          const letters = guess ? withFinalLetter(guess.letters) : isCurrent ? withFinalLetter(typed) : [];
          const row = (
            <Row key={r} gap={6}>
              {Array.from({ length: game.length }, (_, i) => (
                <Tile
                  key={i}
                  index={i}
                  size={size}
                  letter={letters[i] ?? ''}
                  mark={guess?.marks[i]}
                  revealKey={r === game.guesses.length - 1 ? revealKey : 0}
                />
              ))}
            </Row>
          );
          return isCurrent ? (
            <Animated.View key={r} style={shakeStyle}>
              {row}
            </Animated.View>
          ) : (
            row
          );
        })}
      </View>

      {open ? (
        <View style={{ gap: 6 }}>
          {KEY_ROWS.map((row, i) => (
            <Row key={i} gap={5} justify="center">
              {row.map((k) => (
                <Pressable
                  key={k}
                  onPress={() => press(k)}
                  accessibilityRole="button"
                  accessibilityLabel={k}
                  style={({ pressed }) => [
                    styles.key,
                    { backgroundColor: keyMarks[k] ? MARK_COLOR[keyMarks[k]!] : WHITE, transform: [{ translateY: pressed ? 2 : 0 }] },
                  ]}
                >
                  <Txt v="title" color={keyMarks[k] && keyMarks[k] !== 'near' ? WHITE : INK} align="center">
                    {k}
                  </Txt>
                </Pressable>
              ))}
              {i === KEY_ROWS.length - 1 ? (
                <Pressable onPress={back} accessibilityRole="button" accessibilityLabel="מחיקה" style={[styles.key, { width: 56 }]}>
                  <Icon name="back" size={20} />
                </Pressable>
              ) : null}
            </Row>
          ))}
          <View style={{ marginTop: 8 }}>
            <ToyButton title={c.play.wordCheck} full onPress={submit} loading={busy} disabled={typed.length !== game.length} />
          </View>
          {game.guesses.length < WORD_GAME_HINT_AFTER ? (
            <Txt v="tiny" muted align="center" style={{ marginTop: 6 }}>
              {c.play.wordHintSoon.replace('{n}', String(WORD_GAME_HINT_AFTER))}
            </Txt>
          ) : null}
        </View>
      ) : (
        <View style={[styles.result, { backgroundColor: game.status === 'won' ? '#E6FAF1' : '#F3F0FB' }]}>
          <Txt v="display" align="center">
            {game.word}
          </Txt>
          <Txt v="body" align="center">
            {game.definition}
          </Txt>
          {game.example ? (
            <Txt v="caption" muted align="center">
              {c.play.wordExample}: {game.example}
            </Txt>
          ) : null}
          <View style={{ height: 8 }} />
          <ToyButton title={game.status === 'won' ? c.kid.yay : c.play.close} variant={game.status === 'won' ? 'gold' : 'secondary'} full onPress={close} />
        </View>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  mini: { width: 16, height: 16, borderRadius: 5, borderWidth: 2, borderColor: INK },
  tile: { borderRadius: 10, borderWidth: 2.5, alignItems: 'center', justifyContent: 'center' },
  key: {
    minWidth: 34,
    height: 46,
    paddingHorizontal: 4,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: `0px 3px 0px ${INK}`,
  },
  clue: {
    backgroundColor: '#FFF6C4',
    borderRadius: 18,
    borderWidth: 2.5,
    borderColor: INK,
    padding: 14,
    gap: 4,
  },
  how: { marginTop: 10, padding: 12, borderRadius: 16, backgroundColor: WHITE, borderWidth: 2, borderColor: '#E4DEF5', gap: 6 },
  result: { borderRadius: 20, borderWidth: 2.5, borderColor: INK, padding: 16, gap: 6, marginTop: 6 },
});

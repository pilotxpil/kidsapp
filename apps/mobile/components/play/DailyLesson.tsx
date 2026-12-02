import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  DAILY_LESSON_POINTS,
  DAILY_LESSON_POINTS_PER_CORRECT,
  DAILY_LESSON_SIZE,
  type DailyLessonAnswerResult,
  type KidDailyLesson,
  type PublicLearningActivity,
} from '@kidsapp/shared';
import { INK, MINT, WHITE } from '../../constants/themes';
import { api } from '../../lib/api';
import { c } from '../../lib/i18n';
import { useTheme } from '../../lib/theme-context';
import { haptic } from '../../lib/haptics';
import { playSfx } from '../../lib/sfx';
import { notifyPlayChanged, presentWinExtras, type WinExtras } from '../../lib/play-events';
import { MultipleChoice } from '../learning/MultipleChoice';
import { SelectAll } from '../learning/SelectAll';
import { OpenWords } from '../learning/OpenWords';
import { Confetti } from '../animations/Confetti';
import { Coin, ProgressBar, Row, Sheet, Sticker, ToyButton, Txt, toast } from '../ui';
import { ButtonLook } from './ButtonLook';
import { SpeakButton } from './SpeakButton';

type Points = { points: number; level: number; xp: number; newBadges?: { id: string; xpAwarded: number }[] };

const MAX_POINTS = DAILY_LESSON_POINTS + DAILY_LESSON_SIZE * DAILY_LESSON_POINTS_PER_CORRECT;

/** Home card for today's three-question lesson. */
export function DailyLessonCard({
  kidId,
  lesson,
  onLesson,
  onWon,
}: {
  kidId: string;
  lesson: KidDailyLesson | null;
  onLesson: (l: KidDailyLesson) => void;
  onWon: (r: Points) => void;
}) {
  const { world } = useTheme();
  const [open, setOpen] = useState(false);
  if (!lesson) return null;
  const answered = lesson.answers.length;
  const right = lesson.answers.filter((a) => a.correct).length;
  const done = lesson.status === 'done';
  return (
    <>
      <Sticker onPress={() => setOpen(true)} accessibilityLabel={c.play.lessonTitle} pad={14}>
        <Row gap={12} align="center">
          <View style={[styles.icon, { backgroundColor: world.accentSoft }]}>
            <Txt size={30}>{lesson.packIcon}</Txt>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Txt v="h2">{c.play.lessonTitle}</Txt>
            <Txt v="caption" muted numberOfLines={1}>
              {lesson.packTitle}
            </Txt>
            <Row gap={6} style={{ marginTop: 4 }}>
              {lesson.activities.map((a, i) => {
                const ans = lesson.answers.find((x) => x.activityId === a.id);
                return (
                  <View
                    key={a.id}
                    style={[styles.dot, { backgroundColor: ans ? (ans.correct ? MINT : '#FF8A95') : i === answered ? world.accent : WHITE }]}
                  />
                );
              })}
              <Txt v="tiny" muted>
                {done
                  ? c.play.lessonDone.replace('{n}', String(right)).replace('{total}', String(lesson.activities.length))
                  : c.play.lessonSub.replace('{n}', String(MAX_POINTS))}
              </Txt>
            </Row>
          </View>
          {done ? (
            <Txt size={28}>🎓</Txt>
          ) : (
            <ButtonLook title={answered ? c.play.lessonContinue : c.play.lessonStart} />
          )}
        </Row>
      </Sticker>
      <LessonSheet visible={open} onClose={() => setOpen(false)} kidId={kidId} lesson={lesson} onLesson={onLesson} onWon={onWon} />
    </>
  );
}

type Feedback = { correct: boolean; explanation?: string; correctAnswer?: string };

function LessonSheet({
  visible,
  onClose,
  kidId,
  lesson,
  onLesson,
  onWon,
}: {
  visible: boolean;
  onClose: () => void;
  kidId: string;
  lesson: KidDailyLesson;
  onLesson: (l: KidDailyLesson) => void;
  onWon: (r: Points) => void;
}) {
  const { world } = useTheme();
  const firstOpen = lesson.activities.findIndex((a) => !lesson.answers.some((x) => x.activityId === a.id));
  const [index, setIndex] = useState(firstOpen === -1 ? lesson.activities.length : firstOpen);
  const [picked, setPicked] = useState<string[]>([]);
  const [words, setWords] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [busy, setBusy] = useState(false);
  const [earned, setEarned] = useState<number | null>(null);
  const extras = useRef<WinExtras | null>(null);

  useEffect(() => {
    if (!visible) return;
    const next = lesson.activities.findIndex((a) => !lesson.answers.some((x) => x.activityId === a.id));
    setIndex(next === -1 ? lesson.activities.length : next);
    setPicked([]);
    setWords([]);
    setFeedback(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const activity: PublicLearningActivity | undefined = lesson.activities[index];
  // The finish screen comes after the last answer's feedback (index moves past the end on "finish").
  const finished = index >= lesson.activities.length;
  const right = lesson.answers.filter((a) => a.correct).length;

  const close = () => {
    onClose();
    if (extras.current) {
      const e = extras.current;
      extras.current = null;
      setTimeout(() => presentWinExtras(e), 350);
    }
  };

  const ready = useMemo(() => {
    if (!activity) return false;
    if (activity.type === 'open_words') return words.filter((w) => w.trim()).length >= (activity.count ?? 1);
    return picked.length > 0;
  }, [activity, picked, words]);

  const check = async () => {
    if (!activity || busy || !ready) return;
    setBusy(true);
    try {
      const answer = activity.type === 'multiple_choice' ? picked[0]! : activity.type === 'select_all' ? picked : words.map((w) => w.trim()).filter(Boolean);
      const res: DailyLessonAnswerResult & { newBadges?: Points['newBadges']; petGrewTo?: number } = await api.answerDailyLesson(kidId, activity.id, answer);
      setFeedback({ correct: res.correct, explanation: res.explanation, correctAnswer: res.correctAnswer });
      onLesson(res.lesson);
      playSfx(res.correct ? 'complete' : 'error');
      if (res.correct) haptic.success();
      else haptic.warn();
      if (res.pointsAwarded != null) {
        setEarned(res.pointsAwarded);
        notifyPlayChanged();
        if (res.points != null && res.level != null && res.xp != null) onWon({ points: res.points, level: res.level, xp: res.xp, newBadges: res.newBadges });
        extras.current = { sticker: res.sticker, petGrewTo: res.petGrewTo };
      }
    } catch (err) {
      playSfx('error');
      toast(err instanceof Error ? err.message : 'משהו השתבש', 'error');
    } finally {
      setBusy(false);
    }
  };

  const next = () => {
    setFeedback(null);
    setPicked([]);
    setWords([]);
    setIndex((i) => i + 1);
  };

  // Map the server's correct answer text back to option ids for the highlight.
  const correctIds = useMemo(() => {
    if (!feedback || !activity?.options) return null;
    if (feedback.correct) return picked;
    const texts = (feedback.correctAnswer ?? '').split(', ');
    return activity.options.filter((o) => texts.includes(o.text)).map((o) => o.id);
  }, [feedback, activity, picked]);

  return (
    <Sheet visible={visible} onClose={close} title={c.play.lessonTitle} subtitle={`${lesson.packIcon} ${lesson.packTitle}`}>
      <Confetti active={finished && earned != null} count={40} />
      {finished ? (
        <View style={{ alignItems: 'center', gap: 10, paddingVertical: 10 }}>
          <Txt size={56}>🎓</Txt>
          <Txt v="h1" align="center">
            {c.play.lessonDone.replace('{n}', String(right)).replace('{total}', String(lesson.activities.length))}
          </Txt>
          {earned != null ? (
            <Row gap={6} style={styles.coins}>
              <Coin size={26} />
              <Txt v="h1" num>
                +{earned}
              </Txt>
            </Row>
          ) : null}
          <ToyButton title={c.kid.yay} variant="gold" full onPress={close} sound="coin" />
        </View>
      ) : activity ? (
        <View style={{ gap: 12 }}>
          <Row justify="between">
            <Txt v="caption" muted>
              {c.play.lessonQ.replace('{i}', String(index + 1)).replace('{n}', String(lesson.activities.length))}
            </Txt>
          </Row>
          <ProgressBar value={(index + (feedback ? 1 : 0)) / lesson.activities.length} color={world.accent} height={12} />
          <View style={{ alignItems: 'flex-end' }}>
            <SpeakButton text={[activity.prompt.text, ...(activity.options ?? []).map((o) => o.text)].join('. ')} />
          </View>
          {activity.type === 'multiple_choice' ? (
            <MultipleChoice
              prompt={activity.prompt.text}
              options={activity.options ?? []}
              selectedId={picked[0] ?? null}
              correctId={feedback ? (correctIds?.[0] ?? null) : null}
              disabled={!!feedback || busy}
              onSelect={(id) => setPicked([id])}
            />
          ) : activity.type === 'select_all' ? (
            <SelectAll
              prompt={activity.prompt.text}
              options={activity.options ?? []}
              selectedIds={picked}
              correctIds={feedback ? correctIds : null}
              disabled={!!feedback || busy}
              onToggle={(id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))}
            />
          ) : (
            <OpenWords
              prompt={activity.prompt.text}
              count={activity.count ?? 1}
              values={words.length ? words : Array.from({ length: activity.count ?? 1 }, () => '')}
              acceptedWords={feedback ? (feedback.correct ? words : (feedback.correctAnswer ?? '').split(', ')) : null}
              disabled={!!feedback || busy}
              onChange={(i, v) =>
                setWords((prev) => {
                  const base = prev.length ? [...prev] : Array.from({ length: activity.count ?? 1 }, () => '');
                  base[i] = v;
                  return base;
                })
              }
            />
          )}

          {feedback ? (
            <View style={[styles.feedback, { backgroundColor: feedback.correct ? '#E6FAF1' : '#FFF0F1' }]}>
              <Txt v="title">{feedback.correct ? c.play.lessonRight : c.play.lessonWrong}</Txt>
              {!feedback.correct && feedback.correctAnswer ? (
                <Txt v="caption">{c.play.lessonRightAnswer.replace('{a}', feedback.correctAnswer)}</Txt>
              ) : null}
              {feedback.explanation ? (
                <Txt v="caption" muted>
                  {feedback.explanation}
                </Txt>
              ) : null}
            </View>
          ) : null}

          {feedback ? (
            <ToyButton
              title={index + 1 >= lesson.activities.length ? c.play.lessonFinish : c.play.lessonNext}
              variant={index + 1 >= lesson.activities.length ? 'gold' : 'primary'}
              full
              onPress={next}
            />
          ) : (
            <ToyButton title={c.play.lessonCheck} full onPress={check} loading={busy} disabled={!ready} />
          )}
        </View>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  icon: { width: 56, height: 56, borderRadius: 18, borderWidth: 2.5, borderColor: INK, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: INK },
  feedback: { borderRadius: 16, borderWidth: 2, borderColor: INK, padding: 12, gap: 4 },
  coins: { backgroundColor: '#FFF4CC', borderRadius: 999, borderWidth: 2.5, borderColor: INK, paddingHorizontal: 18, paddingVertical: 6 },
});

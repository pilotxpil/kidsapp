import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import type { ChallengeKey, FamilyWeekKid, KidToday, User } from '@kidsapp/shared';
import { INK_SOFT, LINE, MINT, WHITE } from '../../constants/themes';
import { c } from '../../lib/i18n';
import { ROW } from '../../lib/dir';
import { AvatarSticker, Coin, Flame, ProgressBar, Row, Sticker, Txt, formatNum } from '../ui';

const CHALLENGES: Array<{ key: ChallengeKey; emoji: string }> = [
  { key: 'word', emoji: '🔐' },
  { key: 'math', emoji: '🔢' },
  { key: 'language', emoji: '🗣️' },
  { key: 'champion', emoji: '👑' },
  { key: 'lesson', emoji: '🧠' },
];
const STAGE_EMOJI = ['🥚', '🐣', '⭐', '🦸', '👑'];

/** One card per kid on the parent home: tasks, the five daily challenges, streak and Piko. */
export function KidTodayCards({ kids, today, onOpen }: { kids: User[]; today: KidToday[]; onOpen: (kidId: string) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingVertical: 2, flexDirection: ROW }}>
      {kids.map((k) => {
        const t = today.find((x) => x.kidId === k._id);
        const done = t ? CHALLENGES.filter((ch) => t.challenges[ch.key]).length : 0;
        return (
          <Sticker key={k._id} tone="calm" pad={12} onPress={() => onOpen(k._id)} accessibilityLabel={k.displayName}>
            <View style={{ width: 168, gap: 8 }}>
              <Row gap={8}>
                <AvatarSticker avatar={k.rentalAvatar || k.avatar} size={44} />
                <View style={{ flex: 1 }}>
                  <Txt v="title" numberOfLines={1}>
                    {k.displayName}
                  </Txt>
                  <Row gap={3}>
                    <Coin size={14} />
                    <Txt v="caption" num>
                      {formatNum(k.points)}
                    </Txt>
                    {t?.coinsToday ? (
                      <Txt v="tiny" color={MINT}>
                        {' '}+{t.coinsToday} {c.parentPlay.todayCoins}
                      </Txt>
                    ) : null}
                  </Row>
                </View>
              </Row>
              {t ? (
                <>
                  <View style={{ gap: 3 }}>
                    <Row justify="between">
                      <Txt v="tiny" muted>
                        {c.parentPlay.todayTasks}
                      </Txt>
                      <Txt v="tiny" num>
                        {t.tasksDone}/{t.tasksTotal}
                      </Txt>
                    </Row>
                    <ProgressBar value={t.tasksTotal ? t.tasksDone / t.tasksTotal : 0} color={MINT} height={9} />
                  </View>
                  <View style={{ gap: 4 }}>
                    <Txt v="tiny" muted>
                      {c.parentPlay.todayChallenges.replace('{n}', String(done))}
                    </Txt>
                    <Row gap={4}>
                      {CHALLENGES.map((ch) => (
                        <View key={ch.key} style={[styles.chip, t.challenges[ch.key] ? styles.chipOn : null]}>
                          <Txt size={13} style={{ opacity: t.challenges[ch.key] ? 1 : 0.35 }}>
                            {ch.emoji}
                          </Txt>
                        </View>
                      ))}
                    </Row>
                  </View>
                  <Row justify="between">
                    <Row gap={3}>
                      <Flame size={15} dim={!t.riddleStreak} />
                      <Txt v="tiny" num>
                        {t.riddleStreak}
                      </Txt>
                    </Row>
                    <Txt v="tiny" muted>
                      📒 {t.stickers}
                    </Txt>
                    {t.pet ? (
                      <Txt v="tiny" numberOfLines={1} color={t.pet.mood === 'hungry' || t.pet.mood === 'sad' ? '#CC2C3D' : INK_SOFT}>
                        {STAGE_EMOJI[t.pet.stage]} {t.pet.level ? `${c.parentPlay.petLevel.replace('{n}', String(t.pet.level))} · ` : ''}
                        {c.parentPlay.petMood[t.pet.mood]}
                      </Txt>
                    ) : null}
                  </Row>
                </>
              ) : (
                <Row gap={10} justify="center">
                  <Flame size={16} dim={!k.streak} />
                  <Txt v="caption" num>
                    {k.streak}
                  </Txt>
                </Row>
              )}
            </View>
          </Sticker>
        );
      })}
    </ScrollView>
  );
}

/** The family's week (since Sunday): riddles, approved tasks and coins per kid. */
export function FamilyWeekCard({ kids, week }: { kids: User[]; week: FamilyWeekKid[] }) {
  if (!week.length) return null;
  const total = week.reduce((n, k) => ({ riddles: n.riddles + k.riddles, tasks: n.tasks + k.tasks, coins: n.coins + k.coins }), { riddles: 0, tasks: 0, coins: 0 });
  const cols = [
    { key: 'riddles' as const, label: c.parentPlay.weekRiddles, emoji: '🧩' },
    { key: 'tasks' as const, label: c.parentPlay.weekTasks, emoji: '✅' },
    { key: 'coins' as const, label: c.parentPlay.weekCoins, emoji: '🪙' },
  ];
  return (
    <Sticker tone="calm" pad={14}>
      <Row justify="between" style={{ marginBottom: 8 }}>
        <Txt v="title">{c.parentPlay.weekTitle}</Txt>
        <Txt v="caption" muted>
          {c.parentPlay.weekSub}
        </Txt>
      </Row>
      <Row style={styles.row}>
        <View style={{ flex: 1.4 }} />
        {cols.map((col) => (
          <Txt key={col.key} v="tiny" muted align="center" style={{ flex: 1 }}>
            {col.emoji} {col.label}
          </Txt>
        ))}
      </Row>
      {week.map((w) => {
        const kid = kids.find((k) => k._id === w.kidId);
        return (
          <Row key={w.kidId} style={styles.row}>
            <Txt v="strong" numberOfLines={1} style={{ flex: 1.4 }}>
              {kid?.displayName ?? ''}
            </Txt>
            {cols.map((col) => (
              <Txt key={col.key} v="strong" num align="center" style={{ flex: 1 }}>
                {formatNum(w[col.key])}
              </Txt>
            ))}
          </Row>
        );
      })}
      {week.length > 1 ? (
        <Row style={[styles.row, { borderBottomWidth: 0 }]}>
          <Txt v="caption" muted style={{ flex: 1.4 }}>
            סה״כ
          </Txt>
          {cols.map((col) => (
            <Txt key={col.key} v="caption" muted num align="center" style={{ flex: 1 }}>
              {formatNum(total[col.key])}
            </Txt>
          ))}
        </Row>
      ) : null}
    </Sticker>
  );
}

const styles = StyleSheet.create({
  chip: { width: 26, height: 26, borderRadius: 8, borderWidth: 1.5, borderColor: LINE, alignItems: 'center', justifyContent: 'center', backgroundColor: WHITE },
  chipOn: { borderColor: MINT, backgroundColor: '#E6FAF1' },
  row: { paddingVertical: 7, borderBottomWidth: 1, borderBottomColor: LINE },
});

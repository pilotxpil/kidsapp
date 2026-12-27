import React, { useCallback, useState } from 'react';
import { Image, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { BOSS_BY_ID, BOSS_DAMAGE, type BossDeed, type FamilyBoss } from '@kidsapp/shared';
import { useAuth } from '../../lib/auth';
import { api } from '../../lib/api';
import { useFocusLoad } from '../../hooks/useFocusLoad';
import { haptic } from '../../lib/haptics';
import { c } from '../../lib/i18n';
import { PET_CHAR_IMAGE } from '../../lib/pet-images';
import { notifyPlayChanged, presentWinExtras } from '../../lib/play-events';
import { playSfx } from '../../lib/sfx';
import { CORAL } from '../../constants/themes';
import { KidSkyTitle } from '../../components/kid/KidSky';
import { BossStage } from '../../components/pet/BossStage';
import { EmptyState, GiftBox, IconToy, KidScreen, ProgressBar, Row, SectionTitle, Sticker, ToyButton, Txt, formatNum, toast } from '../../components/ui';
import { ScreenSkeleton } from '../../components/ScreenSkeleton';

const DEEDS: Array<{ id: BossDeed; emoji: string }> = [
  { id: 'task', emoji: '✅' },
  { id: 'riddle', emoji: '🧩' },
  { id: 'champion', emoji: '👑' },
  { id: 'word', emoji: '🔐' },
  { id: 'lesson', emoji: '🧠' },
];

/** The weekly boss: the whole family wears it down with what they really did this week. */
export default function BossScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const kidId = user?._id ?? '';
  const [boss, setBoss] = useState<FamilyBoss | null>(null);
  const [opening, setOpening] = useState(false);
  const [focused, setFocused] = useState(true);
  const ready = useFocusLoad(async () => setBoss((await api.getFamilyBoss(kidId)).boss), !!kidId);
  // the tab stays mounted; its 3D view does not
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, [])
  );

  const openTreasure = async () => {
    if (opening) return;
    setOpening(true);
    try {
      const res = await api.openBossTreasure(kidId);
      setBoss(res.boss);
      playSfx('cheer');
      haptic.success();
      toast(c.fam.bossGot.replace('{n}', String(res.sparkles)));
      if (res.sticker) presentWinExtras({ sticker: res.sticker });
      notifyPlayChanged();
    } catch (err) {
      playSfx('error');
      toast(err instanceof Error ? err.message : 'משהו השתבש', 'error');
    } finally {
      setOpening(false);
    }
  };

  const def = boss ? BOSS_BY_ID[boss.boss] : null;
  const left = boss ? Math.max(0, boss.hp - boss.damage) : 0;
  return (
    <KidScreen
      sky={
        <View>
          <Row gap={10} align="center">
            <IconToy icon="back" accessibilityLabel="חזרה" onPress={() => router.navigate('/(kid)')} />
            <View style={{ flex: 1 }}>
              <KidSkyTitle title={def?.name ?? c.fam.boss} sub={def?.tagline} />
            </View>
          </Row>
          {boss && focused ? <BossStage boss={boss} height={270} /> : <View style={{ height: 270 }} />}
        </View>
      }
    >
      {!boss || !def ? (
        ready ? (
          <EmptyState title={c.fam.boss} />
        ) : (
          <ScreenSkeleton cards={3} />
        )
      ) : (
        <>
          <Sticker pad={14}>
            <View style={{ gap: 8 }}>
              <Row justify="between">
                <Txt v="title" num>
                  {boss.beaten ? `🏆 ${c.fam.bossBeaten.replace('{name}', def.name)}` : `❤️ ${formatNum(left)}/${formatNum(boss.hp)}`}
                </Txt>
                <Txt v="caption" muted num>
                  {boss.daysLeft === 1 ? c.fam.bossLastDay : c.fam.bossDays.replace('{n}', String(boss.daysLeft))}
                </Txt>
              </Row>
              <ProgressBar value={left / boss.hp} color={CORAL} height={22} />
              {boss.streak > 0 ? (
                <Txt v="caption" num align="center">
                  🔥 {c.fam.bossStreak.replace('{n}', String(boss.streak + (boss.beaten ? 1 : 0)))}
                </Txt>
              ) : null}
            </View>
          </Sticker>

          {boss.treasure ? (
            <Sticker color="#FFF4CC" pad={16}>
              <View style={{ alignItems: 'center', gap: 10 }}>
                <GiftBox size={64} />
                <Txt v="h2" align="center">
                  {boss.treasure.week === boss.week ? c.fam.bossTreasure : c.fam.bossTreasureOld}
                </Txt>
                <ToyButton title={c.fam.bossTreasureOpen} variant="gold" full loading={opening} onPress={openTreasure} sound={false} />
              </View>
            </Sticker>
          ) : boss.beaten ? (
            <Txt v="body" muted align="center">
              {boss.claimed ? c.fam.bossTreasureDone : c.fam.bossTreasureHelp}
            </Txt>
          ) : null}

          <SectionTitle title={c.fam.bossTeam} />
          <Sticker pad={14}>
            <View style={{ gap: 12 }}>
              {boss.kids.map((k) => (
                <Row key={k.kidId} gap={10}>
                  <Image source={PET_CHAR_IMAGE[k.char]} style={{ width: 48, height: 48 }} resizeMode="contain" />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Txt v="title" numberOfLines={1}>
                      {k.kidId === kidId ? c.pet.boardMe : k.name}
                    </Txt>
                    <Txt v="caption" muted num>
                      {k.damage ? DEEDS.filter((d) => k.deeds[d.id]).map((d) => `${d.emoji} ${k.deeds[d.id]}`).join('   ') : c.fam.bossNoHits}
                    </Txt>
                  </View>
                  <Txt v="h2" num color={k.damage ? '#CC2C3D' : undefined}>
                    💥 {k.damage}
                  </Txt>
                </Row>
              ))}
            </View>
          </Sticker>

          <SectionTitle title={c.fam.bossHow} />
          <Sticker pad={14}>
            <View style={{ gap: 10 }}>
              <Txt v="caption" muted>
                {c.fam.bossHowSub}
              </Txt>
              {DEEDS.map((d) => (
                <Row key={d.id} gap={10}>
                  <Txt size={22}>{d.emoji}</Txt>
                  <Txt v="body" style={{ flex: 1 }}>
                    {c.fam.deeds[d.id]}
                  </Txt>
                  <Txt v="title" num>
                    💥 {BOSS_DAMAGE[d.id]}
                  </Txt>
                </Row>
              ))}
            </View>
          </Sticker>
        </>
      )}
    </KidScreen>
  );
}

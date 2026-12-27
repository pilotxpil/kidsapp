import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import type { FamilyKid, KidDuel, KidSocial } from '@kidsapp/shared';
import { INK, LINE } from '../../constants/themes';
import { api } from '../../lib/api';
import { ROW } from '../../lib/dir';
import { c } from '../../lib/i18n';
import { PET_CHAR_IMAGE } from '../../lib/pet-images';
import { playSfx } from '../../lib/sfx';
import { Pill, Row, SectionTitle, Sticker, ToyButton, Txt, formatNum, toast } from '../ui';
import type { DuelSetup } from './PetGameModal';

const pic = (k: FamilyKid, size = 46) => <Image source={PET_CHAR_IMAGE[k.char]} style={{ width: size, height: size }} resizeMode="contain" />;

/**
 * Races between siblings. Opening one means running first; the other kid gets the same course and
 * this run's ghost. Renders nothing for an only child or on an older API.
 */
export function DuelSection({ kidId, refreshKey, onRace }: { kidId: string; refreshKey: number; onRace: (d: DuelSetup) => void }) {
  const [social, setSocial] = useState<KidSocial | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    []
  );

  const load = useCallback(async () => {
    try {
      const s = await api.getKidSocial(kidId);
      if (!alive.current) return;
      setSocial(s);
      // shown now, so the home stops announcing them
      if (s.duels.some((d) => d.unseen)) void api.markDuelsSeen(kidId).catch(() => {});
    } catch {
      // older API or offline: no section
    }
  }, [kidId]);
  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  if (!social?.siblings.length || !social.gamesEnabled) return null;

  const waitingForMe = social.duels.filter((d) => d.status === 'waiting' && d.to.kidId === kidId);
  const done = social.duels.filter((d) => d.status === 'done').slice(0, 3);
  const sentTo = (id: string) => social.duels.find((d) => d.status === 'waiting' && d.from.kidId === kidId && d.to.kidId === id);

  const accept = async (d: KidDuel) => {
    if (busy) return;
    setBusy(d.id);
    try {
      const { duel, trace } = await api.getDuel(kidId, d.id);
      onRace({
        rival: duel.from.name,
        seed: duel.seed,
        target: duel.fromScore,
        ghost: { name: duel.from.name, look: { char: duel.from.char, stage: duel.from.stage, equipped: duel.from.equipped }, trace },
        submit: (run) => api.answerDuel(kidId, duel.id, run),
      });
    } catch (err) {
      playSfx('error');
      toast(err instanceof Error ? err.message : 'משהו השתבש', 'error');
      void load();
    } finally {
      setBusy(null);
    }
  };

  const challenge = (k: FamilyKid) => {
    const seed = 1 + Math.floor(Math.random() * 2_000_000_000);
    onRace({ rival: k.name, seed, submit: (run, trace) => api.startDuel(kidId, { to: k.kidId, seed, trace, run }) });
  };

  return (
    <>
      <SectionTitle title={`⚔️ ${c.fam.duels}`} count={waitingForMe.length || undefined} />
      {waitingForMe.map((d) => (
        <Sticker key={d.id} color="#FFE9D6" pad={12}>
          <Row gap={10}>
            {pic(d.from, 58)}
            <View style={{ flex: 1 }}>
              <Txt v="title">{c.fam.duelCame.replace('{name}', d.from.name)}</Txt>
              <Txt v="caption" muted num>
                {c.fam.duelCameSub.replace('{n}', formatNum(d.fromScore))}
              </Txt>
            </View>
            <ToyButton title={c.fam.duelAccept} variant="gold" loading={busy === d.id} onPress={() => accept(d)} style={{ alignSelf: 'center' }} />
          </Row>
        </Sticker>
      ))}
      <Sticker pad={14}>
        <View style={{ gap: 10 }}>
          <Txt v="caption" muted>
            {c.fam.duelsSub}
          </Txt>
          {social.siblings.map((k) => {
            const sent = sentTo(k.kidId);
            return (
              <Row key={k.kidId} gap={10} style={styles.row}>
                {pic(k)}
                <View style={{ flex: 1 }}>
                  <Txt v="title" numberOfLines={1}>
                    {k.name}
                  </Txt>
                  {sent ? (
                    <Txt v="tiny" muted num>
                      {c.fam.duelWaiting.replace('{name}', k.name).replace('{n}', formatNum(sent.fromScore))}
                    </Txt>
                  ) : null}
                </View>
                {sent ? <Txt size={22}>⏳</Txt> : <ToyButton size="sm" variant="primary" title={c.fam.duelChallenge} onPress={() => challenge(k)} style={{ alignSelf: 'center' }} />}
              </Row>
            );
          })}
          <Txt v="tiny" muted align="center" num>
            {social.paidDuelsLeft > 0 ? c.fam.duelPaid.replace('{n}', String(social.paidDuelsLeft)) : c.fam.duelPaidDone}
          </Txt>
          {done.map((d) => {
            const mine = d.from.kidId === kidId;
            const rival = mine ? d.to : d.from;
            const [me, them] = mine ? [d.fromScore, d.toScore ?? 0] : [d.toScore ?? 0, d.fromScore];
            const text = !d.winnerId ? c.fam.duelTied : d.winnerId === kidId ? c.fam.duelWon : c.fam.duelLost;
            return (
              <Row key={d.id} gap={8} style={styles.result}>
                <Txt size={18}>{!d.winnerId ? '🤝' : d.winnerId === kidId ? '🏆' : '💨'}</Txt>
                <Txt v="caption" style={{ flex: 1 }} numberOfLines={1}>
                  {text.replace('{name}', rival.name)}
                </Txt>
                {d.unseen ? <Pill label={c.fam.duelNew} color="#FFFFFF" bg="#FF4D5E" /> : null}
                <Txt v="caption" num>
                  {`⁦${formatNum(me)} : ${formatNum(them)}⁩`}
                </Txt>
              </Row>
            );
          })}
        </View>
      </Sticker>
    </>
  );
}

const styles = StyleSheet.create({
  row: { borderRadius: 16, borderWidth: 2, borderColor: INK, backgroundColor: '#F7F4FF', paddingHorizontal: 10, paddingVertical: 6 },
  result: { flexDirection: ROW, borderTopWidth: 2, borderColor: LINE, paddingTop: 8 },
});

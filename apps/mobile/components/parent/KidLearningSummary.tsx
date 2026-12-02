import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import type { KidLearningSummary, User } from '@kidsapp/shared';
import { MINT } from '../../constants/themes';
import { api } from '../../lib/api';
import { c } from '../../lib/i18n';
import { AvatarSticker, ProgressBar, Row, Sticker, ToyButton, Txt, toast } from '../ui';

/** Per kid: how the assigned packs are going, what they did on their own, and 3 packs to assign next. */
export function KidLearningSummaries({ kids, onAssigned }: { kids: User[]; onAssigned: () => void }) {
  const [summaries, setSummaries] = useState<Record<string, KidLearningSummary>>({});
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const rows = await Promise.all(kids.map((k) => api.getLearningKidSummary(k._id).then((r) => r.summary).catch(() => null)));
    setSummaries(Object.fromEntries(rows.filter((r): r is KidLearningSummary => !!r).map((r) => [r.kidId, r])));
  }, [kids]);

  useEffect(() => {
    void load();
  }, [load]);

  const assign = async (kid: User, pack: KidLearningSummary['recommended'][number]) => {
    setBusy(`${kid._id}:${pack.id}`);
    try {
      await api.assignLearningPack(pack.id, [...new Set([...pack.assignedKidIds, kid._id])]);
      toast(c.parentPlay.learnAssignedOk.replace('{pack}', pack.title).replace('{name}', kid.displayName));
      await load();
      onAssigned();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'לא הוקצה', 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <View style={{ gap: 12, marginBottom: 18 }}>
      {kids.map((kid) => {
        const s = summaries[kid._id];
        if (!s) return null;
        return (
          <Sticker key={kid._id} tone="calm" pad={14}>
            <Row gap={10} style={{ marginBottom: 8 }}>
              <AvatarSticker avatar={kid.rentalAvatar || kid.avatar} size={40} />
              <View style={{ flex: 1 }}>
                <Txt v="title">{c.parentPlay.learnTitle.replace('{name}', kid.displayName)}</Txt>
                <Txt v="caption" muted>
                  {s.assignedTotal
                    ? c.parentPlay.learnAssigned.replace('{done}', String(s.assignedDone)).replace('{total}', String(s.assignedTotal))
                    : c.parentPlay.learnNoAssigned}
                </Txt>
              </View>
            </Row>
            {s.assignedTotal ? <ProgressBar value={s.assignedDone / s.assignedTotal} color={MINT} height={10} /> : null}
            {s.libraryOpened ? (
              <Txt v="caption" color={MINT} style={{ marginTop: 6 }}>
                🎉 {c.parentPlay.learnOpened}
              </Txt>
            ) : null}
            {s.selfDone.length ? (
              <Txt v="caption" style={{ marginTop: 6 }}>
                {c.parentPlay.learnSelf.replace('{list}', s.selfDone.map((p) => `${p.icon} ${p.title}`).join(' · '))}
              </Txt>
            ) : null}
            {s.recommended.length ? (
              <View style={{ marginTop: 10, gap: 8 }}>
                <Txt v="strong">{c.parentPlay.learnRecommended}</Txt>
                {s.recommended.map((p) => (
                  <Row key={p.id} gap={8}>
                    <Txt size={20}>{p.icon}</Txt>
                    <Txt v="body" style={{ flex: 1 }} numberOfLines={1}>
                      {p.title}
                    </Txt>
                    <ToyButton
                      title={c.parentPlay.learnAssign}
                      size="sm"
                      variant="secondary"
                      icon="plus"
                      loading={busy === `${kid._id}:${p.id}`}
                      onPress={() => assign(kid, p)}
                    />
                  </Row>
                ))}
              </View>
            ) : null}
          </Sticker>
        );
      })}
    </View>
  );
}

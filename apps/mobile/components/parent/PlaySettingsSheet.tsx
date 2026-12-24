import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { NUDGE_HOURS, PET_SHOP_CAPS, resolveKidPlaySettings, type KidPlaySettings, type User } from '@kidsapp/shared';
import { api } from '../../lib/api';
import { c } from '../../lib/i18n';
import { ChoiceChip, Divider, Row, Sheet, Toggle, ToyButton, Txt, toast } from '../ui';

function SettingRow({ title, body, value, onChange }: { title: string; body: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <Row justify="between" gap={12} style={{ paddingVertical: 8 }}>
      <View style={{ flex: 1 }}>
        <Txt v="title">{title}</Txt>
        <Txt v="caption" muted>
          {body}
        </Txt>
      </View>
      <Toggle value={value} onChange={onChange} label={title} />
    </Row>
  );
}

/** Parent controls for one kid's play layer: the daily nudge, Piko's games and Piko's shop. */
export function PlaySettingsSheet({ kid, onClose, onSaved }: { kid: User | null; onClose: () => void; onSaved: (kid: User) => void }) {
  const [draft, setDraft] = useState<KidPlaySettings>(resolveKidPlaySettings(kid?.playSettings));
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (kid) setDraft(resolveKidPlaySettings(kid.playSettings));
  }, [kid]);
  const set = <K extends keyof KidPlaySettings>(key: K, value: KidPlaySettings[K]) => setDraft((d) => ({ ...d, [key]: value }));

  const save = async () => {
    if (!kid) return;
    setSaving(true);
    try {
      const res = await api.updateKid(kid._id, { playSettings: draft });
      onSaved(res.kid);
      toast(c.parentPlay.saved);
      onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'לא נשמר', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      visible={!!kid}
      onClose={onClose}
      title={kid ? c.parentPlay.settingsTitle.replace('{name}', kid.displayName) : ''}
      subtitle={c.parentPlay.settingsSub}
      footer={<ToyButton title="שמירה" icon="check" full loading={saving} onPress={save} />}
    >
      <SettingRow title={c.parentPlay.nudge} body={c.parentPlay.nudgeBody} value={draft.nudge} onChange={(v) => set('nudge', v)} />
      {draft.nudge ? (
        <View style={{ gap: 6, marginBottom: 6 }}>
          <Txt v="caption">{c.parentPlay.nudgeHour}</Txt>
          <Row gap={8} wrap>
            {NUDGE_HOURS.map((h) => (
              <ChoiceChip key={h} label={`${h}:00`} selected={draft.nudgeHour === h} onPress={() => set('nudgeHour', h)} />
            ))}
          </Row>
        </View>
      ) : null}
      <Divider />
      <SettingRow title={c.parentPlay.petGames} body={c.parentPlay.petGamesBody} value={draft.petGames} onChange={(v) => set('petGames', v)} />
      <Divider />
      <SettingRow title={c.parentPlay.petShop} body={c.parentPlay.petShopBody} value={draft.petShop} onChange={(v) => set('petShop', v)} />
      {draft.petShop ? (
        <View style={{ gap: 6 }}>
          <Txt v="caption">{c.parentPlay.petShopCap}</Txt>
          <Row gap={8} wrap>
            {PET_SHOP_CAPS.map((cap) => (
              <ChoiceChip
                key={String(cap)}
                label={cap == null ? c.parentPlay.petShopNoCap : `${cap} 🪙`}
                selected={draft.petShopWeeklyCap === cap}
                onPress={() => set('petShopWeeklyCap', cap)}
              />
            ))}
          </Row>
        </View>
      ) : null}
    </Sheet>
  );
}

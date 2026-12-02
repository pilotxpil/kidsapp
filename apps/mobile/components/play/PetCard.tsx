import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { PET_MAX_NAME, PET_STAGES, type KidPet, type PetActionResult } from '@kidsapp/shared';
import { INK, MINT, WHITE } from '../../constants/themes';
import { api } from '../../lib/api';
import { c } from '../../lib/i18n';
import { useTheme } from '../../lib/theme-context';
import { playSfx } from '../../lib/sfx';
import { presentWinExtras } from '../../lib/play-events';
import { Coin, Field, Pill, ProgressBar, Row, Sheet, Sticker, ToyButton, Txt, toast } from '../ui';
import { PetView } from './PetView';
import { PetShop } from './PetShop';

function moodLine(pet: KidPet): string {
  const map = { hungry: c.play.petHungry, sad: c.play.petSad, happy: c.play.petHappy, excited: c.play.petExcited } as const;
  const emoji = { hungry: ' 🍎', sad: ' 🥺', happy: ' 😊', excited: ' 🤩' } as const;
  return map[pet.mood].replace('{name}', pet.name) + emoji[pet.mood];
}

function Meter({ label, value, color, icon }: { label: string; value: number; color: string; icon: string }) {
  return (
    <View style={{ gap: 3 }}>
      <Row justify="between">
        <Txt v="tiny" muted>
          {icon} {label}
        </Txt>
        <Txt v="tiny" muted num>
          {value}%
        </Txt>
      </Row>
      <ProgressBar value={value / 100} color={color} height={11} />
    </View>
  );
}

/** Home card: Piko, its mood, two meters and the feed/play buttons. Tap for details. */
export function PetCard({
  kidId,
  pet,
  points,
  onChange,
}: {
  kidId: string;
  pet: KidPet;
  points: number;
  onChange: (pet: KidPet, result?: PetActionResult) => void;
}) {
  const { world } = useTheme();
  const [busy, setBusy] = useState<'feed' | 'play' | null>(null);
  const [bump, setBump] = useState(0);
  const [hearts, setHearts] = useState(0);
  const [sheet, setSheet] = useState(false);

  const act = async (kind: 'feed' | 'play') => {
    if (busy) return;
    if (kind === 'feed' && points < pet.feedCost) {
      toast(`צריך ${pet.feedCost} מטבעות כדי להאכיל`, 'error');
      return;
    }
    setBusy(kind);
    try {
      const res = kind === 'feed' ? await api.feedPet(kidId) : await api.playWithPet(kidId);
      onChange(res.pet, res);
      setBump((b) => b + 1);
      setHearts((h) => h + 1);
      playSfx(kind === 'feed' ? 'coin' : 'star3');
      if (res.grewTo != null) presentWinExtras({ petGrewTo: res.grewTo });
    } catch (err) {
      playSfx('error');
      toast(err instanceof Error ? err.message : 'משהו השתבש', 'error');
    } finally {
      setBusy(null);
    }
  };

  const feedDisabled = pet.feedsLeftToday === 0;
  return (
    <>
      <Sticker color={world.accentSoft} pad={14}>
        <Pressable onPress={() => setSheet(true)} accessibilityRole="button" accessibilityLabel={pet.name}>
        <Row gap={12} align="center">
          <PetView stage={pet.stage} mood={pet.mood} size={104} bump={bump} hearts={hearts} equipped={pet.equipped} />
          <View style={{ flex: 1, gap: 6 }}>
            <Row gap={6} wrap>
              <Txt v="h2">{pet.name}</Txt>
              <Pill label={pet.stageName} bg={WHITE} color={INK} />
            </Row>
            <Txt v="caption">{moodLine(pet)}</Txt>
            <Meter label={c.play.petFullness} value={pet.fullness} color="#FF9F1C" icon="🍎" />
            <Meter label={c.play.petJoy} value={pet.joy} color="#FF6FB5" icon="💖" />
          </View>
        </Row>
        </Pressable>
        <Row gap={8} style={{ marginTop: 12 }}>
          <View style={{ flex: 1 }}>
            <ToyButton
              title={feedDisabled ? c.play.petFull : c.play.petFeed}
              variant="gold"
              size="sm"
              full
              lead={feedDisabled ? undefined : <Coin size={16} />}
              trail={feedDisabled ? undefined : <Txt v="caption" num>{pet.feedCost}</Txt>}
              loading={busy === 'feed'}
              disabled={feedDisabled}
              onPress={() => act('feed')}
              sound={false}
            />
          </View>
          <View style={{ flex: 1 }}>
            <ToyButton
              title={pet.canPlayToday ? c.play.petPlay : c.play.petPlayed}
              variant={pet.canPlayToday ? 'primary' : 'quiet'}
              size="sm"
              full
              icon={pet.canPlayToday ? 'heart' : 'check'}
              loading={busy === 'play'}
              disabled={!pet.canPlayToday}
              onPress={() => act('play')}
              sound={false}
            />
          </View>
        </Row>
      </Sticker>
      <PetSheet visible={sheet} onClose={() => setSheet(false)} kidId={kidId} pet={pet} points={points} onChange={onChange} />
    </>
  );
}

function PetSheet({
  visible,
  onClose,
  kidId,
  pet,
  points,
  onChange,
}: {
  visible: boolean;
  onClose: () => void;
  kidId: string;
  pet: KidPet;
  points: number;
  onChange: (pet: KidPet, result?: PetActionResult) => void;
}) {
  const { world } = useTheme();
  const [name, setName] = useState(pet.name);
  const [saving, setSaving] = useState(false);
  const next = PET_STAGES.find((s) => s.stage === pet.stage + 1);
  const span = pet.nextStageXp != null ? pet.nextStageXp - pet.stageXp : 1;
  const progress = pet.nextStageXp != null ? (pet.xp - pet.stageXp) / span : 1;

  const save = async () => {
    if (saving || !name.trim() || name.trim() === pet.name) return;
    setSaving(true);
    try {
      const res = await api.renamePet(kidId, name);
      onChange(res.pet);
      toast(`נעים להכיר, ${res.pet.name}!`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'לא נשמר', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={pet.name} subtitle={c.play.petGrows}>
      <View style={{ alignItems: 'center', gap: 6, marginBottom: 12 }}>
        <PetView stage={pet.stage} mood={pet.mood} size={150} equipped={pet.equipped} />
        <Txt v="title">{c.play.petStage.replace('{stage}', pet.stageName)}</Txt>
      </View>

      {/* Stage path: egg → legend */}
      <Row justify="between" style={{ marginBottom: 8 }}>
        {PET_STAGES.map((s) => {
          const reached = pet.stage >= s.stage;
          return (
            <View key={s.stage} style={{ alignItems: 'center', gap: 4, flex: 1 }}>
              <View
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  borderWidth: 2.5,
                  borderColor: INK,
                  backgroundColor: reached ? (s.stage === pet.stage ? world.accent : MINT) : WHITE,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Txt size={18}>{['🥚', '🐣', '⭐', '🦸', '👑'][s.stage]}</Txt>
              </View>
              <Txt v="tiny" muted={!reached} align="center">
                {s.name}
              </Txt>
            </View>
          );
        })}
      </Row>
      <ProgressBar value={progress} color={world.accent} />
      <Txt v="caption" muted align="center" style={{ marginTop: 6, marginBottom: 16 }}>
        {next ? c.play.petNext.replace('{n}', String(Math.max(0, (pet.nextStageXp ?? 0) - pet.xp))).replace('{stage}', next.name) : c.play.petMax}
      </Txt>

      <PetShop kidId={kidId} pet={pet} points={points} onChange={onChange} />
      <View style={{ height: 18 }} />

      <Field label={c.play.petRename} value={name} onChangeText={setName} maxLength={PET_MAX_NAME} kind="name" />
      <View style={{ height: 10 }} />
      <ToyButton title={c.play.petSave} full onPress={save} loading={saving} disabled={!name.trim() || name.trim() === pet.name} />
    </Sheet>
  );
}

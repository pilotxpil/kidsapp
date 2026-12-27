import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { FAMILY_RIDDLE_MAX_ANSWER, FAMILY_RIDDLE_MAX_PROMPT, FAMILY_RIDDLE_POINTS, type ParentFamilyRiddle, type User } from '@kidsapp/shared';
import { LINE } from '../../constants/themes';
import { api } from '../../lib/api';
import { useErrorHandler } from '../../lib/premium';
import { haptic } from '../../lib/haptics';
import { c } from '../../lib/i18n';
import { ChoiceChip, Dialog, Field, IconToy, Row, SectionTitle, Segmented, Sheet, Sticker, ToyButton, Txt, toast } from '../ui';

type Mode = 'typed' | 'choices';
const EMPTY = { prompt: '', answer: '', wrong: ['', '', ''], points: 10, mode: 'typed' as Mode };

/** Parents write a riddle of their own; it waits on the kids' home until answered. */
export function FamilyRiddlesCard({ kids }: { kids: User[] }) {
  const onError = useErrorHandler();
  const [list, setList] = useState<ParentFamilyRiddle[] | null>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(EMPTY);
  const [kidIds, setKidIds] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setList((await api.getFamilyRiddles()).riddles);
    } catch {
      // older API or offline: hide the card
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  if (!list) return null;
  const name = (id: string) => kids.find((k) => k._id === id)?.displayName ?? '';
  const wrong = draft.mode === 'choices' ? draft.wrong.map((w) => w.trim()).filter(Boolean) : [];
  const ready = !!draft.prompt.trim() && !!draft.answer.trim() && kidIds.length > 0 && (draft.mode === 'typed' || wrong.length > 0);

  const send = async () => {
    if (!ready || sending) return;
    setSending(true);
    try {
      await api.createFamilyRiddle({ kidIds, prompt: draft.prompt.trim(), answer: draft.answer.trim(), ...(wrong.length ? { wrong } : {}), points: draft.points });
      haptic.success();
      toast(c.fam.writeSent);
      setOpen(false);
      setDraft(EMPTY);
      void load();
    } catch (err) {
      onError(err);
    } finally {
      setSending(false);
    }
  };

  const remove = async () => {
    const id = removing;
    setRemoving(null);
    if (!id) return;
    try {
      await api.deleteFamilyRiddle(id);
      void load();
    } catch (err) {
      onError(err);
    }
  };

  return (
    <>
      <SectionTitle title={c.fam.write} />
      <Sticker tone="calm" pad={14}>
        <View style={{ gap: 12 }}>
          <Row gap={12}>
            <Txt size={34}>💌</Txt>
            <Txt v="caption" muted style={{ flex: 1 }}>
              {c.fam.writeSub}
            </Txt>
          </Row>
          <ToyButton
            title={c.fam.writeCta}
            icon="edit"
            full
            onPress={() => {
              setKidIds(kids.map((k) => k._id));
              setOpen(true);
            }}
          />
          {list.slice(0, 4).map((r) => (
            <Row key={r.id} gap={8} align="flex-start" style={styles.row}>
              <Txt size={18}>{r.status === 'won' ? '✅' : r.status === 'missed' ? '💨' : '⏳'}</Txt>
              <View style={{ flex: 1 }}>
                <Txt v="strong" numberOfLines={2}>
                  {r.prompt}
                </Txt>
                <Txt v="caption" muted>
                  {name(r.kidId)} · {r.status === 'won' ? c.fam.writeWon : r.status === 'missed' ? c.fam.writeMissed : c.fam.writeOpen}
                </Txt>
                {r.guesses.length ? (
                  <Txt v="tiny" muted>
                    {c.fam.writeGuesses.replace('{list}', r.guesses.join(', '))}
                  </Txt>
                ) : null}
              </View>
              <IconToy icon="trash" accessibilityLabel={c.fam.writeDelete} onPress={() => setRemoving(r.id)} />
            </Row>
          ))}
        </View>
      </Sticker>

      <Dialog visible={!!removing} title={c.fam.writeDelete} confirmLabel={c.parent.delete} destructive onConfirm={remove} onCancel={() => setRemoving(null)} />

      <Sheet visible={open} onClose={() => setOpen(false)} title={c.fam.writeTitle} footer={<ToyButton title={c.fam.writeSend} full disabled={!ready} loading={sending} onPress={send} />}>
        {kids.length > 1 ? (
          <View style={{ gap: 6 }}>
            <Txt v="caption">{c.fam.writeFor}</Txt>
            <Row gap={8} style={{ flexWrap: 'wrap' }}>
              {kids.map((k) => (
                <ChoiceChip
                  key={k._id}
                  label={k.displayName}
                  selected={kidIds.includes(k._id)}
                  onPress={() => setKidIds((ids) => (ids.includes(k._id) ? ids.filter((x) => x !== k._id) : [...ids, k._id]))}
                />
              ))}
            </Row>
          </View>
        ) : null}
        <Field label={c.fam.writePrompt} placeholder={c.fam.writePromptPh} value={draft.prompt} onChangeText={(prompt) => setDraft((d) => ({ ...d, prompt }))} maxLength={FAMILY_RIDDLE_MAX_PROMPT} multiline />
        <Field label={c.fam.writeAnswer} placeholder={c.fam.writeAnswerPh} value={draft.answer} onChangeText={(answer) => setDraft((d) => ({ ...d, answer }))} maxLength={FAMILY_RIDDLE_MAX_ANSWER} />
        <View style={{ gap: 6 }}>
          <Txt v="caption">{c.fam.writeHow}</Txt>
          <Segmented<Mode>
            options={[
              { value: 'typed', label: c.fam.writeTyped },
              { value: 'choices', label: c.fam.writeChoices },
            ]}
            value={draft.mode}
            onChange={(mode) => setDraft((d) => ({ ...d, mode }))}
          />
          {draft.mode === 'typed' ? (
            <Txt v="tiny" muted>
              {c.fam.writeTypedNote}
            </Txt>
          ) : null}
        </View>
        {draft.mode === 'choices'
          ? draft.wrong.map((w, i) => (
              <Field
                key={i}
                label={c.fam.writeWrong.replace('{n}', String(i + 1))}
                value={w}
                onChangeText={(v) => setDraft((d) => ({ ...d, wrong: d.wrong.map((x, j) => (j === i ? v : x)) }))}
                maxLength={FAMILY_RIDDLE_MAX_ANSWER}
              />
            ))
          : null}
        <View style={{ gap: 6 }}>
          <Txt v="caption">{c.fam.writeCoins}</Txt>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            {FAMILY_RIDDLE_POINTS.map((n) => (
              <ChoiceChip key={n} label={n ? String(n) : c.fam.writeNoCoins} selected={draft.points === n} onPress={() => setDraft((d) => ({ ...d, points: n }))} />
            ))}
          </Row>
        </View>
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  row: { borderTopWidth: 2, borderColor: LINE, paddingTop: 10 },
});

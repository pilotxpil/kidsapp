import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { STICKER_RARITY_LABELS, type FamilyKid, type KidSocial, type StickerTrade, type TradeOptions, type TradeSticker } from '@kidsapp/shared';
import { INK, WHITE } from '../../constants/themes';
import { api } from '../../lib/api';
import { ROW } from '../../lib/dir';
import { haptic } from '../../lib/haptics';
import { c } from '../../lib/i18n';
import { notifyPlayChanged, presentWinExtras } from '../../lib/play-events';
import { playSfx } from '../../lib/sfx';
import { ChoiceChip, Row, Sheet, Sticker, ToyButton, Txt, toast } from '../ui';
import { StickerDisc } from './StickerArt';

function Half({ label, sticker }: { label: string; sticker: TradeSticker }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 4 }}>
      <Txt v="tiny" muted>
        {label}
      </Txt>
      <StickerDisc emoji={sticker.emoji} rarity={sticker.rarity} size={64} />
      <Txt v="caption" align="center" numberOfLines={1}>
        {sticker.name}
      </Txt>
    </View>
  );
}

/** Sticker swaps with siblings, on the album screen. Nothing for an only child. */
export function TradesCard({ kidId, onChanged }: { kidId: string; onChanged: () => void }) {
  const [social, setSocial] = useState<KidSocial | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      setSocial(await api.getKidSocial(kidId));
    } catch {
      // older API or offline: no card
    }
  }, [kidId]);
  useEffect(() => {
    void load();
  }, [load]);

  if (!social?.siblings.length) return null;
  // offers to answer come first
  const pending = social.trades.filter((t) => t.status === 'pending').sort((a, b) => Number(b.to.kidId === kidId) - Number(a.to.kidId === kidId));

  const answer = async (t: StickerTrade, action: 'accept' | 'decline' | 'cancel') => {
    if (busy) return;
    setBusy(`${t.id}:${action}`);
    try {
      const res = await api.answerTrade(kidId, t.id, action);
      if (action === 'accept') {
        haptic.success();
        if (res.sticker) presentWinExtras({ sticker: res.sticker });
        else toast(c.fam.tradeDone);
        onChanged();
      } else {
        toast(action === 'decline' ? c.fam.tradeDeclined : c.fam.tradeCancelled, 'info');
      }
      notifyPlayChanged();
    } catch (err) {
      playSfx('error');
      toast(err instanceof Error ? err.message : 'משהו השתבש', 'error');
    } finally {
      setBusy(null);
      void load();
    }
  };

  return (
    <>
      {pending.map((t) => {
        const forMe = t.to.kidId === kidId;
        return (
          <Sticker key={t.id} color={forMe ? '#FFF4CC' : WHITE} pad={14}>
            <View style={{ gap: 10 }}>
              <Txt v="title" align="center">
                {(forMe ? c.fam.tradeOffer : c.fam.tradeWaiting).replace('{name}', forMe ? t.from.name : t.to.name)}
              </Txt>
              <Row gap={8} align="center">
                <Half label={c.fam.tradeGet} sticker={forMe ? t.give : t.want} />
                <Txt size={28}>🔄</Txt>
                <Half label={c.fam.tradeGive} sticker={forMe ? t.want : t.give} />
              </Row>
              {forMe ? (
                <Row gap={10} justify="center">
                  <ToyButton title={c.fam.tradeAccept} variant="gold" loading={busy === `${t.id}:accept`} onPress={() => answer(t, 'accept')} sound={false} />
                  <ToyButton title={c.fam.tradeDecline} variant="secondary" loading={busy === `${t.id}:decline`} onPress={() => answer(t, 'decline')} />
                </Row>
              ) : (
                <ToyButton title={c.fam.tradeCancel} variant="ghost" size="sm" loading={busy === `${t.id}:cancel`} onPress={() => answer(t, 'cancel')} style={{ alignSelf: 'center' }} />
              )}
            </View>
          </Sticker>
        );
      })}
      <Sticker pad={14} color="#EAF7FF">
        <Row gap={12}>
          <Txt size={34}>🔄</Txt>
          <View style={{ flex: 1 }}>
            <Txt v="title">{c.fam.trades}</Txt>
            <Txt v="caption" muted>
              {c.fam.tradesSub}
            </Txt>
          </View>
          <ToyButton title={c.fam.tradeNew} size="sm" onPress={() => setOpen(true)} style={{ alignSelf: 'center' }} />
        </Row>
      </Sticker>
      <TradeSheet
        visible={open}
        kidId={kidId}
        siblings={social.siblings}
        onClose={() => setOpen(false)}
        onSent={(name) => {
          setOpen(false);
          toast(c.fam.tradeSent.replace('{name}', name));
          void load();
        }}
      />
    </>
  );
}

function TradeSheet({
  visible,
  kidId,
  siblings,
  onClose,
  onSent,
}: {
  visible: boolean;
  kidId: string;
  siblings: FamilyKid[];
  onClose: () => void;
  onSent: (name: string) => void;
}) {
  const [other, setOther] = useState(siblings[0]!.kidId);
  const [options, setOptions] = useState<TradeOptions | null>(null);
  const [want, setWant] = useState<TradeSticker | null>(null);
  const [give, setGive] = useState<TradeSticker | null>(null);
  const [sending, setSending] = useState(false);
  const name = siblings.find((s) => s.kidId === other)?.name ?? '';

  useEffect(() => {
    if (!visible) return;
    let live = true;
    setOptions(null);
    setWant(null);
    setGive(null);
    api
      .getTradeOptions(kidId, other)
      .then((o) => live && setOptions(o))
      .catch((err) => live && toast(err instanceof Error ? err.message : 'משהו השתבש', 'error'));
    return () => {
      live = false;
    };
  }, [visible, other, kidId]);

  const send = async () => {
    if (!want || !give || sending) return;
    setSending(true);
    try {
      await api.offerTrade(kidId, { to: other, give: give.id, want: want.id });
      playSfx('whoosh');
      onSent(name);
    } catch (err) {
      playSfx('error');
      toast(err instanceof Error ? err.message : 'משהו השתבש', 'error');
    } finally {
      setSending(false);
    }
  };

  const mine = want ? (options?.mine ?? []).filter((s) => s.rarity === want.rarity) : [];
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={c.fam.tradeNew}
      footer={<ToyButton title={c.fam.tradeSend} variant="gold" full disabled={!want || !give} loading={sending} onPress={send} />}
    >
      {siblings.length > 1 ? (
        <View style={{ gap: 8 }}>
          <Txt v="title">{c.fam.tradeWith}</Txt>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            {siblings.map((s) => (
              <ChoiceChip key={s.kidId} label={s.name} selected={other === s.kidId} onPress={() => setOther(s.kidId)} />
            ))}
          </Row>
        </View>
      ) : null}
      {options ? (
        <>
          {options.theirs.length ? <Txt v="title">{c.fam.tradeWant}</Txt> : null}
          {options.theirs.length ? (
            <Grid
              list={options.theirs}
              picked={want?.id}
              onPick={(s) => {
                setWant(s);
                if (give && give.rarity !== s.rarity) setGive(null);
              }}
            />
          ) : (
            <Txt v="body" muted align="center">
              {c.fam.tradeWantEmpty.replace('{name}', name)}
            </Txt>
          )}
          {want ? (
            <>
              <Txt v="title">{c.fam.tradePay}</Txt>
              {mine.length ? (
                <Grid list={mine} picked={give?.id} onPick={setGive} newLabel={`${c.fam.tradeNewTo} ל${name}`} />
              ) : (
                <Txt v="body" muted align="center">
                  {c.fam.tradePayEmpty.replace('{rarity}', STICKER_RARITY_LABELS[want.rarity])}
                </Txt>
              )}
            </>
          ) : null}
        </>
      ) : (
        <View style={{ height: 160 }} />
      )}
    </Sheet>
  );
}

function Grid({ list, picked, onPick, newLabel }: { list: TradeSticker[]; picked?: string; onPick: (s: TradeSticker) => void; newLabel?: string }) {
  return (
    <View style={styles.grid}>
      {list.map((s) => (
        <Pressable
          key={s.id}
          onPress={() => {
            haptic.select();
            onPick(s);
          }}
          accessibilityRole="radio"
          accessibilityLabel={s.name}
          accessibilityState={{ checked: picked === s.id }}
          style={[styles.cell, picked === s.id ? styles.on : null]}
        >
          <StickerDisc emoji={s.emoji} rarity={s.rarity} size={54} />
          <Txt v="tiny" align="center" numberOfLines={1}>
            {s.name}
          </Txt>
          <Txt v="tiny" align="center" muted num numberOfLines={1}>
            {newLabel && s.isNew ? newLabel : `×${s.count}`}
          </Txt>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: ROW, flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  cell: { width: 84, alignItems: 'center', gap: 4, borderRadius: 16, borderWidth: 2.5, borderColor: 'transparent', paddingVertical: 8 },
  on: { borderColor: INK, backgroundColor: '#FFE066' },
});

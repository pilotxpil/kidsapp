import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { PET_ITEMS, PET_SLOT_LABELS, type KidPet, type PetActionResult, type PetItemDef, type PetItemSlot } from '@kidsapp/shared';
import { GOLD, INK, MINT, WHITE } from '../../constants/themes';
import { ApiError, api } from '../../lib/api';
import { c } from '../../lib/i18n';
import { useTheme } from '../../lib/theme-context';
import { useErrorHandler } from '../../lib/premium';
import { haptic } from '../../lib/haptics';
import { playSfx } from '../../lib/sfx';
import { ROW } from '../../lib/dir';
import { Coin, CrownToy, Dialog, Row, Segmented, Txt, toast } from '../ui';
import { PetItemArt } from './PetItems';
import { PetView } from './PetView';

/** Piko's shop inside the pet sheet: pick a tab, tap an item to preview, buy or wear it. */
export function PetShop({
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
  const handleError = useErrorHandler();
  const [slot, setSlot] = useState<PetItemSlot>('hat');
  const [buying, setBuying] = useState<PetItemDef | null>(null);
  const [busy, setBusy] = useState(false);
  const items = PET_ITEMS.filter((i) => i.slot === slot);

  const wear = async (item: PetItemDef, on: boolean) => {
    setBusy(true);
    try {
      const res = await api.equipPetItem(kidId, item.slot, on ? item.id : null);
      onChange(res.pet, res);
      haptic.select();
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  };

  const buy = async () => {
    if (!buying) return;
    setBusy(true);
    try {
      const res = await api.buyPetItem(kidId, buying.id);
      onChange(res.pet, res);
      playSfx('cheer');
      haptic.success();
      toast(c.play.shopBought.replace('{item}', buying.name).replace('{name}', pet.name));
      setBuying(null);
    } catch (err) {
      setBuying(null);
      handleError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 12 }}>
      <View>
        <Txt v="h2">{c.play.shopTitle.replace('{name}', pet.name)}</Txt>
        <Txt v="caption" muted>
          {pet.stage === 0 ? c.play.shopEggNote.replace('{name}', pet.name) : c.play.shopSub}
        </Txt>
      </View>
      {!pet.shopEnabled ? (
        <View style={styles.notice}>
          <Txt v="strong" align="center">
            🔒 {c.play.shopClosed}
          </Txt>
        </View>
      ) : pet.shopBudgetLeft != null ? (
        <Txt v="caption" align="center" color={world.accentDark}>
          {c.play.shopBudget.replace('{n}', String(pet.shopBudgetLeft))}
        </Txt>
      ) : null}
      <Segmented<PetItemSlot>
        options={(['hat', 'color', 'acc'] as PetItemSlot[]).map((s) => ({ value: s, label: PET_SLOT_LABELS[s] }))}
        value={slot}
        onChange={setSlot}
      />
      <View style={styles.grid}>
        {items.map((item) => {
          const owned = pet.owned.includes(item.id);
          const worn = pet.equipped[item.slot] === item.id;
          const locked = !!item.premium && !pet.premium;
          return (
            <Pressable
              key={item.id}
              disabled={busy}
              onPress={() => {
                if (owned) void wear(item, !worn);
                else if (!pet.shopEnabled) toast(c.play.shopClosed, 'info');
                else if (pet.shopBudgetLeft != null && item.cost > pet.shopBudgetLeft) toast(c.play.shopBudget.replace('{n}', String(pet.shopBudgetLeft)), 'info');
                else if (locked) handleError(new ApiError(c.play.shopPremium, 402, 'PREMIUM_REQUIRED', 'themes'));
                else if (points < item.cost) toast(`צריך ${item.cost} מטבעות`, 'error');
                else setBuying(item);
              }}
              accessibilityRole="button"
              accessibilityLabel={item.name}
              style={[styles.tile, { borderColor: worn ? MINT : INK, backgroundColor: worn ? '#E6FAF1' : WHITE }]}
            >
              {item.premium ? (
                <View style={styles.premium}>
                  <CrownToy size={14} />
                </View>
              ) : null}
              <View style={styles.art}>
                {item.color ? <View style={[styles.swatch, { backgroundColor: item.color }]} /> : <PetItemArt id={item.id} size={46} />}
              </View>
              <Txt v="tiny" align="center" numberOfLines={1}>
                {item.name}
              </Txt>
              {owned ? (
                <Txt v="tiny" align="center" color={worn ? MINT : world.accentDark}>
                  {worn ? c.play.shopWearing : c.play.shopWear}
                </Txt>
              ) : (
                <Row gap={3} justify="center">
                  <Coin size={13} />
                  <Txt v="tiny" num>
                    {item.cost}
                  </Txt>
                </Row>
              )}
            </Pressable>
          );
        })}
      </View>

      <Dialog
        visible={!!buying}
        title={buying ? c.play.shopBuyTitle.replace('{item}', buying.name) : ''}
        message={buying ? c.play.shopBuyBody.replace('{n}', String(buying.cost)).replace('{name}', pet.name) : ''}
        confirmLabel={c.play.shopBuy}
        loading={busy}
        onConfirm={buy}
        onCancel={() => setBuying(null)}
      >
        {buying ? (
          <View style={{ alignItems: 'center' }}>
            <PetView stage={Math.max(1, pet.stage)} mood="excited" size={130} equipped={{ ...pet.equipped, [buying.slot]: buying.id }} />
          </View>
        ) : null}
      </Dialog>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: ROW, flexWrap: 'wrap', gap: 10, justifyContent: 'center' },
  tile: {
    width: 96,
    borderRadius: 18,
    borderWidth: 2.5,
    paddingVertical: 8,
    paddingHorizontal: 4,
    alignItems: 'center',
    gap: 2,
    boxShadow: `0px 3px 0px ${INK}`,
  },
  art: { height: 50, alignItems: 'center', justifyContent: 'center' },
  swatch: { width: 40, height: 40, borderRadius: 20, borderWidth: 2.5, borderColor: INK },
  notice: { backgroundColor: '#FFF4CC', borderRadius: 14, borderWidth: 2, borderColor: INK, padding: 10 },
  premium: {
    position: 'absolute',
    top: -8,
    left: -6,
    backgroundColor: GOLD,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: INK,
    padding: 3,
    zIndex: 1,
  },
});

import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { STICKER_GOLD_COUNT, STICKER_GOLD_SPARKLES, STICKER_RARITY_LABELS, STICKER_VOLUMES, type AlbumSet, type AlbumSticker, type KidStickerAlbum } from '@kidsapp/shared';
import { useAuth } from '../../lib/auth';
import { api } from '../../lib/api';
import { c } from '../../lib/i18n';
import { useFocusLoad } from '../../hooks/useFocusLoad';
import { ROW } from '../../lib/dir';
import { INK, WHITE } from '../../constants/themes';
import { KidSkyTitle } from '../../components/kid/KidSky';
import { Coin, Dialog, IconToy, KidScreen, ProgressBar, Row, Sticker, Txt } from '../../components/ui';
import { RARITY_LOOK, StickerDisc } from '../../components/play/StickerArt';
import { TradesCard } from '../../components/play/Trades';
import { ScreenSkeleton } from '../../components/ScreenSkeleton';

/** The sticker album: one page per set, missing stickers shown as "?". */
export default function AlbumScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const [album, setAlbum] = useState<KidStickerAlbum | null>(null);
  const [setId, setSetId] = useState<string | null>(null);
  const [volume, setVolume] = useState<number | null>(null);
  const [zoom, setZoom] = useState<AlbumSticker | null>(null);

  const load = useCallback(async () => {
    if (!user?._id) return;
    const res = await api.getStickerAlbum(user._id);
    setAlbum(res.album);
  }, [user?._id]);
  useFocusLoad(load, !!user?._id);

  // Open on the newest album, on the chosen set or the one the kid has the most of there (an empty
  // page first is a letdown). Seasonal sets sit with the first album.
  const volumeOf = (s: AlbumSet) => s.volume ?? 1;
  const volumes = [...new Set(album?.sets.map(volumeOf) ?? [])].sort((a, b) => a - b);
  const shownVolume = volume ?? volumes[volumes.length - 1] ?? 1;
  const shown = album?.sets.filter((s) => volumeOf(s) === shownVolume) ?? [];
  const fullest = shown.reduce<AlbumSet | undefined>((best, s) => (!best || s.owned > best.owned ? s : best), undefined);
  const current: AlbumSet | undefined = shown.find((s) => s.id === setId) ?? fullest;

  return (
    <KidScreen
      compactSky
      sky={
        <Row gap={10} align="center">
          <IconToy icon="back" accessibilityLabel="חזרה" onPress={() => router.back()} />
          <View style={{ flex: 1 }}>
            <KidSkyTitle
              title={c.play.albumTitle}
              sub={album ? c.play.albumSub.replace('{owned}', String(album.owned)).replace('{total}', String(album.total)) : undefined}
            />
          </View>
        </Row>
      }
    >
      {!album ? (
        <ScreenSkeleton cards={3} />
      ) : (
        <>
          {user?._id ? <TradesCard kidId={user._id} onChanged={() => void load()} /> : null}

          {volumes.length > 1 ? (
            <View style={styles.volumes}>
              {volumes.map((v) => (
                <Pressable
                  key={v}
                  onPress={() => setVolume(v)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: v === shownVolume }}
                  style={[styles.volume, v === shownVolume && styles.volumeOn]}
                >
                  <Txt v="caption" align="center">
                    {STICKER_VOLUMES.find((d) => d.volume === v)?.title ?? ''}
                  </Txt>
                </Pressable>
              ))}
            </View>
          ) : null}
          {album.next ? (
            <Txt v="caption" align="center">
              🔒 {c.play.albumNext.replace('{n}', String(album.next.left))}
            </Txt>
          ) : null}

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingVertical: 4 }}>
            {shown.map((s) => {
              const active = s.id === current?.id;
              return (
                <Pressable
                  key={s.id}
                  onPress={() => setSetId(s.id)}
                  accessibilityRole="button"
                  accessibilityLabel={s.title}
                  style={[styles.tab, { backgroundColor: active ? s.color : WHITE, transform: [{ translateY: active ? 0 : 2 }] }]}
                >
                  <Txt size={22}>{s.emoji}</Txt>
                  <Txt v="caption" color={active ? WHITE : INK}>
                    {s.owned}/{s.total}
                  </Txt>
                  {s.complete ? <Txt size={12}>✅</Txt> : null}
                </Pressable>
              );
            })}
          </ScrollView>

          {current ? (
            <Sticker pad={16} color={current.complete ? '#FFF8DD' : WHITE}>
              <Row justify="between" align="center">
                <View style={{ flex: 1 }}>
                  <Txt v="h1">
                    {current.emoji} {current.title}
                  </Txt>
                  {current.event ? (
                    <Txt v="caption" color={current.color}>
                      ✨ {c.play.albumEvent[current.event] ?? ''}
                    </Txt>
                  ) : null}
                </View>
                <Row gap={4} style={styles.bonus}>
                  <Coin size={16} />
                  <Txt v="caption">{current.complete ? c.play.albumSetDone : c.play.albumSetBonus.replace('{n}', String(current.bonus))}</Txt>
                </Row>
              </Row>
              <View style={{ marginVertical: 12 }}>
                <ProgressBar value={current.owned / current.total} color={current.color} />
              </View>
              <View style={styles.grid}>
                {current.stickers.map((st) => (
                  <Pressable
                    key={st.id}
                    onPress={() => st.count > 0 && setZoom(st)}
                    accessibilityRole="button"
                    accessibilityLabel={st.count ? st.name : c.play.albumMissing}
                    style={styles.cell}
                  >
                    <StickerDisc emoji={st.emoji} rarity={st.rarity} size={70} owned={st.count > 0} gold={st.count >= STICKER_GOLD_COUNT} />
                    <Txt v="tiny" align="center" muted={!st.count} numberOfLines={1} style={{ marginTop: 6 }}>
                      {st.count ? st.name : c.play.albumMissing}
                    </Txt>
                    {st.count > 1 ? (
                      <View style={styles.count}>
                        <Txt v="tiny" color={WHITE}>
                          ×{st.count}
                        </Txt>
                      </View>
                    ) : null}
                  </Pressable>
                ))}
              </View>
            </Sticker>
          ) : null}

          <Txt v="caption" muted align="center">
            ⭐ {album.gold ? `${c.play.albumGold.replace('{n}', String(album.gold))} · ` : ''}
            {c.play.albumGoldHow.replace('{n}', String(STICKER_GOLD_SPARKLES))}
          </Txt>

          {album.owned === 0 ? (
            <Txt v="body" muted align="center">
              {c.play.albumEmpty}
            </Txt>
          ) : null}
        </>
      )}

      <Dialog
        visible={!!zoom}
        title={zoom?.name ?? ''}
        message={zoom ? `${STICKER_RARITY_LABELS[zoom.rarity]}${zoom.count > 1 ? ` · ×${zoom.count}` : ''}\n${zoom.count >= STICKER_GOLD_COUNT ? c.play.albumGoldDone : c.play.albumGoldLeft.replace('{n}', String(STICKER_GOLD_COUNT - zoom.count))}` : ''}
        cancelLabel={c.play.close}
        onCancel={() => setZoom(null)}
      >
        {zoom ? (
          <View style={{ alignItems: 'center', paddingVertical: 8 }}>
            <StickerDisc emoji={zoom.emoji} rarity={zoom.rarity} size={130} gold={zoom.count >= STICKER_GOLD_COUNT} />
          </View>
        ) : null}
      </Dialog>
    </KidScreen>
  );
}

const styles = StyleSheet.create({
  volumes: { flexDirection: ROW, flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  volume: { backgroundColor: WHITE, borderRadius: 999, borderWidth: 2, borderColor: INK, paddingHorizontal: 12, paddingVertical: 6 },
  volumeOn: { backgroundColor: '#FFD54A' },
  tab: {
    minWidth: 64,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 18,
    borderWidth: 2.5,
    borderColor: INK,
    alignItems: 'center',
    gap: 2,
    boxShadow: `0px 3px 0px ${INK}`,
  },
  bonus: { backgroundColor: '#FFF4CC', borderRadius: 999, borderWidth: 2, borderColor: INK, paddingHorizontal: 10, paddingVertical: 4 },
  grid: { flexDirection: ROW, flexWrap: 'wrap', justifyContent: 'center', gap: 14 },
  cell: { width: 82, alignItems: 'center' },
  count: {
    position: 'absolute',
    top: -4,
    right: 2,
    backgroundColor: RARITY_LOOK.epic.label,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: INK,
    paddingHorizontal: 6,
  },
});

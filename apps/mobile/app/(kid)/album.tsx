import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { STICKER_RARITY_LABELS, type AlbumSet, type AlbumSticker, type KidStickerAlbum } from '@kidsapp/shared';
import { useAuth } from '../../lib/auth';
import { api } from '../../lib/api';
import { c } from '../../lib/i18n';
import { useFocusLoad } from '../../hooks/useFocusLoad';
import { ROW } from '../../lib/dir';
import { INK, WHITE } from '../../constants/themes';
import { KidSkyTitle } from '../../components/kid/KidSky';
import { Coin, Dialog, IconToy, KidScreen, ProgressBar, Row, Sticker, Txt } from '../../components/ui';
import { RARITY_LOOK, StickerDisc } from '../../components/play/StickerArt';
import { ScreenSkeleton } from '../../components/ScreenSkeleton';

/** The sticker album: one page per set, missing stickers shown as "?". */
export default function AlbumScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const [album, setAlbum] = useState<KidStickerAlbum | null>(null);
  const [setId, setSetId] = useState<string | null>(null);
  const [zoom, setZoom] = useState<AlbumSticker | null>(null);

  const load = useCallback(async () => {
    if (!user?._id) return;
    const res = await api.getStickerAlbum(user._id);
    setAlbum(res.album);
  }, [user?._id]);
  useFocusLoad(load, !!user?._id);

  // Open on the chosen set, else the one the kid has the most of (an empty page first is a letdown).
  const fullest = album?.sets.reduce<AlbumSet | undefined>((best, s) => (!best || s.owned > best.owned ? s : best), undefined);
  const current: AlbumSet | undefined = album?.sets.find((s) => s.id === setId) ?? fullest;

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
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingVertical: 4 }}>
            {album.sets.map((s) => {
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
                      ✨ {c.play.albumEvent}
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
                    <StickerDisc emoji={st.emoji} rarity={st.rarity} size={70} owned={st.count > 0} />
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
        message={zoom ? `${STICKER_RARITY_LABELS[zoom.rarity]}${zoom.count > 1 ? ` · ×${zoom.count}` : ''}` : ''}
        cancelLabel={c.play.close}
        onCancel={() => setZoom(null)}
      >
        {zoom ? (
          <View style={{ alignItems: 'center', paddingVertical: 8 }}>
            <StickerDisc emoji={zoom.emoji} rarity={zoom.rarity} size={130} />
          </View>
        ) : null}
      </Dialog>
    </KidScreen>
  );
}

const styles = StyleSheet.create({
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

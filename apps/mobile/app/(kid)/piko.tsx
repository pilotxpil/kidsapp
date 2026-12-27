import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import {
  PET_CHARS,
  PET_GAMES,
  PET_ITEMS,
  PET_MAX_NAME,
  PET_MISSION_SPARKLES,
  PET_PLACES,
  PET_SLOT_LABELS,
  PET_TRICKS,
  DEFAULT_ROOM,
  activeRiddleEvent,
  petMissionText,
  type FurnitureDef,
  type KidPet,
  type KidPlayHub,
  type PetActionResult,
  type PetCharDef,
  type PetFamilyBoard,
  type PetGameDef,
  type PetGift,
  type PetItemDef,
  type PetItemSlot,
  type PetPlaceDef,
  type PetRoom,
} from '@kidsapp/shared';
import { useAuth } from '../../lib/auth';
import { ApiError, api } from '../../lib/api';
import { useFocusLoad } from '../../hooks/useFocusLoad';
import { useTheme } from '../../lib/theme-context';
import { useErrorHandler } from '../../lib/premium';
import { ScreenCacheKey, readScreenCache, writeScreenCache } from '../../lib/screen-cache';
import { ROW, fromLeft } from '../../lib/dir';
import { haptic } from '../../lib/haptics';
import { c } from '../../lib/i18n';
import { PET_CHAR_IMAGE, PET_GAME_IMAGE, PET_ITEM_IMAGE, petPlaceImage } from '../../lib/pet-images';
import { PLACE_SKY } from '../../lib/pet3d/places';
import { presentWinExtras } from '../../lib/play-events';
import { playSfx } from '../../lib/sfx';
import { GOLD, INK, LINE, MINT, WHITE } from '../../constants/themes';
import {
  CheckBadge,
  Coin,
  CoinChip,
  CrownToy,
  Field,
  GiftBox,
  Icon,
  ProgressBar,
  Row,
  SectionTitle,
  Segmented,
  Sheet,
  Sticker,
  TAB_BAR_SPACE,
  ToyButton,
  Txt,
  formatNum,
  toast,
} from '../../components/ui';
import { ScreenSkeleton } from '../../components/ScreenSkeleton';
import { FamilyBoardList } from '../../components/pet/FamilyBoard';
import { LevelGifts } from '../../components/pet/LevelGifts';
import { Meter, PickTile, Price, SparkleChip, SparkleIcon } from '../../components/pet/PetBits';
import { DuelSection } from '../../components/pet/DuelSection';
import { PetGameModal, type DuelSetup } from '../../components/pet/PetGameModal';
import { RoomTab, placeInRoom } from '../../components/pet/RoomTab';
import { PetStage, type PetStageHandle, type PetTryOn } from '../../components/pet/PetStage';

type Tab = 'games' | 'chars' | 'closet' | 'places' | 'room';
type WorldCache = { pet: KidPet; board: PetFamilyBoard | null };
type Pick = { kind: 'char'; def: PetCharDef } | { kind: 'place'; def: PetPlaceDef } | { kind: 'item'; def: PetItemDef } | { kind: 'furniture'; def: FurnitureDef };

const SLOTS: PetItemSlot[] = ['hat', 'acc', 'color'];

/** Piko's world: the live 3D pet on top, and games, characters, gear and places under it. */
export default function PikoScreen() {
  const { user, patchUser } = useAuth();
  const { world } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const handleError = useErrorHandler();
  const kidId = user?._id ?? '';
  const points = user?.points ?? 0;

  const [data, setData] = useState<WorldCache | null>(() => {
    const own = readScreenCache<WorldCache>(ScreenCacheKey.kidPet);
    if (own) return own;
    const hub = readScreenCache<{ play?: { hub: KidPlayHub | null } }>(ScreenCacheKey.kidHome)?.play?.hub;
    return hub?.pet?.world ? { pet: hub.pet, board: null } : null;
  });
  const [tab, setTab] = useState<Tab>('games');
  const [slot, setSlot] = useState<PetItemSlot>('hat');
  const [pick, setPick] = useState<Pick | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [game, setGame] = useState<PetGameDef | null>(null);
  const [duel, setDuel] = useState<DuelSetup | null>(null);
  const [races, setRaces] = useState(0);
  const [spot, setSpot] = useState('b2');
  const [draft, setDraft] = useState<PetRoom | null>(null);
  const [gifts, setGifts] = useState<PetGift[] | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [focused, setFocused] = useState(true);
  const stage = useRef<PetStageHandle>(null);
  const grewTo = useRef<number | undefined>(undefined);
  const pet = data?.pet ?? null;

  const setPet = useCallback((next: KidPet) => setData((d) => ({ board: d?.board ?? null, pet: next })), []);
  useEffect(() => {
    if (data) writeScreenCache(ScreenCacheKey.kidPet, data);
  }, [data]);

  const ready = useFocusLoad(async () => {
    setData(await api.getPetWorld(kidId));
  }, !!kidId);

  // This screen stays mounted behind the tabs; its 3D view does not.
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      setRaces((n) => n + 1);
      return () => {
        setFocused(false);
        setPick(null);
      };
    }, [])
  );

  const applyPoints = (r: PetActionResult) => {
    if (r.points != null && r.level != null && r.xp != null) patchUser({ points: r.points, level: r.level, xp: r.xp });
  };

  /** One action at a time; errors (and the paywall) go through the shared handler. */
  const act = async (key: string, fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(key);
    try {
      await fn();
    } catch (err) {
      playSfx('error');
      handleError(err);
    } finally {
      setBusy(null);
    }
  };

  const feed = () => {
    if (!pet) return;
    if (points < pet.feedCost) {
      toast(c.pet.feedNeed.replace('{n}', String(pet.feedCost)), 'error');
      return;
    }
    void act('feed', async () => {
      const res = await api.feedPet(kidId);
      stage.current?.feed();
      playSfx('coin');
      setPet(res.pet);
      applyPoints(res);
      if (res.grewTo != null) presentWinExtras({ petGrewTo: res.grewTo });
    });
  };

  /** The day's first cuddle counts as playing with the pet. */
  const cuddled = useRef(false);
  const onTap = () => {
    if (!pet?.canPlayToday || cuddled.current) return;
    cuddled.current = true;
    api
      .playWithPet(kidId)
      .then((res) => {
        setPet(res.pet);
        if (res.grewTo != null) presentWinExtras({ petGrewTo: res.grewTo });
      })
      .catch(() => {
        cuddled.current = false;
      });
  };

  const openGifts = () =>
    act('gifts', async () => {
      const res = await api.openPetGifts(kidId);
      setPet(res.pet);
      setGifts(res.gifts);
    });

  const wear = (item: PetItemDef, on: boolean) =>
    act(item.id, async () => {
      const res = await api.equipPetItem(kidId, item.slot, on ? item.id : null);
      setPick(null);
      setPet(res.pet);
      haptic.select();
    });

  const choose = (next: Pick) => {
    if (!pet) return;
    const w = pet.world;
    if (next.kind === 'furniture') {
      // never owned here: owned pieces are placed right away
    } else if (next.kind === 'item') {
      if (pet.owned.includes(next.def.id)) {
        void wear(next.def, pet.equipped[next.def.slot] !== next.def.id);
        return;
      }
    } else {
      const current = next.kind === 'char' ? w.char : w.place;
      const owned: string[] = next.kind === 'char' ? w.chars : w.places;
      if (current === next.def.id) {
        setPick(null);
        return;
      }
      if (owned.includes(next.def.id)) {
        void act(next.def.id, async () => {
          const res = await api.setPetLook(kidId, next.kind, next.def.id);
          setPick(null);
          setPet(res.pet);
          playSfx('star3', { volume: 0.7 });
        });
        return;
      }
    }
    playSfx('whoosh', { volume: 0.4 });
    setPick((p) => (p?.def.id === next.def.id ? null : next));
  };

  const room = draft ?? pet?.world.room ?? DEFAULT_ROOM;
  /** The room changes at once on screen; saves go one at a time, always with the latest arrangement. */
  const pendingRoom = useRef<PetRoom | null>(null);
  const savingRoom = useRef(false);
  const saveRoom = async (next: PetRoom) => {
    setDraft(next);
    setPick(null);
    pendingRoom.current = next;
    if (savingRoom.current) return;
    savingRoom.current = true;
    try {
      while (pendingRoom.current) {
        const body: PetRoom = pendingRoom.current;
        pendingRoom.current = null;
        const res = await api.savePetRoom(kidId, body);
        if (!pendingRoom.current) {
          setPet(res.pet);
          setDraft(null);
        }
      }
    } catch (err) {
      pendingRoom.current = null;
      setDraft(null);
      handleError(err);
    } finally {
      savingRoom.current = false;
    }
  };

  const buy = () => {
    if (!pick || !pet) return;
    void act('buy', async () => {
      if (pick.kind === 'item') {
        const res = await api.buyPetItem(kidId, pick.def.id);
        setPet(res.pet);
        applyPoints(res);
        toast(c.play.shopBought.replace('{item}', pick.def.name).replace('{name}', res.pet.name));
      } else if (pick.kind === 'furniture') {
        const res = await api.buyFurniture(kidId, pick.def.id);
        setPet(res.pet);
        void saveRoom(placeInRoom(room, spot, pick.def.id));
        toast(c.fam.roomBought.replace('{item}', pick.def.name));
      } else {
        const res = await api.setPetLook(kidId, pick.kind, pick.def.id, true);
        setPet(res.pet);
        toast((pick.kind === 'char' ? c.pet.unlocked : c.pet.placeUnlocked).replace('{name}', pick.kind === 'char' ? res.pet.name : pick.def.name));
      }
      setPick(null);
      playSfx('cheer');
      haptic.success();
      stage.current?.hearts();
    });
  };

  const tryOn = useMemo<PetTryOn | null>(() => {
    if (tab === 'room') return { place: 'room', room: pick?.kind === 'furniture' ? placeInRoom(room, spot, pick.def.id) : room };
    if (!pick || pick.kind === 'furniture') return null;
    if (pick.kind === 'char') return { char: pick.def.id };
    if (pick.kind === 'place') return { place: pick.def.id };
    return { equipped: { [pick.def.slot]: pick.def.id } };
  }, [pick, tab, room, spot]);

  const event = activeRiddleEvent(new Date().toISOString().slice(0, 10))?.id;
  const place = tryOn?.place ?? pet?.world.place ?? 'home';
  const sky = PLACE_SKY[place] ?? world.sky;
  const stageHeight = Math.max(180, Math.min(350, height * 0.37));

  return (
    <View style={{ flex: 1, backgroundColor: world.paper }}>
      {/* ---------------------------------------------- the stage */}
      <LinearGradient colors={[sky[0], sky[1]]} style={{ paddingTop: insets.top + 8 }}>
        <Row justify="between" style={{ paddingHorizontal: 14, zIndex: 2 }}>
          <ToyButton icon="back" size="sm" variant="secondary" onPress={() => router.navigate('/(kid)')} accessibilityLabel="חזרה" />
          <Row gap={8}>
            <SparkleChip value={pet?.world.sparkles ?? 0} />
            <CoinChip points={points} />
          </Row>
        </Row>
        <View style={{ height: stageHeight, marginTop: -14 }}>
          {pet && focused && !game ? <PetStage ref={stage} pet={pet} tryOn={tryOn} height="100%" onTap={onTap} /> : null}
          {pet && pet.stage > 0 && tab !== 'room' ? (
            <View pointerEvents="box-none" style={[styles.tricks, fromLeft(10)]}>
              {PET_TRICKS.map((t) => {
                const locked = pet.world.level < t.level;
                return (
                  <Pressable
                    key={t.id}
                    onPress={() => {
                      haptic.tap();
                      if (locked) {
                        toast(c.pet.trickLocked.replace('{trick}', t.name).replace('{n}', String(t.level)), 'info');
                        return;
                      }
                      stage.current?.play(t.id);
                      playSfx(t.id === 'dance' ? 'star2' : 'whoosh', { volume: 0.6 });
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={t.name}
                    hitSlop={3}
                    style={({ pressed }) => [styles.trick, locked ? { backgroundColor: 'rgba(255,255,255,0.55)' } : null, pressed ? { transform: [{ scale: 0.92 }] } : null]}
                  >
                    <Txt size={17} align="center" style={{ opacity: locked ? 0.4 : 1 }}>
                      {t.emoji}
                    </Txt>
                    {locked ? (
                      <View style={styles.trickLock}>
                        <Txt size={9} num align="center" color={WHITE}>
                          {t.level}
                        </Txt>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </View>
      </LinearGradient>

      {/* ---------------------------------------------- tabs, then whatever the tab holds */}
      <View style={[styles.panel, { backgroundColor: world.paper }]}>
        <Segmented<Tab>
          options={[
            { value: 'games', label: c.pet.tabGames },
            { value: 'chars', label: c.pet.tabChars },
            { value: 'closet', label: c.pet.tabCloset },
            { value: 'places', label: c.pet.tabPlaces },
            // missing only when the API is older than the app
            ...(pet?.world.room ? [{ value: 'room' as const, label: c.fam.tabRoom }] : []),
          ]}
          value={tab}
          onChange={(t) => {
            setTab(t);
            setPick(null);
          }}
        />
      </View>

      <ScrollView
        key={tab}
        style={{ flex: 1 }}
        contentContainerStyle={{ width: '100%', maxWidth: 640, alignSelf: 'center', padding: 16, paddingTop: 14, gap: 14, paddingBottom: TAB_BAR_SPACE + insets.bottom + (pick ? 90 : 0) }}
        showsVerticalScrollIndicator={false}
      >
        {!pet ? (
          <ScreenSkeleton cards={ready ? 1 : 3} />
        ) : tab === 'room' ? (
          <RoomTab
            pet={pet}
            room={room}
            spot={spot}
            tryingId={pick?.def.id}
            busy={busy === 'room'}
            onSpot={(id) => {
              setSpot(id);
              setPick(null);
            }}
            onChange={(next) => {
              playSfx('star1', { volume: 0.5 });
              void saveRoom(next);
            }}
            onTry={(def) => choose({ kind: 'furniture', def })}
            onLive={() => choose({ kind: 'place', def: PET_PLACES.find((p) => p.id === 'room')! })}
          />
        ) : tab === 'games' ? (
          <GamesTab
            duels={
              <DuelSection
                kidId={kidId}
                refreshKey={races}
                onRace={(d) => {
                  setDuel(d);
                  setGame(PET_GAMES.find((g) => g.id === 'run')!);
                }}
              />
            }
            pet={pet} board={data?.board ?? null} kidId={kidId} onPlay={setGame} onGifts={openGifts} opening={busy === 'gifts'}>
          <View>
            <Row gap={8} justify="between">
              <Pressable onPress={() => setRenaming(true)} accessibilityRole="button" accessibilityLabel={c.pet.rename} hitSlop={6} style={{ flexShrink: 1 }}>
                <Row gap={6}>
                  <Txt v="h1" numberOfLines={1} style={{ flexShrink: 1 }}>
                    {pet.name}
                  </Txt>
                  <Icon name="edit" size={16} color={INK} />
                </Row>
              </Pressable>
              <View style={[styles.rank, { backgroundColor: pet.world.rank ? pet.world.rank.color : WHITE }]}>
                <Txt v="caption" num color={pet.world.rank && pet.world.rank.id !== 'legend' && pet.world.rank.id !== 'ice' ? WHITE : INK}>
                  {pet.world.rank?.name ?? pet.stageName} · {c.pet.level.replace('{n}', String(pet.world.level))}
                </Txt>
              </View>
            </Row>
            <Row gap={10} style={{ marginTop: 6 }}>
              <View style={{ flex: 1, gap: 3 }}>
                <ProgressBar value={pet.world.levelXp / pet.world.levelNeed} color="#A45BFF" height={13} />
                <Row justify="between">
                  <Txt v="tiny" muted num>
                    {c.pet.toLevel.replace('{n}', String(pet.world.levelNeed - pet.world.levelXp))}
                  </Txt>
                  <Txt v="tiny" muted num>
                    {c.pet.next.replace('{n}', String(pet.world.nextRank.level)).replace('{name}', pet.world.nextRank.name)}
                  </Txt>
                </Row>
              </View>
            </Row>
            <Row gap={10} style={{ marginTop: 6 }}>
              <Meter label={c.play.petFullness} value={pet.fullness} color="#FF9F1C" icon="🍎" />
              <Meter label={c.play.petJoy} value={pet.joy} color="#FF6FB5" icon="💖" />
              <ToyButton
                title={pet.feedsLeftToday === 0 ? c.play.petFull : c.play.petFeed}
                variant="gold"
                size="sm"
                lead={pet.feedsLeftToday === 0 ? undefined : <Coin size={16} />}
                trail={pet.feedsLeftToday === 0 ? undefined : <Txt v="caption" num>{pet.feedCost}</Txt>}
                loading={busy === 'feed'}
                disabled={pet.feedsLeftToday === 0}
                onPress={feed}
                sound={false}
                style={{ alignSelf: 'center' }}
              />
            </Row>
          </View>
          </GamesTab>
        ) : tab === 'chars' ? (
          <>
            <Txt v="caption" muted align="center">
              {c.pet.charsSub}
            </Txt>
            <View style={styles.grid}>
              {PET_CHARS.map((d) => (
                <PickTile
                  key={d.id}
                  width="47%"
                  imageHeight={104}
                  image={PET_CHAR_IMAGE[d.id]}
                  title={d.name}
                  selected={pet.world.char === d.id}
                  trying={pick?.def.id === d.id}
                  footer={<LookFooter def={d} owned={pet.world.chars.includes(d.id)} current={pet.world.char === d.id} level={pet.world.level} currentLabel={c.pet.using} note={d.tagline} />}
                  onPress={() => choose({ kind: 'char', def: d })}
                />
              ))}
            </View>
          </>
        ) : tab === 'places' ? (
          <>
            <Txt v="caption" muted align="center">
              {c.pet.placesSub.replace('{name}', pet.name)}
            </Txt>
            <View style={styles.grid}>
              {PET_PLACES.map((d) => (
                <PickTile
                  key={d.id}
                  width="47%"
                  imageHeight={100}
                  bg={(PLACE_SKY[d.id] ?? world.sky)[1]}
                  image={petPlaceImage(d.id, world.scenery)}
                  title={d.name}
                  selected={pet.world.place === d.id}
                  trying={pick?.def.id === d.id}
                  footer={<LookFooter def={d} owned={pet.world.places.includes(d.id)} current={pet.world.place === d.id} level={pet.world.level} currentLabel={c.pet.living} />}
                  onPress={() => choose({ kind: 'place', def: d })}
                />
              ))}
            </View>
          </>
        ) : (
          <>
            <Segmented<PetItemSlot> options={SLOTS.map((s) => ({ value: s, label: PET_SLOT_LABELS[s] }))} value={slot} onChange={setSlot} />
            <Txt v="caption" muted align="center">
              {!pet.shopEnabled ? `🔒 ${c.play.shopClosed}` : pet.shopBudgetLeft != null ? c.play.shopBudget.replace('{n}', String(pet.shopBudgetLeft)) : pet.stage === 0 ? c.play.shopEggNote.replace('{name}', pet.name) : c.pet.closetSub}
            </Txt>
            {event === 'purim' ? (
              <Txt v="caption" align="center" color="#A45BFF">
                🎭 {c.fam.closetEvent}
              </Txt>
            ) : null}
            <View style={styles.grid}>
              {PET_ITEMS.filter((i) => i.slot === slot && (!i.event || i.event === event || pet.owned.includes(i.id))).map((item) => {
                const owned = pet.owned.includes(item.id);
                const worn = pet.equipped[item.slot] === item.id;
                return (
                  <PickTile
                    key={item.id}
                    width="30.5%"
                    imageHeight={62}
                    image={PET_ITEM_IMAGE[item.id]}
                    swatch={item.color}
                    title={item.name}
                    selected={worn}
                    trying={pick?.def.id === item.id}
                    badge={
                      item.premium ? (
                        <View style={styles.premium}>
                          <CrownToy size={14} />
                        </View>
                      ) : null
                    }
                    footer={
                      owned ? (
                        <Txt v="tiny" align="center" color={worn ? MINT : world.accentDark}>
                          {worn ? c.play.shopWearing : c.play.shopWear}
                        </Txt>
                      ) : (
                        <Price amount={item.cost} sparkles={item.sparkles} />
                      )
                    }
                    onPress={() => choose({ kind: 'item', def: item })}
                  />
                );
              })}
            </View>
          </>
        )}
      </ScrollView>

      {pick && pet ? <BuyBar pick={pick} pet={pet} points={points} busy={busy === 'buy'} onBuy={buy} onCancel={() => setPick(null)} onPremium={() => handleError(new ApiError(c.play.shopPremium, 402, 'PREMIUM_REQUIRED', 'themes'))} /> : null}

      {pet && game ? (
        <PetGameModal
          kidId={kidId}
          game={game}
          pet={pet}
          board={data?.board ?? null}
          duel={duel ?? undefined}
          onReport={(r) => {
            setData({ pet: r.pet, board: r.board });
            if (r.grewTo != null) grewTo.current = r.grewTo;
          }}
          onClose={() => {
            setGame(null);
            if (duel) setRaces((n) => n + 1);
            setDuel(null);
            if (grewTo.current != null) presentWinExtras({ petGrewTo: grewTo.current });
            grewTo.current = undefined;
          }}
        />
      ) : null}
      <LevelGifts
        gifts={gifts}
        onClose={() => setGifts(null)}
        onWear={(item) => {
          setGifts(null);
          void wear(item, true);
        }}
      />
      {pet ? <RenameSheet visible={renaming} pet={pet} kidId={kidId} onClose={() => setRenaming(false)} onSaved={setPet} /> : null}
    </View>
  );
}

function GamesTab({
  pet,
  board,
  kidId,
  onPlay,
  onGifts,
  opening,
  duels,
  children,
}: {
  pet: KidPet;
  board: PetFamilyBoard | null;
  kidId: string;
  onPlay: (g: PetGameDef) => void;
  onGifts: () => void;
  opening: boolean;
  /** Races against siblings, right under the pet's status. */
  duels: React.ReactNode;
  /** The pet's status (name, level, feeding), between the gifts and the games. */
  children: React.ReactNode;
}) {
  const w = pet.world;
  const [boardGame, setBoardGame] = useState(PET_GAMES[0]!.id);
  const rows = board?.[boardGame] ?? [];
  const left = w.missions.filter((m) => !m.done).length;
  return (
    <>
      {w.giftsWaiting > 0 ? (
        <Animated.View entering={FadeInDown}>
          <Sticker color="#F3EAFF" pad={12}>
            <Row gap={12}>
              <GiftBox size={50} color="#A45BFF" />
              <View style={{ flex: 1 }}>
                <Txt v="title" num>
                  {w.giftsWaiting === 1 ? c.pet.giftsOne : c.pet.gifts.replace('{n}', String(w.giftsWaiting))}
                </Txt>
                <Txt v="caption" muted>
                  {c.pet.giftsSub}
                </Txt>
              </View>
              <ToyButton title={c.pet.giftsOpen} size="sm" variant="gold" loading={opening} onPress={onGifts} style={{ alignSelf: 'center' }} />
            </Row>
          </Sticker>
        </Animated.View>
      ) : null}

      {children}

      {!w.gamesEnabled ? (
        <Sticker color="#FFF4CC">
          <Txt v="title" align="center">
            🔒 {c.pet.gamesClosed}
          </Txt>
        </Sticker>
      ) : (
        <>
          <Row gap={6} justify="center">
            <SparkleIcon size={18} />
            <Txt v="caption" num>
              {w.gameSparklesLeft > 0 ? c.pet.sparklesLeft.replace('{n}', String(w.gameSparklesLeft)) : c.pet.sparklesDone}
            </Txt>
          </Row>
          {duels}
          {PET_GAMES.map((g) => (
            <Sticker key={g.id} pad={0}>
              <Pressable onPress={() => onPlay(g)} accessibilityRole="button" accessibilityLabel={g.name} style={{ borderTopLeftRadius: 19, borderTopRightRadius: 19, overflow: 'hidden' }}>
                <Image source={PET_GAME_IMAGE[g.id]} style={{ width: '100%', height: 138 }} resizeMode="cover" />
              </Pressable>
              <Row gap={10} style={{ padding: 12 }}>
                <View style={{ flex: 1 }}>
                  <Txt v="h2">{g.name}</Txt>
                  <Txt v="caption" muted num numberOfLines={1}>
                    {w.best[g.id] ? `🏆 ${c.pet.record.replace('{n}', formatNum(w.best[g.id]))} ${g.unit}` : g.tagline}
                  </Txt>
                </View>
                <ToyButton title={c.pet.play} size="md" variant="gold" onPress={() => onPlay(g)} style={{ alignSelf: 'center' }} />
              </Row>
            </Sticker>
          ))}
        </>
      )}

      <SectionTitle title={c.pet.missions} />
      <Sticker>
        <View style={{ gap: 10 }}>
          <Txt v="caption" muted num>
            {left === 0 ? `🎉 ${c.pet.missionsFinished}` : c.pet.missionsSub.replace('{n}', String(PET_MISSION_SPARKLES))}
          </Txt>
          {w.missions.map((m) => (
            <Row key={m.id} gap={10}>
              {m.done ? <CheckBadge size={26} /> : <View style={styles.todo} />}
              <View style={{ flex: 1, gap: 4 }}>
                <Txt v="body" num muted={m.done}>
                  {petMissionText(m)}
                </Txt>
                {!m.done && m.target > 1 ? <ProgressBar value={m.progress / m.target} color="#A45BFF" height={10} /> : null}
              </View>
              {m.done ? null : <Price amount={PET_MISSION_SPARKLES} sparkles />}
            </Row>
          ))}
        </View>
      </Sticker>

      {w.gamesEnabled && board ? (
        <>
          <SectionTitle title={c.pet.board} />
          <Sticker>
            <View style={{ gap: 10 }}>
              <Segmented options={PET_GAMES.map((g) => ({ value: g.id, label: c.fam.boardTabs[g.id] }))} value={boardGame} onChange={setBoardGame} />
              {rows.length ? (
                <FamilyBoardList rows={rows} meId={kidId} unit={PET_GAMES.find((g) => g.id === boardGame)!.unit} />
              ) : (
                <Txt v="body" muted align="center">
                  {c.pet.boardEmpty}
                </Txt>
              )}
            </View>
          </Sticker>
        </>
      ) : null}
    </>
  );
}

function LookFooter({
  def,
  owned,
  current,
  level,
  currentLabel,
  note,
}: {
  def: PetCharDef | PetPlaceDef;
  owned: boolean;
  current: boolean;
  level: number;
  currentLabel: string;
  note?: string;
}) {
  const { world } = useTheme();
  return (
    <>
      {note ? (
        <Txt v="tiny" muted align="center" numberOfLines={1}>
          {note}
        </Txt>
      ) : null}
      {current ? (
        <Txt v="tiny" align="center" color="#11915D">
          {currentLabel} ✓
        </Txt>
      ) : owned ? (
        <Txt v="tiny" align="center" color={world.accentDark}>
          {c.pet.choose}
        </Txt>
      ) : (
        <Row gap={8} justify="center">
          <Price amount={def.cost} sparkles />
          {level < def.level ? (
            <Txt v="tiny" num muted>
              🔒 {c.pet.lockedAt.replace('{n}', String(def.level))}
            </Txt>
          ) : null}
        </Row>
      )}
    </>
  );
}

/** Slides up while the kid tries on something new: what it costs, or what is still missing. */
function BuyBar({
  pick,
  pet,
  points,
  busy,
  onBuy,
  onCancel,
  onPremium,
}: {
  pick: Pick;
  pet: KidPet;
  points: number;
  busy: boolean;
  onBuy: () => void;
  onCancel: () => void;
  onPremium: () => void;
}) {
  const insets = useSafeAreaInsets();
  const item = pick.kind === 'item' ? pick.def : null;
  const withSparkles = !item || !!item.sparkles;
  const cost = pick.def.cost;
  const premium = !!item?.premium && !pet.premium;
  let missing: string | null = null;
  if (pick.kind !== 'item' && pet.world.level < pick.def.level) missing = c.pet.needLevel.replace('{n}', String(pick.def.level));
  else if (withSparkles && pet.world.sparkles < cost) missing = c.pet.needSparkles.replace('{n}', formatNum(cost - pet.world.sparkles));
  else if (item && !item.sparkles && !pet.shopEnabled) missing = c.play.shopClosed;
  else if (item && !item.sparkles && !premium && pet.shopBudgetLeft != null && cost > pet.shopBudgetLeft) missing = c.play.shopBudget.replace('{n}', String(pet.shopBudgetLeft));
  else if (item && !item.sparkles && !premium && points < cost) missing = c.pet.needCoins.replace('{n}', formatNum(cost - points));
  return (
    <Animated.View entering={FadeInDown.duration(180)} exiting={FadeOutDown.duration(140)} style={[styles.buyBar, { bottom: TAB_BAR_SPACE - 14 + insets.bottom }]}>
      <Row gap={10}>
        <Pressable onPress={onCancel} hitSlop={10} accessibilityRole="button" accessibilityLabel="ביטול">
          <Icon name="x" size={20} color={INK} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Txt v="tiny" muted>
            {c.pet.tryingOn}
          </Txt>
          <Txt v="title" numberOfLines={1}>
            {pick.def.name}
          </Txt>
          {missing ? (
            <Txt v="tiny" num color="#CC2C3D">
              {missing}
            </Txt>
          ) : null}
        </View>
        {missing ? null : premium ? (
          <ToyButton size="md" variant="gold" title={c.play.shopPremium} lead={<CrownToy size={18} />} onPress={onPremium} style={{ alignSelf: 'center' }} />
        ) : (
          <ToyButton
            size="md"
            variant="gold"
            title={pick.kind === 'item' ? c.play.shopBuy : c.pet.unlock}
            lead={withSparkles ? <SparkleIcon size={18} /> : <Coin size={18} />}
            trail={<Txt v="button" num>{formatNum(cost)}</Txt>}
            loading={busy}
            onPress={onBuy}
            sound={false}
            style={{ alignSelf: 'center' }}
          />
        )}
      </Row>
    </Animated.View>
  );
}

function RenameSheet({ visible, pet, kidId, onClose, onSaved }: { visible: boolean; pet: KidPet; kidId: string; onClose: () => void; onSaved: (pet: KidPet) => void }) {
  const [name, setName] = useState(pet.name);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (visible) setName(pet.name);
  }, [visible, pet.name]);
  const same = !name.trim() || name.trim() === pet.name;
  const save = async () => {
    if (saving || same) return;
    setSaving(true);
    try {
      const res = await api.renamePet(kidId, name);
      onSaved(res.pet);
      toast(`נעים להכיר, ${res.pet.name}!`);
      onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'לא נשמר', 'error');
    } finally {
      setSaving(false);
    }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={c.pet.renameTitle}>
      <Image source={PET_CHAR_IMAGE[pet.world.char]} style={{ width: 120, height: 120, alignSelf: 'center' }} resizeMode="contain" />
      <Field label={c.play.petRename} value={name} onChangeText={setName} maxLength={PET_MAX_NAME} kind="name" />
      <ToyButton title={c.play.petSave} full onPress={save} loading={saving} disabled={same} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  tricks: { position: 'absolute', top: 26, bottom: 8, justifyContent: 'center', gap: 6 },
  trick: { width: 36, height: 36, borderRadius: 18, borderWidth: 2.5, borderColor: INK, backgroundColor: WHITE, alignItems: 'center', justifyContent: 'center' },
  trickLock: { position: 'absolute', bottom: -5, right: -5, minWidth: 17, height: 17, borderRadius: 9, backgroundColor: INK, justifyContent: 'center', paddingHorizontal: 3 },
  panel: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 2, borderTopWidth: 3, borderColor: INK },
  rank: { borderWidth: 2.5, borderColor: INK, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 3 },
  grid: { flexDirection: ROW, flexWrap: 'wrap', gap: 12, justifyContent: 'center' },
  premium: { backgroundColor: GOLD, borderRadius: 999, borderWidth: 2, borderColor: INK, padding: 3 },
  todo: { width: 26, height: 26, borderRadius: 13, borderWidth: 2.5, borderColor: LINE, backgroundColor: WHITE },
  buyBar: {
    position: 'absolute',
    alignSelf: 'center',
    width: '94%',
    maxWidth: 600,
    backgroundColor: WHITE,
    borderWidth: 3,
    borderColor: INK,
    borderRadius: 22,
    padding: 12,
    boxShadow: `0px 5px 0px ${INK}`,
  } as ViewStyle,
});

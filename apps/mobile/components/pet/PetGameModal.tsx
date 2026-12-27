import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Image, Modal, PanResponder, Platform, Pressable, ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { FadeIn, FadeOut, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  PET_BOOSTS,
  PET_GAME_SPARKLES_PER_RUN,
  PET_MISSIONS_BONUS_SPARKLES,
  PET_MISSION_SPARKLES,
  type DuelResult,
  petMissionText,
  type KidPet,
  type PetBoostId,
  type PetFamilyBoard,
  type PetGameDef,
  type PetRunReport,
  type PetRunResult,
} from '@kidsapp/shared';
import { GOLD, INK, MINT, WHITE } from '../../constants/themes';
import { api, type DuelReport, type DuelRun } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { ROW } from '../../lib/dir';
import { c } from '../../lib/i18n';
import { haptic } from '../../lib/haptics';
import { PET_CHAR_IMAGE, PET_GAME_IMAGE } from '../../lib/pet-images';
import { playSfx } from '../../lib/sfx';
import { disposeTree } from '../../lib/pet3d/kit';
import { createPetGame } from '../../lib/pet3d/games';
import { RunGame, type GhostRun } from '../../lib/pet3d/games';
import type { GameStatus, PetGame, Swipe } from '../../lib/pet3d/games/base';
import { Confetti } from '../animations/Confetti';
import { ProgressBar, Row, ToyButton, Txt, formatNum, toast } from '../ui';
import { FamilyBoardList } from './FamilyBoard';
import { GlSurface, canUse3D, type GlDriver } from './GlSurface';
import { SparkleChip, SparkleIcon } from './PetBits';

type Phase = 'menu' | 'count' | 'play' | 'pause' | 'over';
type Report = { pet: KidPet; board: PetFamilyBoard; result: PetRunResult; grewTo?: number };

/** A race against a sibling: the same seed for both, and their ghost when answering. */
export interface DuelSetup {
  rival: string;
  seed: number;
  ghost?: GhostRun;
  /** Their distance, when answering. */
  target?: number;
  submit: (run: DuelRun, trace: number[]) => Promise<DuelReport>;
}

const START: GameStatus = { score: 0, sparkles: 0, shield: false, magnet: false };
const SWIPE_PX = 22;
const WEB_TOUCH = (Platform.OS === 'web' ? { touchAction: 'none', userSelect: 'none' } : null) as ViewStyle | null;

/**
 * A mini game from start to finish: the menu with one-run boosts, a countdown, the run with its
 * HUD, and the results. The GL view stays mounted, each run only swaps the scene.
 */
export function PetGameModal({
  kidId,
  game,
  pet,
  board,
  duel,
  onReport,
  onClose,
}: {
  kidId: string;
  game: PetGameDef;
  pet: KidPet;
  board: PetFamilyBoard | null;
  duel?: DuelSetup;
  onReport: (r: Report) => void;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const [failed, setFailed] = useState(!canUse3D());
  const [phase, setPhase] = useState<Phase>('menu');
  const [count, setCount] = useState(3);
  const [status, setStatus] = useState<GameStatus>(START);
  const [shout, setShout] = useState<{ text: string; n: number } | null>(null);
  const [boosts, setBoosts] = useState<PetBoostId[]>([]);
  const [result, setResult] = useState<PetRunResult | null>(null);
  const [duelResult, setDuelResult] = useState<DuelResult | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const run = useRef<PetGame | null>(null);
  const driver = useRef<GlDriver | null>(null);
  const report = useRef<PetRunReport | null>(null);
  const used = useRef<PetBoostId[]>([]);
  const steer = useRef(0);
  const size = useRef({ w: 390, h: 760 });
  const phaseRef = useRef<Phase>('menu');
  phaseRef.current = phase;
  const swipes = game.id === 'run' || game.id === 'gates';
  const cap = Math.min(PET_GAME_SPARKLES_PER_RUN, pet.world.gameSparklesLeft);

  const send = useCallback(async () => {
    const body = report.current;
    if (!body) return;
    setSaving(true);
    setSaveFailed(false);
    try {
      const g = run.current;
      const { score, sparkles, seconds } = body;
      const res: Report & { duel?: DuelResult } = duel
        ? await duel.submit({ score, sparkles, seconds }, g instanceof RunGame ? g.trace : [])
        : await api.reportPetRun(kidId, body);
      report.current = null;
      if (res.duel) setDuelResult(res.duel);
      setResult(res.result);
      onReport(res);
      if (res.duel ? res.duel.outcome === 'win' : res.result.newRecord) {
        playSfx('cheer');
        haptic.success();
      } else {
        playSfx('complete', { volume: 0.7 });
      }
    } catch (err) {
      setSaveFailed(true);
      toast(err instanceof Error ? err.message : c.pet.saveFailed, 'error');
    } finally {
      setSaving(false);
    }
  }, [kidId, onReport, duel]);

  const end = useCallback(() => {
    const g = run.current;
    if (!g || phaseRef.current === 'over') return;
    g.running = false;
    const { score, sparkles } = g.result;
    setStatus((s) => ({ ...s, score, sparkles }));
    report.current = { game: game.id, score, sparkles, seconds: Math.round(g.seconds), boosts: used.current };
    setPhase('over');
    void send();
  }, [game.id, send]);
  const endRef = useRef(end);
  endRef.current = end;

  /** A fresh world, frozen until `running` is set. */
  const build = useCallback(
    (withBoosts: PetBoostId[]) => {
      if (failed) return;
      const old = run.current;
      try {
        const g = createPetGame(game.id, {
          look: { char: pet.world.char, stage: pet.stage, equipped: pet.equipped },
          aspect: size.current.w / size.current.h,
          boosts: withBoosts,
          sparkleCap: cap,
          grade: user?.grade,
          ...(duel ? { seed: duel.seed, ghost: duel.ghost } : {}),
          hooks: {
            status: setStatus,
            shout: (text) => setShout((s) => ({ text, n: (s?.n ?? 0) + 1 })),
            sfx: (name, volume) => void playSfx(name, volume ? { volume } : undefined),
            haptic: (kind) => (kind === 'hit' ? haptic.press() : haptic.select()),
            over: () => endRef.current(),
          },
        });
        run.current = g;
        driver.current = {
          scene: g.scene,
          camera: g.camera,
          setAspect: (a) => g.setAspect(a),
          update: (dt) => {
            if (steer.current) g.drag(steer.current * dt * 0.95);
            // a paused run stands still completely
            if (phaseRef.current !== 'pause') g.update(dt);
          },
        };
        if (old) disposeTree(old.scene);
      } catch {
        setFailed(true);
      }
    },
    [failed, game.id, pet, cap, duel, user?.grade]
  );

  useEffect(() => {
    build([]);
    return () => {
      if (run.current) disposeTree(run.current.scene);
      run.current = null;
      driver.current = null;
    };
    // one world for the menu; later runs build their own
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const start = () => {
    used.current = boosts;
    setBoosts([]);
    setResult(null);
    setSaveFailed(false);
    setShout(null);
    setStatus(START);
    build(used.current);
    setCount(3);
    setPhase('count');
  };

  useEffect(() => {
    if (phase !== 'count') return;
    if (count === 0) {
      setPhase('play');
      setShout((s) => ({ text: c.pet.go, n: (s?.n ?? 0) + 1 }));
      playSfx('star4', { volume: 0.8 });
      if (run.current) run.current.running = true;
      return;
    }
    playSfx('tap', { volume: 0.7 });
    const t = setTimeout(() => setCount((n) => n - 1), 650);
    return () => clearTimeout(t);
  }, [phase, count]);

  useEffect(() => {
    if (!shout) return;
    const t = setTimeout(() => setShout(null), 1100);
    return () => clearTimeout(t);
  }, [shout]);

  const pause = useCallback(() => {
    if (phaseRef.current !== 'play') return;
    if (run.current) run.current.running = false;
    steer.current = 0;
    setPhase('pause');
  }, []);
  const resume = () => {
    setCount(3);
    setPhase('count');
  };

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') pause();
    });
    return () => sub.remove();
  }, [pause]);

  // Computers: arrows (and space to jump).
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const SWIPES: Record<string, Swipe> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', ' ': 'up' };
    const down = (e: KeyboardEvent) => {
      if (phaseRef.current !== 'play') return;
      if (e.key === 'Escape') return pause();
      const dir = SWIPES[e.key];
      if (!dir) return;
      e.preventDefault();
      if (swipes) {
        if (!e.repeat) run.current?.swipe(dir);
      } else if (dir === 'left' || dir === 'right') steer.current = dir === 'left' ? -1 : 1;
    };
    const up = (e: KeyboardEvent) => {
      if ((e.key === 'ArrowLeft' && steer.current < 0) || (e.key === 'ArrowRight' && steer.current > 0)) steer.current = 0;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [swipes, pause]);

  const pan = useMemo(() => {
    let x = 0;
    let y = 0;
    let swiped = false;
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        x = 0;
        y = 0;
        swiped = false;
      },
      onPanResponderMove: (_e, g) => {
        const dx = g.dx - x;
        const dy = g.dy - y;
        if (!swipes) {
          run.current?.drag(dx / size.current.w);
          x = g.dx;
          return;
        }
        // several swipes in one touch are fine: each one starts where the last ended
        if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_PX * (swiped ? 2 : 1)) return;
        run.current?.swipe(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down');
        swiped = true;
        x = g.dx;
        y = g.dy;
      },
      onPanResponderRelease: () => {
        if (swipes && !swiped) run.current?.swipe('up');
      },
    });
  }, [swipes]);

  const leave = () => {
    if (phase === 'play' || phase === 'count') pause();
    else if (phase === 'pause') end();
    else if (!saving) onClose();
  };

  const spend = PET_BOOSTS.filter((b) => boosts.includes(b.id)).reduce((n, b) => n + b.cost, 0);
  const boostPicker = (
    <View style={{ gap: 8 }}>
      <Txt v="caption" align="center" muted>
        {cap > 0 ? c.pet.boosts : c.pet.sparklesDone}
      </Txt>
      <Row gap={8} justify="center">
        {PET_BOOSTS.map((b) => {
          const on = boosts.includes(b.id);
          const off = (b.id === 'double' && cap === 0) || (!on && pet.world.sparkles < spend + b.cost);
          return (
            <Pressable
              key={b.id}
              disabled={off}
              onPress={() => {
                haptic.select();
                setBoosts((list) => (on ? list.filter((x) => x !== b.id) : [...list, b.id]));
              }}
              accessibilityRole="checkbox"
              accessibilityLabel={`${b.name}, ${b.cost} ${c.pet.sparkles}`}
              accessibilityState={{ checked: on, disabled: off }}
              style={[styles.boost, { backgroundColor: on ? '#E6FAF1' : WHITE, borderColor: on ? MINT : INK, opacity: off ? 0.45 : 1 }]}
            >
              <Txt size={24} align="center">
                {b.emoji}
              </Txt>
              <Txt v="tiny" align="center" numberOfLines={1}>
                {b.name}
              </Txt>
              <Row gap={3} justify="center">
                <SparkleIcon size={13} />
                <Txt v="tiny" num>
                  {b.cost}
                </Txt>
              </Row>
            </Pressable>
          );
        })}
      </Row>
    </View>
  );

  const inRun = phase === 'play' || phase === 'count' || phase === 'pause';
  return (
    <Modal visible animationType="slide" onRequestClose={leave} statusBarTranslucent navigationBarTranslucent>
      <View
        style={{ flex: 1, backgroundColor: '#8FD0FF' }}
        onLayout={(e) => {
          size.current = { w: e.nativeEvent.layout.width, h: Math.max(1, e.nativeEvent.layout.height) };
        }}
      >
        {failed ? null : (
          <View style={StyleSheet.absoluteFill}>
            <GlSurface driver={driver} maxDensity={2} onFail={() => setFailed(true)} />
          </View>
        )}
        <View {...pan.panHandlers} style={[StyleSheet.absoluteFill, WEB_TOUCH]} accessibilityLabel={game.how} />

        {/* HUD */}
        {inRun ? (
          <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { paddingTop: insets.top + 10, paddingHorizontal: 14 }]}>
            <Row justify="between" align="flex-start" pointerEvents="box-none">
              <View style={styles.score}>
                <Txt v="display" num size={30}>
                  {formatNum(status.score)}
                </Txt>
              </View>
              <Row gap={8}>
                <View style={styles.hudChip}>
                  <SparkleIcon size={20} />
                  <Txt v="title" num size={16}>
                    {status.sparkles}
                  </Txt>
                </View>
                <ToyButton size="sm" variant="secondary" title="❚❚" onPress={pause} accessibilityLabel={c.pet.paused} />
              </Row>
            </Row>
            <Row gap={8} style={{ marginTop: 10 }} pointerEvents="none">
              {status.hearts != null ? <Txt size={24}>{'❤️'.repeat(Math.max(0, status.hearts)) + '🖤'.repeat(Math.max(0, (status.maxHearts ?? 2) - status.hearts))}</Txt> : null}
              {status.bar != null ? (
                <View style={{ width: 150, gap: 2 }}>
                  <ProgressBar value={status.bar} color={status.bar < 0.3 ? '#FF4D5E' : '#FF9F1C'} height={18} />
                </View>
              ) : null}
              {status.shield ? <Txt size={24}>🛡️</Txt> : null}
              {status.magnet ? <Txt size={24}>🧲</Txt> : null}
              {status.combo && status.combo > 1 ? (
                <View style={[styles.hudChip, { backgroundColor: GOLD }]}>
                  <Txt v="title" num size={16}>
                    ×{status.combo}
                  </Txt>
                </View>
              ) : null}
            </Row>
            {status.question && phase !== 'pause' ? (
              <View pointerEvents="none" style={styles.question}>
                <Txt v="display" num size={38} align="center" style={{ lineHeight: 48 }}>
                  {`\u2066${status.question} = ?\u2069`}
                </Txt>
              </View>
            ) : null}
            {status.ghost ? (
              <View pointerEvents="none" style={[styles.hudChip, { alignSelf: 'center', marginTop: 8, backgroundColor: status.ghost.gap > 0 ? '#FFE3E6' : '#E6FAF1' }]}>
                <Txt v="caption" num>
                  {(status.ghost.gap > 0 ? c.fam.ghostAhead : status.ghost.gap < 0 ? c.fam.ghostBehind : c.fam.ghostEven)
                    .replace('{name}', status.ghost.name)
                    .replace('{n}', String(Math.abs(status.ghost.gap)))}
                </Txt>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* big words */}
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center]}>
          {phase === 'count' && count > 0 ? (
            <Animated.View key={count} entering={ZoomIn.duration(220)}>
              <Txt v="display" size={110} num align="center" style={styles.big}>
                {count}
              </Txt>
            </Animated.View>
          ) : shout && phase === 'play' ? (
            <Animated.View key={shout.n} entering={ZoomIn.duration(180)} exiting={FadeOut.duration(250)} style={styles.shout}>
              <Txt v="h1" align="center">
                {shout.text}
              </Txt>
            </Animated.View>
          ) : null}
        </View>

        {phase === 'menu' || phase === 'pause' || phase === 'over' ? (
          <Animated.View entering={FadeIn.duration(200)} style={[StyleSheet.absoluteFill, styles.dim]}>
            <Confetti active={phase === 'over' && (duel ? duelResult?.outcome === 'win' : !!result?.newRecord)} count={46} />
            <ScrollView
              contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 18, paddingTop: insets.top + 18, paddingBottom: insets.bottom + 18 }}
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.card}>
                {phase === 'menu' ? (
                  <>
                    <Image source={PET_GAME_IMAGE[game.id]} style={styles.poster} resizeMode="cover" />
                    <Txt v="display" align="center">
                      {duel ? c.fam.duelTitle.replace('{name}', duel.rival) : game.name}
                    </Txt>
                    <Txt v="body" align="center" muted num>
                      {failed
                        ? c.pet.noGl
                        : duel
                          ? (duel.ghost ? c.fam.duelAnswerHow : c.fam.duelSendHow).replace('{name}', duel.rival).replace('{n}', formatNum(duel.target ?? 0))
                          : game.how}
                    </Txt>
                    <Row justify="center" gap={10}>
                      <SparkleChip value={pet.world.sparkles} />
                      <Txt v="caption" num>
                        🏆 {pet.world.best[game.id] ? c.pet.record.replace('{n}', formatNum(pet.world.best[game.id])) : c.pet.noRecord}
                      </Txt>
                    </Row>
                    {duel ? (
                      <Txt v="caption" align="center" muted>
                        {c.fam.duelNoBoosts}
                      </Txt>
                    ) : (
                      boostPicker
                    )}
                    <ToyButton title={c.pet.start} variant="gold" full disabled={failed} onPress={start} sound="star3" />
                    <ToyButton title={c.pet.exit} variant="ghost" size="sm" full onPress={onClose} />
                  </>
                ) : phase === 'pause' ? (
                  <>
                    <Txt v="display" align="center">
                      {c.pet.paused}
                    </Txt>
                    <Txt v="body" align="center" muted>
                      {game.how}
                    </Txt>
                    <ToyButton title={c.pet.resume} variant="gold" full onPress={resume} />
                    <ToyButton title={c.pet.finish} variant="secondary" full onPress={end} />
                  </>
                ) : (
                  <Results
                    game={game}
                    score={status.score}
                    result={result}
                    saving={saving}
                    saveFailed={saveFailed}
                    pet={pet}
                    board={board}
                    kidId={kidId}
                    duel={duel}
                    duelResult={duelResult}
                    onRetry={send}
                  >
                    {result && !duel ? boostPicker : null}
                    {/* a race is run once; only a run that wasn't accepted can be repeated */}
                    {duel && !saveFailed ? null : (
                      <ToyButton title={duel ? c.fam.duelAgain : c.pet.again} variant="gold" full icon="repeat" disabled={saving} onPress={start} sound="star3" />
                    )}
                    <ToyButton title={c.pet.exit} variant="ghost" size="sm" full disabled={saving} onPress={onClose} />
                  </Results>
                )}
              </View>
            </ScrollView>
          </Animated.View>
        ) : null}
      </View>
    </Modal>
  );
}

function Results({
  game,
  score,
  result,
  saving,
  saveFailed,
  pet,
  board,
  kidId,
  duel,
  duelResult,
  onRetry,
  children,
}: {
  game: PetGameDef;
  score: number;
  result: PetRunResult | null;
  saving: boolean;
  saveFailed: boolean;
  pet: KidPet;
  board: PetFamilyBoard | null;
  kidId: string;
  duel?: DuelSetup;
  duelResult: DuelResult | null;
  onRetry: () => void;
  children: React.ReactNode;
}) {
  const [title] = useState(() => c.pet.over[Math.floor(Math.random() * c.pet.over.length)]!);
  const rows = board?.[game.id] ?? [];
  const record = !!result?.newRecord;
  const outcome = duelResult?.outcome;
  const duelTitle =
    outcome && duel
      ? { sent: c.fam.duelSent, win: `🏆 ${c.fam.duelWin}`, lose: c.fam.duelLose, draw: c.fam.duelDraw }[outcome].replace('{name}', duel.rival)
      : null;
  return (
    <>
      <Image source={PET_CHAR_IMAGE[pet.world.char]} style={{ width: 92, height: 92, alignSelf: 'center', marginTop: -4 }} resizeMode="contain" />
      {duelTitle ? (
        <Txt v="h1" align="center">
          {duelTitle}
        </Txt>
      ) : record ? (
        <View style={styles.record}>
          <Txt v="title" align="center">
            🏆 {c.pet.newRecord}
          </Txt>
        </View>
      ) : (
        <Txt v="h1" align="center">
          {title}
        </Txt>
      )}
      <Row justify="center" gap={8} align="baseline">
        <Txt v="display" size={52} num align="center" style={{ lineHeight: 60 }}>
          {formatNum(score)}
        </Txt>
        <Txt v="h2">{game.unit}</Txt>
      </Row>
      {outcome === 'sent' ? (
        <Txt v="body" align="center" muted>
          {c.fam.duelSentSub}
        </Txt>
      ) : null}
      {duel?.target != null && duelResult ? (
        <Txt v="title" align="center" num>
          {duel.rival}: {formatNum(duel.target)} {game.unit}
        </Txt>
      ) : null}
      {duelResult?.sparkles ? (
        <View style={[styles.gain, { alignSelf: 'center', backgroundColor: '#FFF4CC' }]}>
          <Txt v="title" num>
            ⚔️ {c.fam.duelPrize} +{duelResult.sparkles}
          </Txt>
          <SparkleIcon size={20} />
        </View>
      ) : null}
      {result ? (
        <>
          {record && !duel ? null : (
            <Txt v="caption" align="center" muted num>
              {c.pet.best.replace('{n}', formatNum(result.best))}
            </Txt>
          )}
          <Row gap={10} justify="center">
            <View style={styles.gain}>
              <SparkleIcon size={22} />
              <Txt v="title" num>
                +{result.sparklesEarned}
              </Txt>
            </View>
            {result.xpEarned ? (
              <View style={styles.gain}>
                <Txt v="title" num>
                  ⬆️ +{result.xpEarned} {c.pet.earnedXp}
                </Txt>
              </View>
            ) : null}
          </Row>
          {result.missionsDone.map((id) => {
            const m = pet.world.missions.find((x) => x.id === id);
            return m ? (
              <View key={id} style={[styles.gain, { alignSelf: 'stretch', backgroundColor: '#E6FAF1' }]}>
                <Txt v="caption" style={{ flex: 1 }}>
                  ✅ {petMissionText(m)}
                </Txt>
                <Txt v="caption" num>
                  +{PET_MISSION_SPARKLES}
                </Txt>
                <SparkleIcon size={16} />
              </View>
            ) : null;
          })}
          {result.allMissionsDone ? (
            <Txt v="title" align="center">
              🎉 {c.pet.missionsAll.replace('{n}', String(PET_MISSIONS_BONUS_SPARKLES))}
            </Txt>
          ) : null}
          {rows.length > 1 && !duel ? <FamilyBoardList rows={rows.slice(0, 4)} meId={kidId} unit={game.unit} /> : null}
        </>
      ) : saveFailed ? (
        <ToyButton title={c.pet.retry} variant="primary" size="sm" icon="refresh" loading={saving} onPress={onRetry} style={{ alignSelf: 'center' }} />
      ) : null}
      {children}
    </>
  );
}

const styles = StyleSheet.create({
  dim: { backgroundColor: 'rgba(36,21,71,0.45)' },
  center: { alignItems: 'center', justifyContent: 'center', paddingBottom: 160 },
  big: { color: WHITE, lineHeight: 130, textShadowColor: INK, textShadowRadius: 1, textShadowOffset: { width: 0, height: 5 } },
  shout: { backgroundColor: WHITE, borderWidth: 3, borderColor: INK, borderRadius: 999, paddingHorizontal: 22, paddingVertical: 8, transform: [{ rotate: '-3deg' }], boxShadow: `0px 4px 0px ${INK}` } as ViewStyle,
  question: { alignSelf: 'center', marginTop: 12, backgroundColor: WHITE, borderWidth: 3, borderColor: INK, borderRadius: 22, paddingHorizontal: 24, paddingVertical: 4, boxShadow: `0px 4px 0px ${INK}` } as ViewStyle,
  score: { backgroundColor: WHITE, borderWidth: 2.5, borderColor: INK, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 2, boxShadow: `0px 3px 0px ${INK}` } as ViewStyle,
  hudChip: { flexDirection: ROW, alignItems: 'center', gap: 5, backgroundColor: WHITE, borderWidth: 2.5, borderColor: INK, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  card: { width: '100%', maxWidth: 400, backgroundColor: WHITE, borderRadius: 28, borderWidth: 3, borderColor: INK, padding: 18, gap: 12, boxShadow: `0px 6px 0px ${INK}` } as ViewStyle,
  poster: { width: '100%', height: 170, borderRadius: 18, borderWidth: 2.5, borderColor: INK },
  boost: { width: 92, borderRadius: 16, borderWidth: 2.5, paddingVertical: 7, alignItems: 'center', gap: 2 },
  record: { alignSelf: 'center', backgroundColor: GOLD, borderWidth: 2.5, borderColor: INK, borderRadius: 999, paddingHorizontal: 18, paddingVertical: 5, transform: [{ rotate: '-3deg' }] },
  gain: { flexDirection: ROW, alignItems: 'center', gap: 6, backgroundColor: '#F3EAFF', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 6 },
});

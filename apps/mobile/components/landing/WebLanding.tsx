import React, { useEffect, useState } from 'react';
import { Image, Linking, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import Head from 'expo-router/head';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../lib/theme-context';
import { c } from '../../lib/i18n';
import { playStoreUrl, readAttribution } from '../../lib/attribution';
import { CORAL, GOLD, INK, MINT, WHITE } from '../../constants/themes';
import { GUTTER, Icon, Piko, Row, Sticker, ToyButton, Txt, WorldSky } from '../ui';
import { AppVersionLabel } from '../AppVersionLabel';
import { ROW } from '../../lib/dir';

/** Store screenshots (1080×1920 framed, resized to 540×960 WebP in public/landing). */
const SHOTS = ['01-tasks', '02-home', '04-riddle', '03-word', '05-shop', '06-album', '08-lesson', '07-board'];
const STEP_COLORS = [GOLD, MINT, CORAL];
const DAILY_TINTS = ['#FFF6D6', '#E8FAF1', '#E8F1FF', '#FFE9EC'];
const COLUMN = 760;

function isIPhone(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  // iPadOS reports a Mac user agent; touch support gives it away.
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && (navigator.maxTouchPoints ?? 0) > 1);
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 12 }}>
      <Txt v="display" align="center">
        {title}
      </Txt>
      {children}
    </View>
  );
}

/**
 * kids.synaboard.com for visitors who are not signed in (web only): what the app is, a Google Play
 * button that carries the visit's campaign tags into the install referrer, and the web app for
 * iPhone and computers. `doors` are the kid / parent sign-in cards of the regular welcome screen.
 */
export function WebLanding({ doors }: { doors: React.ReactNode }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { world } = useTheme();
  const { width } = useWindowDimensions();
  const [iphone, setIphone] = useState(false);
  const [playUrl, setPlayUrl] = useState(() => playStoreUrl(null));
  const [invited, setInvited] = useState(false);
  const wide = width >= 700;

  useEffect(() => {
    setIphone(isIPhone());
    // The root layout stores this visit's UTM tags first; read them once it has.
    const t = setTimeout(() => {
      void readAttribution().then((tags) => {
        setPlayUrl(playStoreUrl(tags));
        setInvited(Boolean(tags?.ref));
      });
    }, 300);
    return () => clearTimeout(t);
  }, []);

  const play = (
    <View style={styles.cta} key="play">
      <ToyButton title={c.landing.play} variant="gold" icon="forward" full onPress={() => void Linking.openURL(playUrl)} />
      <Txt v="caption" align="center" color={WHITE}>
        {c.landing.playSub}
      </Txt>
    </View>
  );
  const web = (
    <View style={styles.cta} key="web">
      <ToyButton
        title={c.landing.web}
        variant={iphone ? 'gold' : 'secondary'}
        icon="sparkle"
        full
        onPress={() => router.push('/parent-register')}
      />
      <Txt v="caption" align="center" color={WHITE}>
        {c.landing.webSub}
      </Txt>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: world.paper }}>
      {/* Fills the <title> expo-router renders first (+html.tsx carries the rest of the head). */}
      <Head>
        <title>{c.landing.pageTitle}</title>
      </Head>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}>
        <WorldSky>
          <View style={[styles.column, styles.hero]}>
            <Piko size={wide ? 150 : 120} mood="cheer" bob />
            <Txt v="hero" color={WHITE} align="center">
              KidsQuest
            </Txt>
            <Txt v="display" color={WHITE} align="center">
              {c.landing.headline}
            </Txt>
            <Txt v="title" color={WHITE} align="center" style={styles.sub}>
              {c.landing.sub}
            </Txt>
            {invited ? (
              <Sticker pad={12} color="#FFF6D6">
                <Txt v="body" align="center">
                  {c.referral.landingBadge}
                </Txt>
              </Sticker>
            ) : null}
            <View style={[styles.ctaRow, wide && styles.row]}>{iphone ? [web, play] : [play, web]}</View>
          </View>
        </WorldSky>

        <View style={[styles.column, styles.body]}>
          <View style={{ gap: 12 }}>
            <Txt v="h2" align="center">
              {c.landing.haveAccount}
            </Txt>
            {doors}
          </View>

          <Section title={c.landing.howTitle}>
            <View style={[styles.grid, wide && styles.row]}>
              {c.landing.how.map((step, i) => (
                <Sticker key={step.t} pad={16} style={wide ? { flex: 1 } : undefined}>
                  <View style={{ gap: 8 }}>
                    <View style={[styles.num, { backgroundColor: STEP_COLORS[i] }]}>
                      <Txt v="h1" color={INK}>
                        {i + 1}
                      </Txt>
                    </View>
                    <Txt v="h2">{step.t}</Txt>
                    <Txt v="body" muted>
                      {step.b}
                    </Txt>
                  </View>
                </Sticker>
              ))}
            </View>
          </Section>

          <Section title={c.landing.dailyTitle}>
            <View style={styles.daily}>
              {c.landing.daily.map((d, i) => (
                <Sticker key={d.t} color={DAILY_TINTS[i]} pad={14} style={{ width: wide ? '48.5%' : '100%' }}>
                  <Row gap={12} align="flex-start">
                    <Txt size={34} style={{ lineHeight: 40 }}>
                      {d.e}
                    </Txt>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Txt v="title">{d.t}</Txt>
                      <Txt v="body" muted>
                        {d.b}
                      </Txt>
                    </View>
                  </Row>
                </Sticker>
              ))}
            </View>
          </Section>

          <Section title={c.landing.shotsTitle}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shots}>
              {SHOTS.map((name) => (
                <Image
                  key={name}
                  source={{ uri: `/landing/${name}.webp` }}
                  style={styles.shot}
                  accessibilityIgnoresInvertColors
                  resizeMode="cover"
                />
              ))}
            </ScrollView>
          </Section>

          <Section title={c.landing.parentsTitle}>
            <Sticker tone="calm" pad={18}>
              <View style={{ gap: 12 }}>
                {c.landing.parents.map((line) => (
                  <Row key={line} gap={10} align="flex-start">
                    <View style={styles.check}>
                      <Icon name="check" size={16} color={WHITE} stroke={3} />
                    </View>
                    <Txt v="strong" style={{ flex: 1 }}>
                      {line}
                    </Txt>
                  </Row>
                ))}
              </View>
            </Sticker>
          </Section>

          <View style={[styles.grid, wide && styles.row]}>
            <Sticker color="#FFF6D6" pad={18} style={wide ? { flex: 1 } : undefined}>
              <View style={{ gap: 6 }}>
                <Txt v="h2">{c.landing.priceTitle}</Txt>
                <Txt v="body">{c.landing.price}</Txt>
              </View>
            </Sticker>
            <Sticker color="#E8F1FF" pad={18} style={wide ? { flex: 1 } : undefined}>
              <View style={{ gap: 6 }}>
                <Row gap={8}>
                  <Icon name="share" size={22} color={INK} />
                  <Txt v="h2">{c.landing.iphoneTitle}</Txt>
                </Row>
                <Txt v="body">{c.landing.iphone}</Txt>
              </View>
            </Sticker>
          </View>

          <View style={{ gap: 10 }}>
            <ToyButton title={c.landing.web} icon="sparkle" full onPress={() => router.push('/parent-register')} />
            <ToyButton title={c.landing.play} variant="gold" full onPress={() => void Linking.openURL(playUrl)} />
          </View>

          <View style={{ gap: 8, alignItems: 'center' }}>
            <Row justify="center" gap={24}>
              <Pressable onPress={() => router.push('/privacy')} accessibilityRole="link" hitSlop={8}>
                <Txt v="caption" muted>
                  {c.welcome.privacy}
                </Txt>
              </Pressable>
              <Pressable onPress={() => router.push('/terms')} accessibilityRole="link" hitSlop={8}>
                <Txt v="caption" muted>
                  {c.welcome.terms}
                </Txt>
              </Pressable>
            </Row>
            {/* A real <a> to the server-rendered riddle pages (routes/riddlePages.ts), so search engines follow it. */}
            {React.createElement(
              'a',
              { href: '/riddles', style: { textDecoration: 'none' } },
              <Txt v="caption" muted>
                {c.landing.riddlesLink}
              </Txt>
            )}
            <Pressable onPress={() => void Linking.openURL('mailto:support@kids.synaboard.com?subject=KidsQuest')} accessibilityRole="link">
              <Txt v="caption" muted>
                {c.landing.contact}
              </Txt>
            </Pressable>
            <AppVersionLabel />
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  column: { width: '100%', maxWidth: COLUMN, alignSelf: 'center' },
  hero: { alignItems: 'center', gap: 8, paddingTop: 8, paddingBottom: 8 },
  sub: { opacity: 0.95, maxWidth: 560 },
  ctaRow: { width: '100%', maxWidth: 560, gap: 12, marginTop: 10 },
  cta: { flex: 1, gap: 6 },
  body: { paddingHorizontal: GUTTER, gap: 28, marginTop: 8 },
  grid: { gap: 12 },
  // Stickers draw their 3D edge under the whole box, so a stretched card would show a dark block.
  row: { flexDirection: ROW, alignItems: 'flex-start' },
  num: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  daily: { flexDirection: ROW, flexWrap: 'wrap', gap: 12, justifyContent: 'space-between', alignItems: 'flex-start' },
  shots: { gap: 12, paddingHorizontal: 2, paddingBottom: 6 },
  shot: { width: 216, height: 384, borderRadius: 22, borderWidth: 2, borderColor: INK },
  check: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: MINT,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -1,
  },
});

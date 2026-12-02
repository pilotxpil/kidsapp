/**
 * Read-aloud for young readers: a speaker button next to riddles, questions and clues.
 * On by default for kids in grades 1–2, switchable for everyone in the kid's settings
 * (stored per device). Uses the device's text-to-speech (expo-speech; the browser's on web).
 */
import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Speech from 'expo-speech';
import { useAuth } from './auth';
import { pauseBgm, resumeBgm } from './bgm';

const KEY = 'kidsapp_read_aloud';
type Pref = 'on' | 'off' | null;

let pref: Pref = null;
let loaded = false;
const listeners = new Set<() => void>();

async function load(): Promise<void> {
  if (loaded) return;
  const v = await AsyncStorage.getItem(KEY);
  pref = v === 'on' || v === 'off' ? v : null;
  loaded = true;
  listeners.forEach((l) => l());
}

export async function setReadAloud(on: boolean): Promise<void> {
  pref = on ? 'on' : 'off';
  loaded = true;
  await AsyncStorage.setItem(KEY, pref);
  listeners.forEach((l) => l());
  if (!on) void Speech.stop();
}

export function readAloudDefault(grade?: number | null): boolean {
  return !!grade && grade <= 2;
}

/** Whether speaker buttons show for the signed-in kid. */
export function useReadAloud(): boolean {
  const { user } = useAuth();
  const [, tick] = useState(0);
  useEffect(() => {
    const l = () => tick((n) => n + 1);
    listeners.add(l);
    void load();
    return () => {
      listeners.delete(l);
    };
  }, []);
  if (user?.role !== 'kid') return false;
  return pref === 'on' || (pref === null && readAloudDefault(user.grade));
}

/** Drop emoji and direction marks, and read blanks as a pause. */
function speakable(text: string): string {
  return text
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/[‎‏‪-‮⁦-⁩]/g, '')
    .replace(/_{2,}/g, '…')
    .replace(/\s+/g, ' ')
    .trim();
}

function languageOf(text: string): string {
  const hebrew = (text.match(/[א-ת]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  return latin > hebrew ? 'en-US' : 'he-IL';
}

let speakingId = 0;

/** Speak a text; returns a stop function. A new call stops the previous one. */
export function speak(text: string, onEnd?: () => void): () => void {
  const id = ++speakingId;
  void Speech.stop();
  const clean = speakable(text);
  if (!clean) {
    onEnd?.();
    return () => {};
  }
  let ended = false;
  const done = () => {
    if (ended) return;
    ended = true;
    if (id === speakingId) {
      void resumeBgm();
      onEnd?.();
    }
  };
  // The music pauses while the app reads, so young kids can hear every word.
  void pauseBgm();
  Speech.speak(clean, { language: languageOf(clean), rate: 0.9, onDone: done, onStopped: done, onError: done });
  return () => {
    void Speech.stop();
    done();
  };
}

export function stopSpeaking(): void {
  speakingId++;
  void Speech.stop();
  void resumeBgm();
}

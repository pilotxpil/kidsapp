import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import type { User } from '@kidsapp/shared';
import { api } from './api';
import { registerPushNotifications, unregisterPushNotifications } from './push';
import { markAvatarGiftUnlocked } from './avatar-gift';
import { clearScreenCache } from './screen-cache';

type UserProgressPatch = Partial<
  Pick<
    User,
    | 'points'
    | 'level'
    | 'xp'
    | 'streak'
    | 'badges'
    | 'learningStreak'
    | 'avatar'
    | 'heroLine'
    | 'ownedCosmetics'
    | 'equippedFrame'
    | 'equippedEffect'
    | 'rentalAvatar'
  >
>;

interface AuthContextType {
  user: User | null;
  loading: boolean;
  login: (token: string, user: User) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  patchUser: (partial: UserProgressPatch) => void;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  login: async () => {},
  logout: async () => {},
  refreshUser: async () => {},
  patchUser: () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const token = await api.getToken();
        if (token) {
          const { user } = await api.getMe();
          setUser(user);
          // Kids are asked for notifications later (KidPushPrompt); parents right away.
          void registerPushNotifications({ prompt: user.role !== 'kid' });
        }
      } catch {
        await api.clearToken();
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const login = useCallback(async (token: string, userData: User) => {
    await api.saveToken(token);
    setUser(userData);
    void registerPushNotifications({ prompt: userData.role !== 'kid' });
  }, []);

  const logout = useCallback(async () => {
    await unregisterPushNotifications();
    await api.clearToken();
    clearScreenCache();
    setUser(null);
  }, []);

  const refreshUser = useCallback(async () => {
    const { user: userData, avatarGiftJustUnlocked } = await api.getMe();
    if (avatarGiftJustUnlocked) markAvatarGiftUnlocked();
    setUser((prev) => {
      if (
        prev &&
        prev._id === userData._id &&
        prev.points === userData.points &&
        prev.level === userData.level &&
        prev.xp === userData.xp &&
        prev.streak === userData.streak &&
        prev.displayName === userData.displayName &&
        prev.heroLine === userData.heroLine &&
        prev.uiTheme === userData.uiTheme &&
        prev.avatar === userData.avatar &&
        prev.rentalAvatar === userData.rentalAvatar &&
        prev.ownedCosmetics.length === userData.ownedCosmetics.length &&
        prev.ownedCosmetics.every((id) => userData.ownedCosmetics.includes(id)) &&
        prev.badges.length === userData.badges.length &&
        prev.badges.every((b) => userData.badges.includes(b))
      ) {
        return prev;
      }
      return userData;
    });
  }, []);

  const patchUser = useCallback((partial: UserProgressPatch) => {
    setUser((prev) => (prev ? { ...prev, ...partial } : prev));
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refreshUser, patchUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}

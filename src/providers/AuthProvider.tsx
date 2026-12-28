"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { MonetizationSettings, Profile } from "@/types/database";
import {
  DEFAULT_MONETIZATION_SETTINGS,
  ensureAnonymousOrCurrentProfile,
  getMonetizationSettings,
  isSupabaseConfigured,
  subscribeToPlatformEvents,
  updateProfileIdentity,
  signOut as signOutOfStore,
} from "@/lib/store/platform-store";
import { generateAvatarUrl, generateCorporateUsername } from "@/lib/identity";

interface AuthContextValue {
  profile: Profile | null;
  monetization: MonetizationSettings;
  isLoading: boolean;
  isLiveSupabase: boolean;
  /** Entering as a guest did not work the last time */
  hasSignInFailed: boolean;
  refreshState: () => Promise<void>;
  randomizeIdentity: () => Promise<void>;
  updateUsername: (newUsername: string) => Promise<void>;
  signOut: () => Promise<void>;
  toggleAdminRole: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const loadState = () =>
  Promise.all([
    ensureAnonymousOrCurrentProfile().catch((error) => {
      console.error("[guest]", error);
      return null;
    }),
    getMonetizationSettings(),
  ]);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [monetization, setMonetization] = useState<MonetizationSettings>(
    DEFAULT_MONETIZATION_SETTINGS
  );
  const [isLoading, setIsLoading] = useState(true);
  const [hasSignInFailed, setHasSignInFailed] = useState(false);
  const isLiveSupabase = isSupabaseConfigured();

  const refreshState = useCallback(async () => {
    const [p, m] = await loadState();
    setProfile((prev) =>
      prev && (!p || JSON.stringify(prev) === JSON.stringify(p)) ? prev : p
    );
    setMonetization((prev) =>
      JSON.stringify(prev) === JSON.stringify(m) ? prev : m
    );
    setHasSignInFailed(!p);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [p, m] = await loadState();
      if (cancelled) return;
      setProfile((prev) =>
        prev && (!p || JSON.stringify(prev) === JSON.stringify(p)) ? prev : p
      );
      setMonetization((prev) =>
        JSON.stringify(prev) === JSON.stringify(m) ? prev : m
      );
      setHasSignInFailed(!p);
      setIsLoading(false);
    })();

    const unsub = subscribeToPlatformEvents((packet) => {
      if (
        packet.type === "STORE_UPDATED" &&
        (packet.key === "tp_profiles_v1" || packet.key === "tp_monetization_v1")
      ) {
        void refreshState();
      }
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, [refreshState]);

  const randomizeIdentity = useCallback(async () => {
    if (!profile) return;
    const nextName = generateCorporateUsername();
    const updated = await updateProfileIdentity(profile.id, {
      username: nextName,
      avatar_url: generateAvatarUrl(nextName),
    });
    if (updated) setProfile(updated);
  }, [profile]);

  const updateUsername = useCallback(
    async (newUsername: string) => {
      if (!profile || !newUsername.trim()) return;
      const trimmed = newUsername.trim();
      const updated = await updateProfileIdentity(profile.id, {
        username: trimmed,
        avatar_url: generateAvatarUrl(trimmed),
      });
      if (updated) setProfile(updated);
    },
    [profile]
  );

  const signOut = useCallback(async () => {
    await signOutOfStore();
    setProfile(null);
    await refreshState();
  }, [refreshState]);

  const toggleAdminRole = useCallback(async () => {
    if (!profile) return;
    const nextRole = profile.role === "admin" ? "user" : "admin";
    const updated = await updateProfileIdentity(profile.id, { role: nextRole });
    if (updated) setProfile(updated);
  }, [profile]);

  return (
    <AuthContext.Provider
      value={{
        profile,
        monetization,
        isLoading,
        isLiveSupabase,
        hasSignInFailed,
        refreshState,
        randomizeIdentity,
        updateUsername,
        signOut,
        toggleAdminRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}

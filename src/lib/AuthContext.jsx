import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { supabase } from "./supabase";
import { logError } from "./log";

const AuthContext = createContext(null);

const PROFILE_COLUMNS =
  "id, username, display_name, avatar_url, created_at, updated_at";

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState("");

  useEffect(() => {
    let active = true;

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        setSession(data.session ?? null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession ?? null);
      setLoading(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const userId = session?.user?.id ?? null;

  useEffect(() => {
    if (!userId) {
      setProfile(null);
      setProfileError("");
      setProfileLoading(false);
      return;
    }

    let active = true;
    setProfileLoading(true);
    setProfileError("");

    supabase
      .from("profiles")
      .select(PROFILE_COLUMNS)
      .eq("id", userId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;

        if (error) {
          logError("profile:load", error);
          setProfile(null);
          setProfileError(
            "We couldn't load your profile. Check your connection and try again. If it keeps happening, the database setup may be incomplete."
          );
          return;
        }

        setProfile(data ?? null);
      })
      .finally(() => {
        if (active) setProfileLoading(false);
      });

    return () => {
      active = false;
    };
  }, [userId]);

  const user = session?.user ?? null;

  const refreshProfile = useCallback(async () => {
    if (!userId) {
      setProfile(null);
      return { data: null, error: null };
    }

    const { data, error } = await supabase
      .from("profiles")
      .select(PROFILE_COLUMNS)
      .eq("id", userId)
      .maybeSingle();

    if (error) {
      logError("profile:refresh", error);
      setProfileError(
        "We couldn't load your profile. Check your connection and try again. If it keeps happening, the database setup may be incomplete."
      );
      return { data: null, error };
    }

    setProfile(data ?? null);
    setProfileError("");
    return { data: data ?? null, error: null };
  }, [userId]);

  const updateProfile = useCallback(
    async (patch) => {
      if (!userId) {
        return { data: null, error: new Error("You are not signed in.") };
      }

      // Upsert, not update: accounts created before the auth trigger existed
      // (or whose trigger run failed) may not have a profile row yet. The
      // primary key is the auth user id, so this can never create a duplicate
      // profile for the same person.
      const { data, error } = await supabase
        .from("profiles")
        .upsert({ id: userId, ...patch }, { onConflict: "id" })
        .select(PROFILE_COLUMNS)
        .single();

      if (error) return { data: null, error };

      setProfile(data);
      return { data, error: null };
    },
    [userId]
  );

  const username =
    profile?.username || user?.email?.split("@")[0] || "";

  const displayName =
    profile?.display_name?.trim() ||
    profile?.username ||
    user?.email?.split("@")[0] ||
    "";

  async function signOut() {
    const { error } = await supabase.auth.signOut();
    if (!error) {
      setSession(null);
      setProfile(null);
    }
    return { error };
  }

  const updateUsername = useCallback(
    (nextUsername) => updateProfile({ username: nextUsername }),
    [updateProfile]
  );

  const value = useMemo(
    () => ({
      session,
      user,
      profile,
      profileError,
      profileLoading,
      username,
      displayName,
      loading,
      signOut,
      refreshProfile,
      updateProfile,
      updateUsername,
    }),
    [
      session,
      user,
      profile,
      profileError,
      profileLoading,
      username,
      displayName,
      loading,
      refreshProfile,
      updateProfile,
      updateUsername,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used inside an AuthProvider.");
  }

  return context;
}

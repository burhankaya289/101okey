import { useEffect, useState } from 'react';
import { supabase } from '../supabase';

export interface AppUser { uid: string }

export function useAuth(): { user: AppUser | null; ready: boolean; error: string | null } {
  const [user, setUser] = useState<AppUser | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const start = async () => {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      if (!sessionData.session) {
        const { error } = await supabase.auth.signInAnonymously();
        if (error) throw error;
      }
      const { data } = await supabase.auth.getUser();
      if (active) {
        setUser(data.user ? { uid: data.user.id } : null);
        setReady(true);
      }
    };
    start().catch((error) => {
      console.error('Supabase auth', error);
      if (active) { setError(error instanceof Error ? error.message : String(error)); setReady(true); }
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setUser(session?.user ? { uid: session.user.id } : null);
    });
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, []);

  return { user, ready, error };
}

const NAME_KEY = 'okey101.name';
export function getStoredName(): string {
  try {
    const s = sessionStorage.getItem(NAME_KEY);
    if (s) return s;
    const n = `Misafir-${Math.floor(1000 + Math.random() * 9000)}`;
    sessionStorage.setItem(NAME_KEY, n);
    return n;
  } catch { return 'Misafir'; }
}
export function setStoredName(n: string) { try { sessionStorage.setItem(NAME_KEY, n); } catch {} }

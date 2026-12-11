import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';

type Ctx = {
  ready: boolean;
  session: Session | null;
  locked: boolean;
  unlock: () => Promise<void>;
  signOut: () => Promise<void>;
};
const SessionContext = createContext<Ctx | null>(null);

// Lock again after the app has been in the background this long.
const RELOCK_MS = 5 * 60_000;

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [locked, setLocked] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === 'SIGNED_IN') setLocked(false); // just typed the password
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    let leftAt = 0;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') leftAt = Date.now();
      if (state === 'active' && leftAt && Date.now() - leftAt > RELOCK_MS) setLocked(true);
    });
    return () => sub.remove();
  }, []);

  async function unlock() {
    const hasBio = (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
    if (!hasBio) {
      // No Face ID set up on this phone: fall back to the phone passcode.
      const r = await LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock Rosenex Crew' });
      if (r.success) setLocked(false);
      return;
    }
    const r = await LocalAuthentication.authenticateAsync({
      promptMessage: 'Unlock Rosenex Crew',
      fallbackLabel: 'Use passcode',
    });
    if (r.success) setLocked(false);
  }

  async function signOut() {
    await supabase.auth.signOut();
    setLocked(true);
  }

  return (
    <SessionContext.Provider value={{ ready, session, locked, unlock, signOut }}>{children}</SessionContext.Provider>
  );
}

export function useSession(): Ctx {
  const c = useContext(SessionContext);
  if (!c) throw new Error('useSession outside SessionProvider');
  return c;
}

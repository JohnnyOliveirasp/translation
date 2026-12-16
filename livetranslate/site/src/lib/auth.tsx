import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase, type Church, type Role } from './supabase';
import { useLang } from '../i18n';

export type Membership = { church_id: number; role: Role; churches: Church };

type Ctx = {
  loading: boolean;
  session: Session | null;
  user: User | null;
  memberships: Membership[];
  isPlatformAdmin: boolean;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
};
const AuthCtx = createContext<Ctx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);

  const loadProfile = useCallback(async (s: Session | null) => {
    if (!s) { setMemberships([]); setIsPlatformAdmin(false); return; }
    const [m, p] = await Promise.all([
      // SÓ as do usuário: a plataforma enxerga todas as memberships pela RLS e, sem o filtro, o Johnny
      // "herdava" a igreja de outro admin no /admin (visto em 22/09 ao abrir uma igreja pelo /platform).
      supabase.from('memberships').select('church_id, role, churches(*)').eq('user_id', s.user.id).order('church_id'),
      supabase.from('platform_admins').select('user_id').maybeSingle(),
    ]);
    setMemberships(((m.data ?? []) as unknown) as Membership[]);
    setIsPlatformAdmin(!!p.data);
  }, []);

  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!alive) return;
      setSession(data.session);
      await loadProfile(data.session);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange(async (_evt, s) => {
      setSession(s);
      await loadProfile(s);
    });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, [loadProfile]);

  const refresh = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    setSession(data.session);
    await loadProfile(data.session);
  }, [loadProfile]);

  const signOut = useCallback(async () => { await supabase.auth.signOut(); }, []);

  // Idioma da pessoa na conta (user_metadata.lang): os e-mails do Supabase (código de cadastro,
  // recuperar senha) escolhem pt/es/en por ele — antes saíam só em inglês (HANDOFF §21.2).
  const { lang } = useLang();
  const metaLang = session?.user?.user_metadata?.lang;
  useEffect(() => {
    if (!session || metaLang === lang) return;
    supabase.auth.updateUser({ data: { lang } }).catch(() => {});
  }, [session, metaLang, lang]);

  const value = useMemo<Ctx>(() => ({
    loading, session, user: session?.user ?? null, memberships, isPlatformAdmin, refresh, signOut,
  }), [loading, session, memberships, isPlatformAdmin, refresh, signOut]);

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthCtx);
  if (!ctx) throw new Error('useAuth fora do AuthProvider');
  return ctx;
}

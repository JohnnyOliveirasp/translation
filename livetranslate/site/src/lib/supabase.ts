import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;
if (!url || !key) throw new Error('VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY ausentes no .env');

// Chave PUBLICÁVEL (anon): segura no navegador — tudo que ela alcança passa por RLS.
export const supabase = createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
});

export type Church = {
  id: number; slug: string; name: string; logo_path: string | null; logo_is_light: boolean; speaker_lang: string;
  plan: 'starter' | 'growth' | 'congregation' | 'l2' | 'l3' | 'l4' | 'l5' | 'unlimited'; status: 'trial' | 'active' | 'past_due' | 'canceled';
  trial_ends_at: string | null; sermon_recipients: string[]; livekit_room: string;
  country: string | null; billing_currency: 'usd' | 'brl';   // 0009: moeda decidida pelo país
  no_expiry?: boolean;     // 0019: "não expira" — só o admin da plataforma liga
  private_mode: boolean;   // 0014: reunião privada — traduz sem gravar, sem PDF, sem e-mail
  // 0010: assinatura no Stripe (us | br)
  stripe_account: 'us' | 'br' | null; stripe_subscription_id: string | null;
  current_period_end: string | null; cancel_at_period_end: boolean;
  language_limit: number | null;   // 0012: override da plataforma (null = limite do plano)
  // 0023: teste grátis por culto (null = igreja do modelo antigo, que vence por data)
  free_services?: number | null; free_plan?: string | null; free_payment_method?: string | null; free_ended_at?: string | null;
  glossary?: { term: string; note?: string }[];   // 0018: nomes e termos para a tradução ao vivo
};
/** Cultos grátis em curso (ainda não virou assinante). */
export const onFreeServices = (c: Church) => c.status === 'trial' && c.free_services != null && !c.free_ended_at && !c.no_expiry
  && !(c.trial_ends_at && new Date(c.trial_ends_at).getTime() > Date.now());
export type FreeStatus = { total: number; used: number; ended: boolean; last_start: string | null };
export async function freeStatus(churchId: number): Promise<FreeStatus | null> {
  const { data } = await supabase.rpc('free_services_status', { p_church: churchId });
  return (data ?? null) as FreeStatus | null;
}
export type Role = 'admin' | 'operator';

export function logoUrl(path: string | null): string | null {
  if (!path) return null;
  return supabase.storage.from('logos').getPublicUrl(path).data.publicUrl;
}

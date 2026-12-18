// Planos por idioma (0022, aprovado pelo Johnny em 18/12/2026). Fonte de verdade = platform_settings.plan_tiers
// (RPC plan_tiers); TIER_DEFAULTS é o mesmo valor, usado pela landing e enquanto o banco não responde.
// Valores em centavos; horas = horas de tradução (1 h de culto em 2 idiomas = 2 h).

export const TIER_IDS = ['l2', 'l3', 'l4', 'l5', 'unlimited'] as const;
export type TierId = (typeof TIER_IDS)[number];
export type Tier = { langs: number | null; usd: number | null; brl: number | null; hours: { usd: number | null; brl: number | null } };
export type Tiers = Record<TierId, Tier>;

export const TIER_DEFAULTS: Tiers = {
  l2: { langs: 2, usd: 4990, brl: 22900, hours: { usd: 10, brl: 8 } },
  l3: { langs: 3, usd: 6990, brl: 31900, hours: { usd: 15, brl: 12 } },
  l4: { langs: 4, usd: 8990, brl: 40900, hours: { usd: 20, brl: 16 } },
  l5: { langs: 5, usd: 10990, brl: 49900, hours: { usd: 25, brl: 20 } },
  unlimited: { langs: null, usd: 14990, brl: 69900, hours: { usd: 35, brl: 28 } },
};

export const isTier = (p: string): p is TierId => (TIER_IDS as readonly string[]).includes(p);

/** Mescla o que veio do banco com os padrões (campo faltando não quebra a tela). */
export function mergeTiers(v: unknown): Tiers {
  const src = (v && typeof v === 'object' ? v : {}) as Partial<Record<TierId, Partial<Tier>>>;
  const out = {} as Tiers;
  for (const id of TIER_IDS) {
    const d = TIER_DEFAULTS[id], s = src[id] ?? {};
    out[id] = { ...d, ...s, hours: { ...d.hours, ...(s.hours ?? {}) } };
  }
  return out;
}

/** "2 idiomas" / "Idiomas ilimitados"; planos antigos (starter, growth, congregation) com o próprio nome. */
export function planName(plan: string, lang: string): string {
  const pt = lang === 'pt', es = lang === 'es';
  const m = /^l(\d)$/.exec(plan);
  if (m) return `${m[1]} ${pt || es ? 'idiomas' : 'languages'}`;
  if (plan === 'unlimited') return pt || es ? 'Idiomas ilimitados' : 'Unlimited languages';
  return plan.charAt(0).toUpperCase() + plan.slice(1);
}

/** Teto de horas do mês: plano novo → horas da moeda; plano antigo → plan_hours. */
export function capHours(plan: string, currency: 'usd' | 'brl', tiers: Tiers, legacy: Record<string, number | null>): number | null {
  if (isTier(plan)) return tiers[plan].hours[currency] ?? null;
  return legacy[plan] ?? null;
}

// Fusos do Brasil (IANA). O navegador diz o fuso sem pedir permissão nem chamar a rede.
const FUSOS_BR = ['America/Sao_Paulo', 'America/Bahia', 'America/Fortaleza', 'America/Recife', 'America/Belem', 'America/Manaus',
  'America/Cuiaba', 'America/Campo_Grande', 'America/Porto_Velho', 'America/Boa_Vista', 'America/Rio_Branco', 'America/Araguaina',
  'America/Maceio', 'America/Santarem', 'America/Noronha', 'America/Eirunepe'];

/** Moeda da vitrine pelo PAÍS de quem visita (fuso do aparelho), não pelo idioma: brasileiro nos EUA vê US$. */
export function guessCurrency(): 'usd' | 'brl' {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    return FUSOS_BR.includes(tz) ? 'brl' : 'usd';
  } catch { return 'usd'; }
}

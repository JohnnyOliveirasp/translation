import { useState } from 'react';
import { Check } from 'lucide-react';
import { useLang } from '../i18n';
import { WordsPullUpMultiStyle, Rise } from './TextEffects';
import { TIER_IDS, TIER_DEFAULTS, guessCurrency } from '../lib/plans';

// Preços aprovados pelo Johnny em 18/12/2026: um plano só, o preço sobe por idioma, todos os recursos inclusos.
// Moeda pelo PAÍS de quem visita (fuso do aparelho; 18/12: antes era pelo idioma e brasileiro nos EUA via R$),
// com botão US$ / R$ para trocar.
// "horas" = horas de tradução (1 h de culto em 2 idiomas = 2 h). Aqui é só a vitrine: o valor cobrado
// de verdade vem do Stripe/platform_settings (aba Assinatura).
type Tier = { langs: number | null; usd: string; brl: string; hUsd: number; hBrl: number };
const fmt = (cents: number, cur: 'usd' | 'brl') => cur === 'brl'
  ? 'R$ ' + (cents / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })
  : '$' + (cents / 100).toFixed(2);
// mesmos valores do banco (plan_tiers); a vitrine não espera a rede
const TIERS: Tier[] = TIER_IDS.map(id => {
  const x = TIER_DEFAULTS[id];
  return { langs: x.langs, usd: fmt(x.usd ?? 0, 'usd'), brl: fmt(x.brl ?? 0, 'brl'), hUsd: x.hours.usd ?? 0, hBrl: x.hours.brl ?? 0 };
});

export default function Pricing() {
  const { t, lang } = useLang();
  void lang;
  const [moeda, setMoeda] = useState<'usd' | 'brl'>(guessCurrency);
  const br = moeda === 'brl';
  const [i, setI] = useState(0);
  const tier = TIERS[i];
  const nome = (x: Tier) => (x.langs ? t('pr.nLangs').replace('{n}', String(x.langs)) : t('pr.unlimited'));
  const horas = br ? tier.hBrl : tier.hUsd;

  const itens = [
    nome(tier),
    t('pr.hours').replace('{n}', String(horas)),
    t('pr.f.listeners'),
    t('pr.f.voice'),
    t('pr.f.ws'),
    t('pr.f.pdf'),
    t('pr.f.screen'),
    t('pr.f.gloss'),
    t('pr.f.support'),
  ];

  return (
    <section id="pricing" className="relative z-10 px-4 py-24 md:px-6 md:py-32">
      <div className="surface mx-auto max-w-6xl rounded-[2rem] px-6 py-16 text-center shadow-[0_40px_120px_-60px_rgba(0,0,0,0.25)] md:px-14 md:py-24">
        <p className="mb-6 text-[10px] uppercase tracking-[0.2em] text-muted sm:text-xs">{t('pr.label')}</p>
        <WordsPullUpMultiStyle text={t('pr.title')} className="display text-4xl sm:text-5xl md:text-6xl" emClassName="italic text-muted" />
        <p className="mx-auto mt-6 max-w-xl text-sm leading-relaxed text-muted sm:text-base">{t('pr.sub')}</p>

        <div className="mt-14 grid gap-4 md:grid-cols-5">
          <Rise className="h-full md:col-span-3">
            <div className="relative flex h-full flex-col rounded-3xl border border-ink bg-ink p-8 text-left text-white">
              <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-gold px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-black">{t('pr.tag')}</span>
              <h3 className="font-serif text-2xl">{t('pr.howMany')}</h3>
              <div className="mt-4 flex flex-wrap gap-2" role="radiogroup" aria-label={t('pr.howMany')} data-testid="pr-idiomas">
                {TIERS.map((x, k) => (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={k === i}
                    onClick={() => setI(k)}
                    className={`rounded-full px-4 py-2 text-sm transition-colors ${k === i ? 'bg-white text-ink' : 'border border-white/25 text-white/80 hover:border-white/60'}`}
                  >
                    {x.langs ?? t('pr.unlimitedShort')}
                  </button>
                ))}
              </div>
              <div className="mt-6 flex flex-wrap items-end justify-between gap-3">
              <div className="font-serif text-5xl leading-none tracking-tight" data-testid="pr-preco">
                {br ? tier.brl : tier.usd}
                <span className="ml-1 font-sans text-sm text-white/60">{t('pr.mo')}</span>
              </div>
              <div className="flex rounded-full border border-white/25 p-0.5 text-xs" role="radiogroup" aria-label={t('pr.currency')} data-testid="pr-moeda">
                {(['usd', 'brl'] as const).map(c => (
                  <button key={c} type="button" role="radio" aria-checked={moeda === c} onClick={() => setMoeda(c)}
                    className={`rounded-full px-3 py-1 transition-colors ${moeda === c ? 'bg-white text-ink' : 'text-white/70 hover:text-white'}`}>
                    {c === 'usd' ? 'US$' : 'R$'}
                  </button>
                ))}
              </div>
              </div>
              <ul className="mt-8 grid flex-1 gap-3 sm:grid-cols-2">
                {itens.map(it => (
                  <li key={it} className="flex gap-3 text-sm text-white/85">
                    <Check className="mt-[2px] h-4 w-4 shrink-0 text-gold" strokeWidth={2.2} />
                    <span>{it}</span>
                  </li>
                ))}
              </ul>
              <a href="/signup" className="mt-8 rounded-full bg-white px-6 py-3.5 text-center text-sm text-ink transition-transform duration-300 hover:scale-[1.03]">
                {t('pr.cta')}
              </a>
            </div>
          </Rise>

          <Rise delay={0.12} className="h-full md:col-span-2">
            <div className="surface-solid flex h-full flex-col rounded-3xl border border-black/[0.08] p-8 text-left">
              <h3 className="font-serif text-2xl">{t('pr.cong')}</h3>
              <div className="mt-3 font-serif text-5xl leading-none tracking-tight">{t('pr.talk')}</div>
              <ul className="mt-8 flex-1 space-y-3">
                {[t('pr.f.campus'), t('pr.f.event'), t('pr.f.brand'), t('pr.f.listeners')].map(it => (
                  <li key={it} className="flex gap-3 text-sm text-muted">
                    <Check className="mt-[2px] h-4 w-4 shrink-0 text-ink" strokeWidth={2.2} />
                    <span>{it}</span>
                  </li>
                ))}
              </ul>
              <a href="mailto:contact@jcsolutionsus.com" className="mt-8 rounded-full bg-ink px-6 py-3.5 text-center text-sm text-white transition-transform duration-300 hover:scale-[1.03]">
                {t('pr.cta3')}
              </a>
            </div>
          </Rise>
        </div>
        <p className="mt-8 text-xs text-muted">{t('pr.fair')}</p>
      </div>
    </section>
  );
}

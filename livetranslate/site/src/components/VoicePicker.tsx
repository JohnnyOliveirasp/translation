import { useState } from 'react';
import { supabase, type Church } from '../lib/supabase';
import { LANGUAGE_CATALOG, languageLimit } from '../lib/languages';
import { useLang } from '../i18n';

/**
 * "Quem fala em cada idioma" (0020/0021): voz de IA (padrão) ou voz do celular do ouvinte.
 * Usado no painel (aba Idiomas) e na tela de transmissão — o operador também escolhe.
 */
export default function VoicePicker({ church, enabled, celular, onChange }: {
  church: Church; enabled: string[]; celular: string[]; onChange: (celular: string[]) => void;
}) {
  const { t } = useLang();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const limit = languageLimit(church);

  async function trocar(code: string, phone: boolean) {
    setErr(null);
    if (celular.includes(code) === phone) return;
    if (!phone && enabled.filter(c => !celular.includes(c)).length >= limit) { setErr(t('ad.voiceLimit').replace('{n}', String(limit))); return; }
    setBusy(true);
    const { error } = await supabase.rpc('set_phone_voice', { p_church: church.id, p_lang: code, p_phone: phone });
    setBusy(false);
    if (error) { setErr(error.message); return; }
    onChange(phone ? [...celular, code] : celular.filter(c => c !== code));
  }

  return (
    <div data-testid="vozes">
      <h3 className="font-medium">{t('ad.voiceTitle')}</h3>
      <p className="mt-1 max-w-2xl text-sm text-muted">{t('ad.voiceHint')}</p>
      {err && <p role="alert" className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{err}</p>}
      <ul className="mt-4 divide-y divide-black/[0.06]">
        {LANGUAGE_CATALOG.filter(l => enabled.includes(l.code) && l.code !== church.speaker_lang).map(l => (
          <li key={l.code} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
            <span>{l.flag} {l.label}</span>
            <span role="group" aria-label={l.label} className="inline-flex rounded-full border border-black/10 p-0.5">
              {[false, true].map(tel => {
                const sel = celular.includes(l.code) === tel;
                return (
                  <button key={String(tel)} onClick={() => trocar(l.code, tel)} aria-pressed={sel} disabled={busy}
                    className={`rounded-full px-4 py-2 text-xs transition-colors ${sel ? 'bg-ink text-white' : 'text-muted hover:text-ink'}`}>
                    {t(tel ? 'ad.voicePhone' : 'ad.voiceAi')}
                  </button>
                );
              })}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

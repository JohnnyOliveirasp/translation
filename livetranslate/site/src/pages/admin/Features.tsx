import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Monitor, Plus, Trash2, BookOpen } from 'lucide-react';
import { supabase, type Church } from '../../lib/supabase';
import { useAuth } from '../../lib/auth';
import { useLang } from '../../i18n';
import { LANGUAGE_CATALOG } from '../../lib/languages';
import { ErrorMsg, Note } from '../auth/ui';

const SITE = 'https://livetranslate.church';
const MAX_GLOSSARIO = 100;

/* ── Glossário da igreja (0018) ─────────────────────────────────────────────
 * Vai para a instrução da sessão de tradução ao vivo (api/src/lib/glossary.js).
 * Teste de 16/12: "Redim" → "Redeem Community Church", "célula" → "small group". */
type Linha = { term: string; note: string };

export function GlossaryCard({ church }: { church: Church }) {
  const { t } = useLang();
  const { refresh } = useAuth();
  const inicial = (): Linha[] => (church.glossary ?? []).map(g => ({ term: g.term ?? '', note: g.note ?? '' }));
  const [linhas, setLinhas] = useState<Linha[]>(inicial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { setLinhas(inicial()); }, [church.id]);   // eslint-disable-line react-hooks/exhaustive-deps

  const mudar = (i: number, campo: keyof Linha, v: string) => { setMsg(null); setLinhas(ls => ls.map((l, j) => j === i ? { ...l, [campo]: v } : l)); };

  async function salvar() {
    setErr(null); setMsg(null); setBusy(true);
    const vistos = new Set<string>();
    const lista = linhas
      .map(l => ({ term: l.term.replace(/\s+/g, ' ').trim().slice(0, 80), note: l.note.replace(/\s+/g, ' ').trim().slice(0, 160) }))
      .filter(l => l.term && !vistos.has(l.term.toLowerCase()) && vistos.add(l.term.toLowerCase()))
      .slice(0, MAX_GLOSSARIO)
      .map(l => (l.note ? { term: l.term, note: l.note } : { term: l.term }) as { term: string; note?: string });
    const { error } = await supabase.from('churches').update({ glossary: lista }).eq('id', church.id);
    setBusy(false);
    if (error) { setErr(error.message); return; }
    setLinhas(lista.map(l => ({ term: l.term, note: l.note ?? '' })));
    setMsg(t('gl.saved'));
    await refresh();
  }

  return (
    <div className="mt-8 rounded-2xl border border-black/[0.08] bg-white p-6">
      <p className="flex items-center gap-2 font-medium"><BookOpen className="h-4 w-4" /> {t('gl.title')}</p>
      <p className="mt-1 text-sm text-muted">{t('gl.hint')}</p>
      <p className="mt-1 text-xs text-muted">{t('gl.tip')}</p>

      <div className="mt-5 grid gap-2">
        {linhas.length === 0 && <p className="text-sm text-muted">{t('gl.empty')}</p>}
        {linhas.map((l, i) => (
          <div key={i} className="flex flex-col gap-2 sm:flex-row" data-testid="gl-row">
            <input value={l.term} onChange={e => mudar(i, 'term', e.target.value)} maxLength={80}
              placeholder={t('gl.termPh')} aria-label={t('gl.term')}
              className="min-w-0 rounded-xl border border-black/10 px-3 py-2.5 text-sm outline-none focus:border-ink sm:w-64" />
            <input value={l.note} onChange={e => mudar(i, 'note', e.target.value)} maxLength={160}
              placeholder={t('gl.notePh')} aria-label={t('gl.note')}
              className="min-w-0 flex-1 rounded-xl border border-black/10 px-3 py-2.5 text-sm outline-none focus:border-ink" />
            <button type="button" onClick={() => { setMsg(null); setLinhas(ls => ls.filter((_, j) => j !== i)); }}
              className="self-start rounded-lg border border-black/10 p-2.5 hover:bg-black/[0.04]" aria-label={t('gl.remove')}>
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" disabled={linhas.length >= MAX_GLOSSARIO}
          onClick={() => { setMsg(null); setLinhas(ls => [...ls, { term: '', note: '' }]); }}
          className="inline-flex items-center gap-2 rounded-full border border-ink px-4 py-2 text-sm hover:bg-black/[0.04] disabled:opacity-40">
          <Plus className="h-4 w-4" /> {t('gl.add')}
        </button>
        <button type="button" disabled={busy} onClick={salvar} data-testid="gl-save"
          className="rounded-full bg-ink px-5 py-2 text-sm text-white disabled:opacity-60">{busy ? t('a.working') : t('gl.save')}</button>
        <span className="text-xs text-muted">{t('gl.max').replace('{n}', String(MAX_GLOSSARIO))} {t('gl.when')}</span>
      </div>
      <div className="mt-3"><ErrorMsg msg={err} />{msg && <Note>{msg}</Note>}</div>
    </div>
  );
}

/* ── Legenda no telão / OBS ───────────────────────────────────────────────── */
export function ScreenLinksCard({ church }: { church: Church }) {
  const { t } = useLang();
  const [langs, setLangs] = useState<string[]>([]);
  const [l1, setL1] = useState('');
  const [l2, setL2] = useState('');
  const [copiado, setCopiado] = useState<string | null>(null);

  useEffect(() => {
    supabase.from('church_languages').select('lang_code').eq('church_id', church.id).eq('enabled', true).eq('blocked_by_platform', false)
      .then(({ data }) => {
        const ls = (data ?? []).map(r => r.lang_code).filter(c => c !== church.speaker_lang);
        setLangs(ls);
        setL1(v => v || ls[0] || '');
      });
  }, [church.id, church.speaker_lang]);

  const opcoes = LANGUAGE_CATALOG.filter(l => langs.includes(l.code));
  const lang = [l1, l2].filter((x, i, a) => x && a.indexOf(x) === i).join(',');
  const link = (modo: 'tv' | 'obs') => `${SITE}/screen/${church.slug}?lang=${lang}${modo === 'obs' ? '&bg=transparent' : ''}`;
  const copiar = (modo: 'tv' | 'obs') => navigator.clipboard.writeText(link(modo)).then(() => { setCopiado(modo); setTimeout(() => setCopiado(null), 1500); });

  return (
    <div className="rounded-2xl border border-black/[0.08] bg-white p-6 md:col-span-2">
      <p className="flex items-center gap-2 text-xs font-medium text-muted"><Monitor className="h-4 w-4" /> {t('sc.title')}</p>
      <p className="mt-2 text-sm text-muted">{t('sc.hint')}</p>
      {opcoes.length === 0 ? (
        <p className="mt-4 text-sm">{t('sc.noLangs')}</p>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap gap-3">
            <label className="text-xs text-muted">{t('sc.lang')}
              <select value={l1} onChange={e => setL1(e.target.value)} className="mt-1 block rounded-xl border border-black/10 bg-white px-3 py-2 text-sm text-ink">
                {opcoes.map(l => <option key={l.code} value={l.code}>{l.flag} {l.label}</option>)}
              </select>
            </label>
            <label className="text-xs text-muted">{t('sc.lang2')}
              <select value={l2} onChange={e => setL2(e.target.value)} className="mt-1 block rounded-xl border border-black/10 bg-white px-3 py-2 text-sm text-ink">
                <option value="">{t('sc.none')}</option>
                {opcoes.filter(l => l.code !== l1).map(l => <option key={l.code} value={l.code}>{l.flag} {l.label}</option>)}
              </select>
            </label>
          </div>
          {(['tv', 'obs'] as const).map(modo => (
            <div key={modo} className="mt-4">
              <p className="text-xs text-muted">{t(modo === 'tv' ? 'sc.tv' : 'sc.obs')}</p>
              <div className="mt-1 flex items-center gap-2">
                <code className="flex-1 truncate rounded-lg bg-black/[0.04] px-3 py-2 text-sm" data-testid={`sc-link-${modo}`}>{link(modo)}</code>
                <button onClick={() => copiar(modo)} className="rounded-lg border border-black/10 p-2 hover:bg-black/[0.04]" aria-label={t('sc.copy')}>
                  {copiado === modo ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                </button>
                <a href={link(modo).replace(SITE, '')} target="_blank" rel="noopener" className="rounded-lg border border-black/10 p-2 hover:bg-black/[0.04]" aria-label={t('sc.open')}>
                  <ExternalLink className="h-4 w-4" />
                </a>
              </div>
            </div>
          ))}
          <p className="mt-4 text-xs text-muted">{t('sc.uses')}</p>
        </>
      )}
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { ListenEngine, type Estado } from '../lib/listen-engine';
import { LANGUAGE_CATALOG } from '../lib/languages';
import { RTL_LANGS } from '../i18n/listener';
import { useLang } from '../i18n';

/**
 * TELÃO / OBS (16/12/2026) — livetranslate.church/screen/{slug}?lang=es[,en][&bg=transparent][&size=s|m|l]
 *
 * Legenda grande ao vivo, sem áudio. Cada idioma abre um ListenEngine "sem áudio" com id próprio:
 * conta como UM ouvinte (é o que mantém a ponte daquele idioma aberta — o idioma sem ouvinte cai
 * sozinho em 2 min) e recebe a legenda pelo mesmo canal de dados do celular.
 *  - bg=transparent: para OBS / vMix (fonte "navegador") — sem fundo, faixa escura atrás do texto,
 *    e NADA na tela fora da pregação (aguardando / louvor / fim não aparecem na transmissão).
 *  - padrão (fundo preto): TV / projetor na sala — mostra "aguardando" e "louvor" discretos.
 * A legenda some depois de 12 s sem fala nova e recomeça limpa na próxima frase.
 */
const SUMIR_MS = 12000;
const MAX_CHARS = 700;
const TAMANHOS: Record<string, string> = { s: '3vw', m: '4vw', l: '5.2vw' };

type Faixa = { texto: string; ultimo: number; letra: string };

function idDoTelao(lang: string) {
  const k = `lt-tela-id-${lang}`;
  let id = sessionStorage.getItem(k);
  if (!id) { id = `tela-${lang}-${Math.random().toString(36).slice(2, 10)}`; sessionStorage.setItem(k, id); }
  return id;
}

export default function Screen({ slug }: { slug: string }) {
  const { t } = useLang();
  const q = new URLSearchParams(window.location.search);
  const transparente = q.get('bg') === 'transparent';
  const tamanho = TAMANHOS[q.get('size') ?? 'm'] ?? TAMANHOS.m;
  const pedidos = (q.get('lang') ?? '').split(',').map(s => s.trim()).filter(Boolean).slice(0, 2);

  const [carga, setCarga] = useState<'loading' | 'ok' | 'notfound'>('loading');
  const [langs, setLangs] = useState<string[]>([]);
  const [estados, setEstados] = useState<Record<string, Estado>>({});
  const [mutado, setMutado] = useState(false);
  const [faixas, setFaixas] = useState<Record<string, Faixa>>({});
  const [agora, setAgora] = useState(Date.now());
  const engines = useRef<ListenEngine[]>([]);

  // fundo de verdade transparente no OBS (o body tem fundo no CSS do site)
  useEffect(() => {
    const els = [document.documentElement, document.body];
    const antes = els.map(e => e.style.background);
    els.forEach(e => { e.style.background = transparente ? 'transparent' : '#000'; });
    document.body.style.cursor = 'none';
    return () => { els.forEach((e, i) => { e.style.background = antes[i]; }); document.body.style.cursor = ''; };
  }, [transparente]);

  useEffect(() => {
    let vivo = true;
    supabase.rpc('church_public', { p_slug: slug }).then(({ data, error }) => {
      if (!vivo) return;
      const row = (data as { name: string; languages: string[] }[] | null)?.[0];
      if (error || !row) { setCarga('notfound'); return; }
      document.title = `${row.name} · Screen · LiveTranslate`;
      setLangs(pedidos.filter(l => row.languages.includes(l)));
      setCarga('ok');
    });
    return () => { vivo = false; };
  }, [slug]);   // eslint-disable-line react-hooks/exhaustive-deps

  // um motor sem áudio por idioma
  useEffect(() => {
    if (carga !== 'ok' || !langs.length) return;
    const lista = langs.map(lang => {
      const eng = new ListenEngine(slug, null, {
        onEstado: e => setEstados(s => ({ ...s, [lang]: e })),
        onMutado: setMutado,
        onErro: () => setEstados(s => ({ ...s, [lang]: 'aguardando' })),
        onLegenda: texto => setFaixas(f => {
          const atual = f[lang] ?? { texto: '', ultimo: 0, letra: '' };
          const agoraMs = Date.now();
          // depois de uma pausa longa a legenda recomeça limpa (a anterior já sumiu da tela)
          const base = agoraMs - atual.ultimo > SUMIR_MS ? '' : atual.texto;
          return { ...f, [lang]: { ...atual, texto: (base + texto).slice(-MAX_CHARS), ultimo: agoraMs } };
        }),
        onLetra: parte => setFaixas(f => {
          const atual = f[lang] ?? { texto: '', ultimo: 0, letra: '' };
          return { ...f, [lang]: { ...atual, letra: (atual.letra + (parte.traduzido ?? '')).slice(-300) } };
        }),
      }, { id: idDoTelao(lang), semAudio: true });
      eng.iniciarPulso();
      // falha ao conectar (API reiniciando etc.): tenta de novo em 10 s — o telão fica a manhã inteira aberto
      const tentar = () => eng.ouvir(lang).catch(() => setTimeout(tentar, 10000));
      tentar();
      return eng;
    });
    engines.current = lista;
    // tela de TV acesa durante o culto
    let wake: any = null;
    (navigator as any).wakeLock?.request('screen').then((w: any) => { wake = w; }).catch(() => {});
    const relogio = window.setInterval(() => setAgora(Date.now()), 1000);
    return () => { lista.forEach(e => e.sair()); clearInterval(relogio); try { wake?.release(); } catch { /* segue */ } };
  }, [carga, langs.join(','), slug]);   // eslint-disable-line react-hooks/exhaustive-deps

  // fim do louvor: some a letra
  useEffect(() => { if (!mutado) setFaixas(f => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, { ...v, letra: '' }]))); }, [mutado]);

  const aviso = (txt: string) => transparente ? null : (
    <p className="text-center text-white/50" style={{ fontSize: `calc(${tamanho} * 0.55)` }}>{txt}</p>
  );

  if (carga === 'loading') return null;
  if (carga === 'notfound') return <main className="flex min-h-screen items-center justify-center">{aviso(t('scr.notFound'))}</main>;
  if (!langs.length) return <main className="flex min-h-screen items-center justify-center">{aviso(t('scr.noLang'))}</main>;

  const algumOuvindo = langs.some(l => estados[l] === 'ouvindo');
  const encerrado = langs.every(l => estados[l] === 'encerrado');

  return (
    <main className="fixed inset-0 flex flex-col justify-end gap-[2vw] p-[3vw]" data-testid="screen">
      {!algumOuvindo && aviso(encerrado ? t('scr.ended') : t('scr.waiting'))}
      {algumOuvindo && langs.map(lang => {
        const f = faixas[lang];
        const rtl = RTL_LANGS.includes(lang.split('-')[0]);
        const info = LANGUAGE_CATALOG.find(l => l.code === lang);
        let texto = '';
        if (mutado) texto = f?.letra ?? '';
        else if (f && agora - f.ultimo < SUMIR_MS) texto = f.texto;
        if (!texto && mutado && !transparente) {
          return <div key={lang}>{aviso(`♪ ${t('scr.worship')}`)}</div>;
        }
        return (
          <section key={lang} dir={rtl ? 'rtl' : 'ltr'} data-testid={`screen-${lang}`} data-lang={lang}
            className={`transition-opacity duration-700 ${texto ? 'opacity-100' : 'opacity-0'}`}>
            {langs.length > 1 && (
              <p className="mb-[0.6vw] font-medium uppercase tracking-widest text-white/60" style={{ fontSize: `calc(${tamanho} * 0.38)` }}>
                {info?.flag} {info?.label}
              </p>
            )}
            {/* 2 linhas no máximo: o texto cresce para cima e o que passou some pelo topo */}
            <div className="flex flex-col justify-end overflow-hidden" style={{ fontSize: tamanho, lineHeight: 1.3, maxHeight: `calc(${tamanho} * 1.3 * 2)` }}>
              <p className={`font-semibold text-white ${mutado ? 'italic' : ''}`}>
                <span className={transparente ? 'rounded-[0.15em] bg-black/75 px-[0.25em] [box-decoration-break:clone] [-webkit-box-decoration-break:clone]' : ''}>
                  {texto}
                </span>
              </p>
            </div>
          </section>
        );
      })}
    </main>
  );
}

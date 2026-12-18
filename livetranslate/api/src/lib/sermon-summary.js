// Resumo + perguntas para a célula no fim do PDF do sermão (Fase 2, 16/12/2026).
// Feature 3 da pesquisa de concorrentes: Pulpit AI / Pastors.ai cobram US$ 30–39/mês só por isso.
//
// Uma chamada de TEXTO ao Gemini por idioma, sobre a transcrição que já vira o PDF —
// o resumo sai no próprio idioma do PDF (inclusive os títulos das seções).
// Custo: centavos por culto. Falhou / sem chave / texto curto = PDF sai sem resumo, nunca deixa de sair.

import { GoogleGenAI } from '@google/genai';

const MODELO = process.env.SUMMARY_MODEL || 'gemini-3.5-flash';
const TIMEOUT_MS = Number(process.env.SUMMARY_TIMEOUT_MS) || 60000;
const MIN_PALAVRAS = 250;          // menos que isso não é sermão (teste, aviso curto)
const MAX_CARACTERES = 120000;     // ~1h30 de pregação; corta o meio se passar

const NOME = {
  'en': 'English', 'es': 'Spanish', 'pt-BR': 'Brazilian Portuguese', 'fr': 'French', 'de': 'German',
  'it': 'Italian', 'zh-Hans': 'Simplified Chinese', 'ko': 'Korean', 'ja': 'Japanese', 'ru': 'Russian',
  'uk': 'Ukrainian', 'ar': 'Arabic', 'hi': 'Hindi', 'vi': 'Vietnamese', 'nl': 'Dutch', 'fil': 'Filipino',
};

const ESQUEMA = {
  type: 'object',
  properties: {
    titulos: {
      type: 'object',
      properties: {
        resumo: { type: 'string' }, pontos: { type: 'string' },
        versiculos: { type: 'string' }, perguntas: { type: 'string' },
      },
      required: ['resumo', 'pontos', 'versiculos', 'perguntas'],
    },
    resumo: { type: 'string' },
    pontos: { type: 'array', items: { type: 'string' } },
    versiculos: { type: 'array', items: { type: 'string' } },
    perguntas: { type: 'array', items: { type: 'string' } },
  },
  required: ['titulos', 'resumo', 'pontos', 'versiculos', 'perguntas'],
};

function instrucao(lang) {
  const idioma = NOME[lang] ?? lang;
  return [
    'You help a church turn the transcript of a sermon into study material for its members.',
    `Write EVERYTHING in ${idioma}, including the four section titles.`,
    'The transcript is automatic (live speech translation): ignore greetings, announcements, jokes, music and repeated or garbled fragments.',
    'Be faithful to what the preacher actually said. Do not add doctrine, opinions or Bible verses that were not mentioned.',
    'Return:',
    '- titulos: short section titles meaning "Sermon summary", "Main points", "Bible verses mentioned", "Questions for small groups".',
    '- resumo: 4 to 6 sentences summarizing the message.',
    '- pontos: the 3 to 5 main points, one sentence each.',
    '- versiculos: only references the preacher cited (e.g. "Ephesians 2:8-9"), in the usual form for this language; empty list if none.',
    '- perguntas: 5 open questions for a small-group discussion during the week, practical and personal, based on this sermon.',
    'Plain text only: no markdown, no numbering, no quotes around items.',
  ].join('\n');
}

const limpar = s => String(s ?? '').replace(/[*_#`]+/g, '').replace(/^\s*(?:\d+[.)]|[-•])\s*/, '').replace(/\s+/g, ' ').trim();

/** Valida e limpa a resposta do modelo; null se não servir. */
export function normalizarResumo(bruto) {
  if (!bruto || typeof bruto !== 'object') return null;
  const lista = (v, max) => (Array.isArray(v) ? v : []).map(limpar).filter(x => x.length >= 2).slice(0, max);
  const t = bruto.titulos || {};
  const r = {
    titulos: {
      resumo: limpar(t.resumo) || 'Sermon summary',
      pontos: limpar(t.pontos) || 'Main points',
      versiculos: limpar(t.versiculos) || 'Bible verses mentioned',
      perguntas: limpar(t.perguntas) || 'Questions for small groups',
    },
    resumo: limpar(bruto.resumo).slice(0, 1500),
    pontos: lista(bruto.pontos, 6),
    versiculos: lista(bruto.versiculos, 12),
    perguntas: lista(bruto.perguntas, 6),
  };
  if (r.resumo.length < 20 || r.perguntas.length < 2) return null;   // 20: chinês/japonês são densos
  return r;
}

/** Parágrafos do PDF (mesmo formato de sermon-pdf `paragrafos`) para a seção de estudo. */
export function paragrafosDoResumo(r) {
  if (!r) return [];
  const out = [{ quebra: true }, { titulo: true, texto: r.titulos.resumo }, { texto: r.resumo }];
  if (r.pontos.length) { out.push({ titulo: true, texto: r.titulos.pontos }); for (const p of r.pontos) out.push({ item: true, texto: p }); }
  if (r.versiculos.length) { out.push({ titulo: true, texto: r.titulos.versiculos }); out.push({ texto: r.versiculos.join(' · ') }); }
  out.push({ titulo: true, texto: r.titulos.perguntas });
  r.perguntas.forEach((q, i) => out.push({ item: true, num: i + 1, texto: q }));
  return out;
}

let cliente = null;
const ai = () => (cliente ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY }));

/** Resumo de UM idioma. Nunca lança: devolve { resumo | null, motivo }. */
export async function resumirSermao({ texto, lang }) {
  if (process.env.SUMMARY_DISABLED === '1') return { resumo: null, motivo: 'desligado (SUMMARY_DISABLED)' };
  if (!process.env.GEMINI_API_KEY) return { resumo: null, motivo: 'sem GEMINI_API_KEY' };
  const palavras = texto.split(/\s+/).length;
  if (palavras < MIN_PALAVRAS && texto.length < MIN_PALAVRAS * 4) return { resumo: null, motivo: `texto curto (${palavras} palavras)` };
  let corpo = texto;
  if (corpo.length > MAX_CARACTERES) corpo = corpo.slice(0, MAX_CARACTERES / 2) + '\n[…]\n' + corpo.slice(-MAX_CARACTERES / 2);

  const inicio = Date.now();
  try {
    const resp = await Promise.race([
      ai().models.generateContent({
        model: MODELO,
        contents: [{ role: 'user', parts: [{ text: `Sermon transcript:\n\n${corpo}` }] }],
        config: { systemInstruction: instrucao(lang), responseMimeType: 'application/json', responseSchema: ESQUEMA, temperature: 0.3 },
      }),
      new Promise((_, rej) => setTimeout(() => rej(new Error(`timeout ${TIMEOUT_MS} ms`)), TIMEOUT_MS)),
    ]);
    const r = normalizarResumo(JSON.parse(resp.text ?? 'null'));
    const uso = resp.usageMetadata ?? {};
    return {
      resumo: r, motivo: r ? 'ok' : 'resposta inválida', modelo: MODELO, ms: Date.now() - inicio,
      tokensEntrada: uso.promptTokenCount ?? null, tokensSaida: uso.candidatesTokenCount ?? null,
    };
  } catch (e) {
    return { resumo: null, motivo: `falhou: ${String(e?.message ?? e).slice(0, 200)}`, modelo: MODELO, ms: Date.now() - inicio };
  }
}
